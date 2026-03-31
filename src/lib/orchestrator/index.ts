import type { AgentExecutionModule, ChatMessage } from "../agent-execution/types";
import type {
  OrchestratorModule,
  OrchestratorEvent,
  AgentOutput,
} from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { ConversationModule } from "../conversation/types";
import { createRouter } from "./router";
import { assembleAgentHandoff, assembleDirectHandoff } from "./prompt-assembler";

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
}

export function createOrchestrator({
  agentExecution,
  team,
  directAnswerPrompt,
  conversation,
}: OrchestratorDeps): OrchestratorModule {
  const router = createRouter(agentExecution, team);

  async function* handleMessage(
    message: string,
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    // Load conversation state from DB
    const [conv, storedMessages] = await Promise.all([
      conversation.get(conversationId),
      conversation.getMessages(conversationId),
    ]);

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

    try {
      if (decision.intent === "direct") {
        yield* handleDirect(message, history, conversationId);
      } else if (decision.intent === "single_agent") {
        yield* handleSingleAgent(decision.agentId, message, history, conversationId);
      } else {
        yield* handleTeam(message, history, conversationId);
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
  ): AsyncIterable<OrchestratorEvent> {
    const envelope = assembleDirectHandoff(directAnswerPrompt, message, history);
    yield { type: "agent_start", agent: "Trellis", role: "Assistant" };

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
      fullContent += chunk;
    }

    // Save the direct response to DB (no agent_id — it's the team lead)
    await conversation.addMessage(conversationId, {
      role: "assistant",
      content: fullContent,
    });

    yield { type: "agent_done", agent: "Trellis" };
  }

  async function* handleSingleAgent(
    agentId: string | undefined,
    message: string,
    history: ChatMessage[],
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const agent = team.agents.find((a) => a.id === agentId) ?? team.agents[0];
    const envelope = assembleAgentHandoff(agent, message, history, []);
    const verb = ROLE_VERBS[agent.role] ?? "working";

    yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role };

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt, model: agent.model },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
      fullContent += chunk;
    }

    // Save to DB
    await conversation.addMessage(conversationId, {
      role: "assistant",
      agentId: agent.id,
      content: fullContent,
    });
    await conversation.updateLastAgent(conversationId, agent.id);

    yield { type: "agent_done", agent: agent.name };
  }

  async function* handleTeam(
    message: string,
    history: ChatMessage[],
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const outputs: AgentOutput[] = [];
    let lastAgent = team.agents[team.agents.length - 1];

    for (const agent of team.agents) {
      const verb = ROLE_VERBS[agent.role] ?? "working";
      yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
      yield { type: "agent_start", agent: agent.name, role: agent.role };

      const envelope = assembleAgentHandoff(agent, message, history, outputs);
      let fullContent = "";

      for await (const chunk of agentExecution.streamAgent(
        { systemPrompt: envelope.systemPrompt, model: agent.model },
        envelope.messages,
      )) {
        yield { type: "text", content: chunk };
        fullContent += chunk;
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
  }

  return { handleMessage };
}
