import type { AgentTemplate, AgentOutput, ChatMessage, HandoffEnvelope } from "./types";
import type { ContextSection } from "../context-profile/types";
import { extractJson } from "./utils";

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
 * Accepts optional contextSections to inject PCP into the prompt.
 */
export function assembleDirectHandoff(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  contextSections?: ContextSection[],
): HandoffEnvelope {
  let systemPrompt = directPrompt;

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
): HandoffEnvelope {
  const systemPrompt = compileSystemPrompt(agent, contextSections);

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

export interface ReviewResult {
  verdict: ReviewVerdict;
  feedback?: string;  // populated when verdict is "revise"
  question?: string;  // populated when verdict is "ask_user"
}

/**
 * Parse the team lead's review verdict from raw LLM output.
 * Defaults to "approve" on any parse failure so the workflow always continues.
 */
export function parseReviewVerdict(raw: string): ReviewResult {
  try {
    const jsonStr = extractJson(raw);
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const verdict = parsed.verdict as string;
    if (!["approve", "revise", "ask_user"].includes(verdict)) {
      return { verdict: "approve" };
    }
    return {
      verdict: verdict as ReviewVerdict,
      feedback: typeof parsed.feedback === "string" ? parsed.feedback : undefined,
      question: typeof parsed.question === "string" ? parsed.question : undefined,
    };
  } catch {
    return { verdict: "approve" };
  }
}

/**
 * Build the review handoff: team lead evaluates specialist output quality.
 * Kept deliberately short to minimize token cost — this is a classification call.
 */
export function assembleReviewHandoff(
  leadName: string,
  userMessage: string,
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
): HandoffEnvelope {
  let systemPrompt = `You are ${leadName}, reviewing your team's work before presenting it to the user.

Evaluate the specialist output against the user's request:
1. Does the output actually answer what the user ASKED TO DO? (If they asked for writing but got research, that's a mismatch.)
2. Is anything important missing or clearly wrong?
3. Is the response an appropriate length? (Walls of text need to be flagged.)
4. Does the user need to provide more context before this can be answered well?

Respond with ONLY valid JSON — no other text:
{"verdict": "approve"} — output is good, ready to present
{"verdict": "revise", "feedback": "specific instruction for the specialist"} — real quality issue
{"verdict": "ask_user", "question": "what to ask the user"} — need more info from user

Be pragmatic, not a perfectionist. If the output is 80%+ there, approve it. Only request revision for genuine problems — but DO flag task-type mismatches (research when writing was asked, etc.).`;

  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  const outputSections = [
    `## User's Request\n${userMessage}`,
    ...specialistOutputs.map((o) => `## ${o.agentName} (${o.role}) Output\n${o.content}`),
  ];

  return {
    systemPrompt,
    messages: [{ role: "user", content: outputSections.join("\n\n") }],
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
  const systemPrompt = compileSystemPrompt(agent, contextSections);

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
 */
export function assembleSynthesisHandoff(
  directPrompt: string,
  userMessage: string,
  history: ChatMessage[],
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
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
- If the specialists' output reveals a capability gap (e.g., they researched but the user needed writing), acknowledge it and suggest creating a specialist. End with [CREATE_AGENT].`;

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
