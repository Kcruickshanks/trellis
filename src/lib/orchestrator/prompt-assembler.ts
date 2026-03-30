import type { AgentTemplate, AgentOutput, ChatMessage, HandoffEnvelope } from "./types";

/**
 * Build a handoff envelope for a direct answer (no team).
 */
export function assembleDirectHandoff(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
): HandoffEnvelope {
  return {
    systemPrompt: directPrompt,
    messages: [...history, { role: "user", content: message }],
  };
}

/**
 * Build a handoff envelope for an agent call.
 *
 * First agent (no prior outputs): gets conversation history + user message.
 * Subsequent agents: get a single constructed message with the original request
 * and all prior agent outputs, clearly labeled.
 */
export function assembleAgentHandoff(
  agent: AgentTemplate,
  message: string,
  history: ChatMessage[],
  priorOutputs: AgentOutput[],
): HandoffEnvelope {
  if (priorOutputs.length === 0) {
    return {
      systemPrompt: agent.systemPrompt,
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
    systemPrompt: agent.systemPrompt,
    messages: [{ role: "user", content: sections.join("\n\n") }],
  };
}
