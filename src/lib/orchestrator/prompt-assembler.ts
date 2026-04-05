import type { AgentTemplate, AgentOutput, ChatMessage, HandoffEnvelope } from "./types";
import type { ContextSection } from "../context-profile/types";
import type { ScoredMemory } from "../memory/types";
import type { Tool, ToolCall } from "../agent-execution/types";

const SPECIALIST_GUARDRAIL = `\n\nIMPORTANT: You are a specialist. Never output [CREATE_AGENT], suggest creating agents, or try to manage the team. Focus only on your task. Team management is the team lead's job.`;

/**
 * Format a snake_case section key into Title Case for display.
 */
function formatSectionKey(key: string): string {
  return key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Build the "About This User" PCP block from context sections.
 * Returns an empty string if no sections have content.
 */
function buildPcpBlock(contextSections: ContextSection[]): string {
  const activeSections = contextSections.filter((s) => s.content.trim() !== '');
  if (activeSections.length === 0) return '';

  const lines = activeSections
    .map((s) => `**${formatSectionKey(s.sectionKey)}**: ${s.content}`)
    .join('\n');
  return `\n\n## About This User\n${lines}`;
}

/**
 * Format a memory's age relative to now.
 */
function formatAge(date: Date): string {
  const days = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/**
 * R5: Build the "What You Remember" memory block for injection into the team lead's prompt.
 *
 * Placement matters: top = Lessons (corrections), middle = Knowledge/Habits,
 * end = Decisions/low-confidence context. Follows "lost in the middle" research.
 *
 * Budget: ~2,000 tokens max. High-confidence (finalScore >= 0.85) listed directly.
 * Low-confidence listed under a "less sure" heading with instruction to ask the user.
 */
export function buildMemoryBlock(memories: ScoredMemory[]): string {
  if (memories.length === 0) return "";

  const HIGH_THRESHOLD = 0.85;
  const highConf = memories.filter((m) => m.finalScore >= HIGH_THRESHOLD);
  const lowConf = memories.filter((m) => m.finalScore < HIGH_THRESHOLD).slice(0, 5);

  const typeHeadings: Record<string, string> = {
    lesson: "Lessons — always follow these",
    knowledge: "Knowledge — reference material",
    habit: "Habits — user patterns",
    decision: "Decisions — established facts",
  };

  const sections: string[] = [];

  // Group high-confidence by type
  const byType: Record<string, ScoredMemory[]> = {};
  for (const m of highConf) {
    if (!byType[m.type]) byType[m.type] = [];
    byType[m.type].push(m);
  }

  // Order: lessons first (R5 placement), then others
  const typeOrder = ["lesson", "knowledge", "habit", "decision"];
  for (const type of typeOrder) {
    const items = byType[type];
    if (!items?.length) continue;
    const lines = items
      .map((m) => {
        const age = formatAge(m.createdAt);
        const qualifier = m.contextQualifier ? ` (${m.contextQualifier})` : "";
        return `- ${m.content}${qualifier} (${age})`;
      })
      .join("\n");
    sections.push(`[${typeHeadings[type]}]\n${lines}`);
  }

  // Low-confidence context at the end (R5 placement)
  if (lowConf.length > 0) {
    const lines = lowConf
      .map((m) => {
        const age = formatAge(m.createdAt);
        return `- ${m.content} (${age})`;
      })
      .join("\n");
    sections.push(
      `[Relevant context you're less sure about — confirm with the user if useful]\n${lines}`
    );
  }

  if (sections.length === 0) return "";
  return `\n\n## What You Remember\n${sections.join("\n\n")}`;
}

/**
 * Compile a system prompt for an agent, either from structured fields
 * or falling back to the stored systemPrompt string.
 *
 * Injects PCP context if contextSections are provided.
 */
export function compileSystemPrompt(
  agent: AgentTemplate,
  contextSections?: ContextSection[],
): string {
  const hasStructuredFields = typeof agent.steps === 'string' && agent.steps.trim() !== '';

  let prompt: string;

  if (hasStructuredFields) {
    prompt = `You are ${agent.name}, a ${agent.role.toLowerCase()}${agent.domain ? ` specializing in ${agent.domain}` : ''}.`;

    if (agent.steps) {
      prompt += `\n\n## How to approach tasks\n${agent.steps}`;
    }
    if (agent.outputExample) {
      prompt += `\n\n## What good output looks like\n${agent.outputExample}`;
    }
    if (agent.gotchas) {
      prompt += `\n\n## Things to avoid\n${agent.gotchas}`;
    }
    if (agent.personalitySummary) {
      prompt += `\n\n## Your personality\n${agent.personalitySummary}`;
    }
  } else {
    prompt = agent.systemPrompt;
  }

  if (contextSections && contextSections.length > 0) {
    prompt += buildPcpBlock(contextSections);
  }

  return prompt;
}

/**
 * Build a handoff envelope for a direct answer (no team).
 * R5: memoryBlock injected between base prompt and PCP block.
 */
export function assembleDirectHandoff(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
): HandoffEnvelope {
  let systemPrompt = directPrompt;

  if (memoryBlock) {
    systemPrompt += memoryBlock;
  }

  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  return {
    systemPrompt,
    messages: [...history, { role: "user", content: message }],
  };
}

/**
 * Build a handoff envelope for an agent call.
 *
 * First agent (no prior outputs): gets conversation history + user message.
 * Subsequent agents: get a single constructed message with the original request
 * and all prior agent outputs, clearly labeled.
 *
 * Accepts optional contextSections to inject PCP into the system prompt.
 */
export function assembleAgentHandoff(
  agent: AgentTemplate,
  message: string,
  history: ChatMessage[],
  priorOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
): HandoffEnvelope {
  // R5: build base prompt, inject memory block, then PCP, then guardrail (must be last)
  let basePrompt = compileSystemPrompt(agent);
  if (memoryBlock) basePrompt += memoryBlock;
  if (contextSections && contextSections.length > 0) basePrompt += buildPcpBlock(contextSections);
  const systemPrompt = agent.isTeamLead ? basePrompt : basePrompt + SPECIALIST_GUARDRAIL;

  if (priorOutputs.length === 0) {
    return {
      systemPrompt,
      messages: [...history, { role: "user", content: message }],
    };
  }

  const sections = [
    `## Original Request\n${message}`,
    ...priorOutputs.map(
      (output) =>
        `## ${output.agentName}'s ${output.role} Output\n${output.content}`,
    ),
    `## Your Task\nBased on the above, produce your ${agent.role.toLowerCase()} output.`,
  ];

  return {
    systemPrompt,
    messages: [{ role: "user", content: sections.join("\n\n") }],
  };
}

// ─── Team Lead Review + Synthesis ────────────────────────────────────────────

export type ReviewVerdict = "approve" | "revise" | "ask_user";

/** Extracted memory candidate from the review step */
export interface ExtractedMemory {
  type: string;
  content: string;
  confidence: string;
  source: string;
  contextQualifier?: string;
}

export interface ReviewResult {
  verdict: ReviewVerdict;
  feedback?: string;
  question?: string;
  memories?: ExtractedMemory[];
}

/**
 * Tool used by the team lead to confirm or override the router's "direct" decision.
 * The team lead has full context (history + PCP + memories) and can dispatch to a
 * specialist if it recognizes the message requires specialist work.
 */
export const RESOLVE_INTENT_TOOL: Tool = {
  name: "resolve_direct_intent",
  description: "Decide whether to answer this message directly or dispatch it to a specialist.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["answer", "dispatch"],
        description: "answer = respond directly to the user; dispatch = send work to a specialist",
      },
      agentName: {
        type: "string",
        description: "Name of the specialist to dispatch to. Required when action is dispatch.",
      },
      task: {
        type: "string",
        description: "Specific task description for the specialist. Required when action is dispatch.",
      },
      reasoning: {
        type: "string",
        description: "Brief explanation of the decision.",
      },
    },
    required: ["action", "reasoning"],
  },
};

/**
 * Build the envelope for the team lead's dispatch pre-check.
 * Called before streaming a direct response — lets the team lead override
 * the router if it recognizes work should go to a specialist.
 */
export function assembleDirectIntentCheck(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
): HandoffEnvelope & { tool: Tool; toolChoice: { type: "tool"; name: string } } {
  let systemPrompt = directPrompt;

  systemPrompt += `\n\n## Routing Decision
The routing system classified this message as "direct" (for you to answer). But you have more context than the router.

Decide: should you answer this yourself, or should a specialist handle it?

Use "dispatch" ONLY when:
- The message is clearly requesting work a specialist should do (research, writing, analysis, planning, coding)
- OR the user is approving/confirming work that was previously discussed ("yes", "do it", "go ahead", "ya lets do it")
- OR a previous specialist dispatch failed or got confused and needs to be retried with the correct task

Use "answer" for everything else — questions, conversation, clarification, casual chat, meta-questions about capabilities.`;

  if (memoryBlock) {
    systemPrompt += memoryBlock;
  }
  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  return {
    systemPrompt,
    messages: [...history, { role: "user", content: message }],
    tool: RESOLVE_INTENT_TOOL,
    toolChoice: { type: "tool", name: "resolve_direct_intent" },
  };
}

/** The tool definition used by the review step */
export const REVIEW_TOOL: Tool = {
  name: "submit_review",
  description: "Submit the review verdict and any memory candidates extracted from this interaction.",
  input_schema: {
    type: "object",
    properties: {
      verdict: {
        type: "string",
        enum: ["approve", "revise", "ask_user"],
        description: "approve = ready to present; revise = send back to specialist; ask_user = need more info",
      },
      feedback: {
        type: "string",
        description: "Specific revision instruction for the specialist. Required when verdict is 'revise'.",
      },
      question: {
        type: "string",
        description: "Question to ask the user. Required when verdict is 'ask_user'.",
      },
      memories: {
        type: "array",
        description: "Memory candidates from this interaction. May be empty — only include things clearly worth remembering.",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["lesson", "knowledge", "habit", "decision"] },
            content: { type: "string", description: "What to remember." },
            confidence: {
              type: "string",
              enum: ["high", "medium"],
              description: "high = user explicitly stated/corrected; medium = inferred pattern or approved output",
            },
            source: {
              type: "string",
              enum: ["user_explicit", "user_approved", "system_detected"],
              description: "user_explicit = direct instruction/correction; user_approved = from accepted output; system_detected = inferred pattern",
            },
            contextQualifier: {
              type: "string",
              description: "Optional context qualifier, e.g. 'for client emails', 'when researching'.",
            },
          },
          required: ["type", "content", "confidence", "source"],
        },
      },
    },
    required: ["verdict"],
  },
};

const VALID_MEMORY_TYPES = new Set(["lesson", "knowledge", "habit", "decision"]);
const VALID_SOURCES = new Set(["user_explicit", "user_approved", "system_detected"]);
const VALID_CONFIDENCE = new Set(["high", "medium"]);

/**
 * Parse a review tool call result into a ReviewResult.
 * Defaults to "approve" if the tool call is missing or malformed.
 */
export function parseReviewToolCall(toolCall: ToolCall | undefined): ReviewResult {
  if (!toolCall || toolCall.name !== "submit_review") {
    return { verdict: "approve" };
  }

  const input = toolCall.input as Record<string, unknown>;
  const verdict = input.verdict as string;

  if (!["approve", "revise", "ask_user"].includes(verdict)) {
    return { verdict: "approve" };
  }

  const memoriesRaw = Array.isArray(input.memories) ? input.memories : [];
  const memories: ExtractedMemory[] = memoriesRaw
    .filter(
      (m): m is Record<string, unknown> =>
        typeof m === "object" &&
        m !== null &&
        typeof m.type === "string" &&
        VALID_MEMORY_TYPES.has(m.type) &&
        typeof m.content === "string" &&
        (m.content as string).trim() !== "" &&
        typeof m.confidence === "string" &&
        VALID_CONFIDENCE.has(m.confidence) &&
        typeof m.source === "string" &&
        VALID_SOURCES.has(m.source),
    )
    .map((m) => ({
      type: m.type as string,
      content: (m.content as string).trim(),
      confidence: m.confidence as string,
      source: m.source as string,
      contextQualifier: typeof m.contextQualifier === "string" ? m.contextQualifier : undefined,
    }));

  return {
    verdict: verdict as ReviewVerdict,
    feedback: typeof input.feedback === "string" ? input.feedback : undefined,
    question: typeof input.question === "string" ? input.question : undefined,
    memories: memories.length > 0 ? memories : undefined,
  };
}



/**
 * Build the review handoff: team lead evaluates specialist output quality.
 * Uses the submit_review tool for guaranteed structured output (no JSON parsing).
 */
export function assembleReviewHandoff(
  leadName: string,
  userMessage: string,
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  history?: ChatMessage[],
): HandoffEnvelope & { tool: Tool; toolChoice: { type: "tool"; name: string } } {
  let systemPrompt = `You are ${leadName}, reviewing your team's work. You are talking about YOUR person — address them directly, never refer to them as "the user" in third person.

Evaluate the specialist output against what they asked for:
1. Does the output actually answer what they ASKED TO DO? Consider the full conversation context, not just the latest message.
2. Is anything important missing or clearly wrong?
3. Is the response an appropriate length? (Walls of text need to be flagged.)
4. Short follow-ups like "yes", "do it", "go ahead", "ya lets do it" that clearly reference something from the conversation ARE the request — approve them, don't ask for clarification.

Use the submit_review tool to record your verdict and any memories worth saving. Be pragmatic — if the output is 80%+ there, approve it. Only use ask_user when genuinely ambiguous, not when the answer is obvious from context.`;

  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  const outputSections = [
    `## Latest Message\n${userMessage}`,
    ...specialistOutputs.map((o) => `## ${o.agentName} (${o.role}) Output\n${o.content}`),
  ];

  return {
    systemPrompt,
    messages: [
      ...(history ?? []),
      { role: "user", content: outputSections.join("\n\n") },
    ],
    tool: REVIEW_TOOL,
    toolChoice: { type: "tool", name: "submit_review" },
  };
}

/**
 * Build the revision handoff: specialist receives team lead feedback and revises.
 */
export function assembleRevisionHandoff(
  agent: AgentTemplate,
  userMessage: string,
  originalOutput: string,
  feedback: string,
  contextSections?: ContextSection[],
): HandoffEnvelope {
  let systemPrompt = compileSystemPrompt(agent, contextSections);
  if (!agent.isTeamLead) systemPrompt += SPECIALIST_GUARDRAIL;

  const sections = [
    `## Original Request\n${userMessage}`,
    `## Your Previous Output\n${originalOutput}`,
    `## Team Lead Feedback\n${feedback}`,
    `## Your Task\nRevise your output based on the feedback above. Address the specific issues raised.`,
  ];

  return {
    systemPrompt,
    messages: [{ role: "user", content: sections.join("\n\n") }],
  };
}

/**
 * Build the synthesis handoff: team lead presents the final result to the user.
 * R5: memoryBlock injected between base prompt and PCP block.
 */
export function assembleSynthesisHandoff(
  directPrompt: string,
  userMessage: string,
  history: ChatMessage[],
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
): HandoffEnvelope {
  let systemPrompt = directPrompt;

  systemPrompt += `

## Presenting Your Team's Work
You are speaking DIRECTLY to the user. This is YOUR response to them — not a delegation, not instructions to a specialist.
- Lead with the answer. Don't narrate the process ("First Ming researched, then...").
- NEVER write delegation text like "DELEGATE TO...", "Please create...", or instructions addressed to a specialist. You are talking to the user, not your team.
- If one specialist produced the deliverable, present it directly with light framing.
- If multiple contributed, synthesize the key result.
- Add your own judgment where it helps. Keep framing brief — the specialist output is the value.
- CAPABILITY GAP CHECK: Compare what the user ASKED TO DO (write, analyze, code, plan, etc.) with each specialist's ROLE. If a specialist was asked to do work outside their role (e.g., a Researcher wrote a paper draft, or an Analyst created marketing copy), present their output first, then on a new paragraph acknowledge that this task is outside their specialty and name the specific type of specialist the user should create (e.g., "For ongoing paper writing, a dedicated Writer would serve you better than ZaZa"). End with [CREATE_AGENT]. Don't flag this if the mismatch was minor or the output fully met the user's need.`;

  if (memoryBlock) {
    systemPrompt += memoryBlock;
  }

  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  const outputSections = [
    ...specialistOutputs.map((o) => `## ${o.agentName} (${o.role}) Output\n${o.content}`),
    `## Your Task\nPresent these results to the user. Address their original request: "${userMessage}"`,
  ];

  return {
    systemPrompt,
    messages: [
      ...history,
      { role: "user", content: outputSections.join("\n\n") },
    ],
  };
}
