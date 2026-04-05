import type { AgentExecutionModule, ChatMessage } from "../agent-execution/types";
import type {
  OrchestratorModule,
  OrchestratorEvent,
  AgentOutput,
} from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { ConversationModule } from "../conversation/types";
import type { ContextProfileModule, ContextSection } from "../context-profile/types";
import type { SessionModule } from "../session/types";
import type { MemoryModule, ScoredMemory, MemoryType, MemorySource, MemoryConfidence } from "../memory/types";
import { createRouter } from "./router";
import {
  assembleAgentHandoff,
  assembleDirectHandoff,
  assembleDirectIntentCheck,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
  parseReviewToolCall,
  buildMemoryBlock,
  type ReviewResult,
} from "./prompt-assembler";

const ROLE_VERBS: Record<string, string> = {
  Researcher: "researching",
  Writer: "writing",
  Reviewer: "reviewing",
};

interface OrchestratorDeps {
  agentExecution: AgentExecutionModule;
  team: TeamTemplate;
  directAnswerPrompt: string;
  conversation: ConversationModule;
  contextProfile: ContextProfileModule;
  session: SessionModule;
  memory: MemoryModule;
}

export function createOrchestrator({
  agentExecution,
  team,
  directAnswerPrompt,
  conversation,
  contextProfile,
  session,
  memory,
}: OrchestratorDeps): OrchestratorModule {
  const router = createRouter(agentExecution, team);

  /** Shared state for tracking if the last stream was truncated */
  let lastStreamTruncated = false;

  async function* handleMessage(
    message: string,
    conversationId: string,
    userId: string,
    sessionId: string,
  ): AsyncIterable<OrchestratorEvent> {
    // Load PCP sections up front:
    // - baseSections: always injected into every agent (style + constraints)
    // - allSections: injected into the team lead (direct answers)
    // Phase 7 enhancement: filter allSections by agent.contextRequirements for specialists
    const [conv, storedMessages, baseSections, allSections] = await Promise.all([
      conversation.get(conversationId),
      conversation.getMessages(conversationId),
      contextProfile.getSections(userId, ['communication_style', 'preferences_and_constraints']),
      contextProfile.getAllSections(userId),
    ]);

    // Touch session to keep it alive
    session.touchSession(sessionId).catch(() => {});

    // Retrieve relevant memories for this message
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const teamLeadId = teamLead?.id;
    let relevantMemories: ScoredMemory[] = [];
    try {
      relevantMemories = await memory.getRelevantMemories(userId, message, {
        agentId: teamLeadId,
        limit: 15,
      });
    } catch {
      // Memory retrieval is non-critical
    }
    const memoryBlock = buildMemoryBlock(relevantMemories);

    const lastAgentId = conv?.lastAgentId ?? undefined;

    // Build chat history for the LLM (only user + assistant)
    const history: ChatMessage[] = storedMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    // Save user message to DB
    await conversation.addMessage(conversationId, { role: "user", content: message });

    // Set title on first message (truncated to 50 chars)
    if (storedMessages.length === 0) {
      const title = message.length > 50 ? message.slice(0, 47) + "..." : message;
      await conversation.updateTitle(conversationId, title);
    }

    yield { type: "status", content: "Thinking..." };

    // Find the last agent's ID for routing context
    const lastAgentTemplateId = lastAgentId
      ? team.agents.find((a) => a.id === lastAgentId)?.id
      : undefined;

    const decision = await router.classifyIntent(message, history, lastAgentTemplateId);
    // Log router token usage
    if (decision.inputTokens !== undefined) {
      session.logTokens(sessionId, decision.inputTokens, decision.outputTokens ?? 0).catch(() => {});
    }

    try {
      if (decision.intent === "direct") {
        yield* handleDirect(message, history, conversationId, allSections, memoryBlock, sessionId, userId);
      } else if (decision.intent === "single_agent") {
        yield* handleSingleAgent(decision.agentId, message, history, conversationId, baseSections, allSections, memoryBlock, userId, sessionId);
      } else {
        yield* handleTeam(message, history, conversationId, baseSections, allSections, memoryBlock, userId, sessionId);
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown error";
      yield { type: "error", content: errMsg };
    }

    yield { type: "done" };
  }

  async function* handleDirect(
    message: string,
    history: ChatMessage[],
    conversationId: string,
    contextSections: ContextSection[],
    memoryBlock: string,
    sessionId: string,
    userId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";

    // ── Team lead pre-check: confirm or override the router's "direct" decision ──
    // The team lead has full context and can dispatch to a specialist if the router
    // got it wrong (e.g., contextual follow-ups like "Ya lets do it" or "What?").
    try {
      const intentEnvelope = assembleDirectIntentCheck(
        directAnswerPrompt, message, history, contextSections, memoryBlock,
      );
      const intentResult = await agentExecution.executeAgent(
        {
          systemPrompt: intentEnvelope.systemPrompt,
          tools: [intentEnvelope.tool],
          toolChoice: intentEnvelope.toolChoice,
          maxTokens: 256,
        },
        intentEnvelope.messages,
      );
      session.logTokens(sessionId, intentResult.inputTokens, intentResult.outputTokens).catch(() => {});

      const toolCall = intentResult.toolCalls?.[0];
      if (toolCall?.name === "resolve_direct_intent") {
        const input = toolCall.input as { action: string; agentName?: string; task?: string };
        if (input.action === "dispatch" && input.agentName && input.task) {
          const targetAgent = team.agents.find(
            (a) => a.name.toLowerCase() === input.agentName!.toLowerCase() && !a.isTeamLead,
          );
          if (targetAgent) {
            yield* handleSingleAgent(
              targetAgent.id, input.task, history, conversationId,
              contextSections, contextSections, memoryBlock, userId, sessionId,
            );
            return;
          }
        }
      }
    } catch {
      // Pre-check failed — fall through to normal direct response
    }

    // ── Normal direct response (team lead answers) ──────────────────────────────
    const envelope = assembleDirectHandoff(directAnswerPrompt, message, history, contextSections, memoryBlock);
    yield { type: "agent_start", agent: leadName, role: "Team Lead" };

    let fullContent = "";
    lastStreamTruncated = false;
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt },
      envelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content };
        fullContent += chunk.content;
      } else if (chunk.type === "truncated") {
        lastStreamTruncated = true;
      } else if (chunk.type === "usage") {
        session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(() => {});
      }
    }

    // Save the direct response to DB (no agent_id — it's the team lead)
    await conversation.addMessage(conversationId, {
      role: "assistant",
      content: fullContent,
    });

    yield { type: "agent_done", agent: leadName };
  }

  /**
   * After specialists complete, the team lead reviews their output, optionally
   * requests one round of revision, then streams a synthesis to the user.
   *
   * Specialist bubbles (already visible) remain unchanged.
   * This adds a non-collapsible Team Lead bubble at the end of every specialist workflow.
   */
  async function* reviewAndSynthesize(
    userMessage: string,
    history: ChatMessage[],
    specialistOutputs: AgentOutput[],
    conversationId: string,
    baseSections: ContextSection[],
    allSections: ContextSection[],
    memoryBlock: string,
    userId: string,
    sessionId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const teamLead = team.agents.find((a) => a.isTeamLead);
    const leadName = teamLead?.name ?? "Trellis";

    // ── Review phase (non-streaming, hidden from user) ─────────────────────
    yield { type: "status", content: `${leadName} is reviewing...` };

    let reviewResult: ReviewResult = { verdict: "approve" };
    try {
      const reviewEnvelope = assembleReviewHandoff(leadName, userMessage, specialistOutputs, allSections, history);
      const reviewResponse = await agentExecution.executeAgent(
        {
          systemPrompt: reviewEnvelope.systemPrompt,
          tools: [reviewEnvelope.tool],
          toolChoice: reviewEnvelope.toolChoice,
        },
        reviewEnvelope.messages,
      );
      // Log review token usage
      session.logTokens(sessionId, reviewResponse.inputTokens, reviewResponse.outputTokens).catch(() => {});
      reviewResult = parseReviewToolCall(reviewResponse.toolCalls?.[0]);
    } catch {
      // Review failed — default to approve so the workflow continues
    }

    // ── Process extracted memories (R1+R2) ────────────────────────────────
    if (reviewResult.memories?.length) {
      for (const extracted of reviewResult.memories) {
        try {
          // R1: only user_explicit and user_approved auto-save at high confidence
          const isAutoSave =
            extracted.confidence === "high" &&
            (extracted.source === "user_explicit" || extracted.source === "user_approved");

          const saved = await memory.saveMemory({
            userId,
            sessionId,
            conversationId,
            type: extracted.type as MemoryType,
            content: extracted.content,
            contextQualifier: extracted.contextQualifier,
            source: extracted.source as MemorySource,
            confidence: extracted.confidence as MemoryConfidence,
            status: isAutoSave ? "confirmed" : "pending",
          });

          if (isAutoSave) {
            yield { type: "memory_saved", content: extracted.content, memoryType: extracted.type };
          } else {
            yield {
              type: "memory_suggestion",
              memoryId: saved.id,
              content: extracted.content,
              memoryType: extracted.type,
            };
          }
        } catch {
          // Memory save is non-critical — continue
        }
      }
    }

    // ── Revision phase (one round max, non-streaming) ──────────────────────
    if (reviewResult.verdict === "revise" && reviewResult.feedback) {
      const lastOutput = specialistOutputs[specialistOutputs.length - 1];
      const lastAgent = team.agents.find((a) => a.id === lastOutput.agentId);

      if (lastAgent) {
        yield { type: "status", content: `${leadName} sent feedback to ${lastOutput.agentName}...` };
        try {
          const revisionEnvelope = assembleRevisionHandoff(
            lastAgent,
            userMessage,
            lastOutput.content,
            reviewResult.feedback,
            baseSections,
          );
          const revised = await agentExecution.executeAgent(
            { systemPrompt: revisionEnvelope.systemPrompt, model: lastAgent.model },
            revisionEnvelope.messages,
          );
          session.logTokens(sessionId, revised.inputTokens, revised.outputTokens).catch(() => {});
          // Update the output in the array and save to DB
          specialistOutputs[specialistOutputs.length - 1] = {
            ...lastOutput,
            content: revised.content,
          };
          await conversation.addMessage(conversationId, {
            role: "assistant",
            agentId: lastAgent.id,
            content: revised.content,
          });
        } catch {
          // Revision failed — use original output
        }
      }
    }

    // ── Ask user phase (if more context needed) ────────────────────────────
    if (reviewResult.verdict === "ask_user" && reviewResult.question) {
      yield { type: "status", content: `${leadName} needs more information...` };
      yield { type: "agent_start", agent: leadName, role: "Team Lead" };

      const questionPrompt = `${directAnswerPrompt}\n\nAsk the user this specific question to proceed: ${reviewResult.question}`;
      let fullContent = "";
      for await (const chunk of agentExecution.streamAgent(
        { systemPrompt: questionPrompt },
        [...history, { role: "user" as const, content: userMessage }],
      )) {
        if (chunk.type === "text") {
          yield { type: "text", content: chunk.content };
          fullContent += chunk.content;
        } else if (chunk.type === "usage") {
          session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(() => {});
        }
      }
      await conversation.addMessage(conversationId, { role: "assistant", content: fullContent });
      yield { type: "agent_done", agent: leadName };
      return; // No synthesis — wait for user to answer
    }

    // ── Synthesis phase (streaming, visible as Team Lead bubble) ──────────
    yield { type: "status", content: `${leadName} is preparing your response...` };
    yield { type: "agent_start", agent: leadName, role: "Team Lead" };

    const synthesisEnvelope = assembleSynthesisHandoff(
      directAnswerPrompt,
      userMessage,
      history,
      specialistOutputs,
      allSections,
      memoryBlock,
    );

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: synthesisEnvelope.systemPrompt },
      synthesisEnvelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content };
        fullContent += chunk.content;
      } else if (chunk.type === "usage") {
        session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(() => {});
      }
    }

    await conversation.addMessage(conversationId, { role: "assistant", content: fullContent });
    yield { type: "agent_done", agent: leadName };
  }

  async function* handleSingleAgent(
    agentId: string | undefined,
    message: string,
    history: ChatMessage[],
    conversationId: string,
    contextSections: ContextSection[],
    allContextSections: ContextSection[] = [],
    memoryBlock: string,
    userId: string,
    sessionId: string,
  ): AsyncIterable<OrchestratorEvent> {
    // Find the specialist. Fallback to first non-team-lead specialist, NOT the team lead.
    const specialists = team.agents.filter((a) => !a.isTeamLead);
    const agent = team.agents.find((a) => a.id === agentId && !a.isTeamLead)
      ?? specialists[0];

    // If no specialist found (all agents are team lead, or agentId was invalid), fall through to direct
    if (!agent) {
      yield* handleDirect(message, history, conversationId, allContextSections, memoryBlock, sessionId, userId);
      return;
    }
    const envelope = assembleAgentHandoff(agent, message, history, [], contextSections, memoryBlock);
    const verb = ROLE_VERBS[agent.role] ?? "working";

    yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role };

    let fullContent = "";
    let wasTruncated = false;
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt, model: agent.model },
      envelope.messages,
    )) {
      if (chunk.type === "text") {
        yield { type: "text", content: chunk.content };
        fullContent += chunk.content;
      } else if (chunk.type === "truncated") {
        wasTruncated = true;
      } else if (chunk.type === "usage") {
        session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(() => {});
      }
    }

    // If the specialist was truncated, append a note so the review step knows
    if (wasTruncated) {
      fullContent += "\n\n[Note: This response was cut off due to length limits and is incomplete.]";
    }

    // Save specialist output to DB
    await conversation.addMessage(conversationId, {
      role: "assistant",
      agentId: agent.id,
      content: fullContent,
    });
    await conversation.updateLastAgent(conversationId, agent.id);

    yield { type: "agent_done", agent: agent.name };

    // Team lead reviews and synthesizes
    const outputs: AgentOutput[] = [{ agentId: agent.id, agentName: agent.name, role: agent.role, content: fullContent }];
    yield* reviewAndSynthesize(message, history, outputs, conversationId, contextSections, allContextSections, memoryBlock, userId, sessionId);
  }

  async function* handleTeam(
    message: string,
    history: ChatMessage[],
    conversationId: string,
    contextSections: ContextSection[],
    allContextSections: ContextSection[] = [],
    memoryBlock: string,
    userId: string,
    sessionId: string,
  ): AsyncIterable<OrchestratorEvent> {
    // Only run specialist agents — the team lead is the orchestrator, not a worker
    const specialists = team.agents.filter((a) => !a.isTeamLead);

    // If only 1 specialist, fall through to single agent instead of a "team" run
    if (specialists.length <= 1 && specialists[0]) {
      yield* handleSingleAgent(specialists[0].id, message, history, conversationId, contextSections, allContextSections, memoryBlock, userId, sessionId);
      return;
    }

    const outputs: AgentOutput[] = [];
    let lastAgent = specialists[specialists.length - 1];

    for (const agent of specialists) {
      const verb = ROLE_VERBS[agent.role] ?? "working";
      yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
      yield { type: "agent_start", agent: agent.name, role: agent.role };

      // Phase 7 enhancement: filter contextSections by agent.contextRequirements
      const envelope = assembleAgentHandoff(agent, message, history, outputs, contextSections, memoryBlock);
      let fullContent = "";
      let wasTruncated = false;

      for await (const chunk of agentExecution.streamAgent(
        { systemPrompt: envelope.systemPrompt, model: agent.model },
        envelope.messages,
      )) {
        if (chunk.type === "text") {
          yield { type: "text", content: chunk.content };
          fullContent += chunk.content;
        } else if (chunk.type === "truncated") {
          wasTruncated = true;
        } else if (chunk.type === "usage") {
          session.logTokens(sessionId, chunk.inputTokens, chunk.outputTokens).catch(() => {});
        }
      }

      if (wasTruncated) {
        fullContent += "\n\n[Note: This response was cut off due to length limits and is incomplete.]";
      }

      yield { type: "agent_done", agent: agent.name };

      // Save each agent's output to DB
      await conversation.addMessage(conversationId, {
        role: "assistant",
        agentId: agent.id,
        content: fullContent,
      });

      outputs.push({
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        content: fullContent,
      });

      lastAgent = agent;
    }

    // Track the last agent for follow-up routing
    await conversation.updateLastAgent(conversationId, lastAgent.id);

    // Team lead reviews and synthesizes all specialist outputs
    yield* reviewAndSynthesize(message, history, outputs, conversationId, contextSections, allContextSections, memoryBlock, userId, sessionId);
  }

  return { handleMessage };
}
