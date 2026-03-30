import { describe, it, expect } from "vitest";
import { assembleDirectHandoff, assembleAgentHandoff } from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import type { AgentOutput, ChatMessage } from "../types";

const history: ChatMessage[] = [
  { role: "user", content: "Earlier question" },
  { role: "assistant", content: "Earlier answer" },
];

describe("assembleDirectHandoff", () => {
  it("uses the direct-answer prompt as system prompt", () => {
    const envelope = assembleDirectHandoff(directAnswerPrompt, "Hello!", []);
    expect(envelope.systemPrompt).toBe(directAnswerPrompt);
  });

  it("includes history and the new user message", () => {
    const envelope = assembleDirectHandoff(directAnswerPrompt, "What is 2+2?", history);
    expect(envelope.messages).toHaveLength(3);
    expect(envelope.messages[0]).toEqual({ role: "user", content: "Earlier question" });
    expect(envelope.messages[1]).toEqual({ role: "assistant", content: "Earlier answer" });
    expect(envelope.messages[2]).toEqual({ role: "user", content: "What is 2+2?" });
  });
});

describe("assembleAgentHandoff", () => {
  const riley = contentTeam.agents[0];
  const morgan = contentTeam.agents[1];

  it("first agent gets history + user message directly", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    expect(envelope.systemPrompt).toBe(riley.systemPrompt);
    expect(envelope.messages).toHaveLength(3);
    expect(envelope.messages[2]).toEqual({ role: "user", content: "Write a blog post about AI" });
  });

  it("subsequent agent gets a constructed handoff message with prior outputs", () => {
    const priorOutputs: AgentOutput[] = [
      {
        agentId: "researcher",
        agentName: "Riley",
        role: "Researcher",
        content: "Here are my research findings about AI...",
      },
    ];

    const envelope = assembleAgentHandoff(morgan, "Write a blog post about AI", history, priorOutputs);
    expect(envelope.systemPrompt).toBe(morgan.systemPrompt);
    // Subsequent agents get a single constructed message (no history)
    expect(envelope.messages).toHaveLength(1);
    expect(envelope.messages[0].role).toBe("user");
    // The constructed message includes the original request
    expect(envelope.messages[0].content).toContain("Write a blog post about AI");
    // And includes prior agent output with attribution
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Here are my research findings about AI...");
  });

  it("includes all prior outputs for the third agent", () => {
    const priorOutputs: AgentOutput[] = [
      { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Research output" },
      { agentId: "writer", agentName: "Morgan", role: "Writer", content: "Draft output" },
    ];

    const casey = contentTeam.agents[2];
    const envelope = assembleAgentHandoff(casey, "Write a blog post", history, priorOutputs);
    expect(envelope.messages[0].content).toContain("Research output");
    expect(envelope.messages[0].content).toContain("Draft output");
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Morgan");
  });
});
