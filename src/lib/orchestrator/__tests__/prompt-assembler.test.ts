import { describe, it, expect } from "vitest";
import {
  assembleDirectHandoff,
  assembleAgentHandoff,
  compileSystemPrompt,
  parseReviewVerdict,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
} from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import type { AgentTemplate, AgentOutput, ChatMessage } from "../types";
import type { ContextSection } from "../../context-profile/types";

const history: ChatMessage[] = [
  { role: "user", content: "Earlier question" },
  { role: "assistant", content: "Earlier answer" },
];

// Helper to build a minimal ContextSection for testing
function makeSection(sectionKey: ContextSection["sectionKey"], content: string): ContextSection {
  return {
    id: `section-${sectionKey}`,
    userId: "user-test",
    sectionKey,
    content,
    version: 1,
    confidence: "high",
    lastSource: "onboarding",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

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

  it("appends PCP block when contextSections with content are provided", () => {
    const sections = [
      makeSection("identity", "Marketing director at a SaaS company"),
      makeSection("communication_style", "Direct and concise"),
    ];
    const envelope = assembleDirectHandoff(directAnswerPrompt, "Hello!", [], sections);
    expect(envelope.systemPrompt).toContain("## About This User");
    expect(envelope.systemPrompt).toContain("Marketing director at a SaaS company");
    expect(envelope.systemPrompt).toContain("Direct and concise");
  });

  it("does NOT append PCP block when all contextSections have empty content", () => {
    const sections = [
      makeSection("identity", ""),
      makeSection("communication_style", "   "),
    ];
    const envelope = assembleDirectHandoff(directAnswerPrompt, "Hello!", [], sections);
    expect(envelope.systemPrompt).not.toContain("## About This User");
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

  it("injects PCP into system prompt when contextSections provided", () => {
    const sections = [makeSection("identity", "Freelance consultant")];
    const envelope = assembleAgentHandoff(riley, "Research AI", history, [], sections);
    expect(envelope.systemPrompt).toContain("## About This User");
    expect(envelope.systemPrompt).toContain("Freelance consultant");
  });

  it("does NOT inject PCP block when all contextSections have empty content", () => {
    const sections = [makeSection("identity", ""), makeSection("communication_style", "")];
    const envelope = assembleAgentHandoff(riley, "Research AI", history, [], sections);
    expect(envelope.systemPrompt).not.toContain("## About This User");
  });
});

describe("compileSystemPrompt", () => {
  const structuredAgent: AgentTemplate = {
    id: "test-agent",
    name: "Taylor",
    role: "Analyst",
    systemPrompt: "Fallback system prompt",
    model: "claude-sonnet-4-20250514",
    domain: "financial data",
    steps: "1. Gather data\n2. Identify trends\n3. Summarize findings",
    outputExample: "A concise bullet-point summary with key metrics",
    gotchas: "Don't confuse correlation with causation",
    personalitySummary: "Precise and methodical",
  };

  const unstructuredAgent: AgentTemplate = {
    id: "unstructured-agent",
    name: "Sam",
    role: "Writer",
    systemPrompt: "You are Sam, a writer.",
    model: "claude-sonnet-4-20250514",
    // No steps field
  };

  it("uses structured format when steps field is present", () => {
    const prompt = compileSystemPrompt(structuredAgent);
    expect(prompt).toContain("You are Taylor, a analyst specializing in financial data.");
    expect(prompt).toContain("## How to approach tasks");
    expect(prompt).toContain("1. Gather data");
    expect(prompt).toContain("## What good output looks like");
    expect(prompt).toContain("A concise bullet-point summary");
    expect(prompt).toContain("## Things to avoid");
    expect(prompt).toContain("Don't confuse correlation with causation");
    expect(prompt).toContain("## Your personality");
    expect(prompt).toContain("Precise and methodical");
    // Should NOT contain the fallback
    expect(prompt).not.toContain("Fallback system prompt");
  });

  it("falls back to systemPrompt when steps field is absent or empty", () => {
    const prompt = compileSystemPrompt(unstructuredAgent);
    expect(prompt).toBe("You are Sam, a writer.");
  });

  it("falls back to systemPrompt when steps field is an empty string", () => {
    const agentWithEmptySteps: AgentTemplate = { ...structuredAgent, steps: "   " };
    const prompt = compileSystemPrompt(agentWithEmptySteps);
    expect(prompt).toBe("Fallback system prompt");
  });

  it("appends PCP block when contextSections with content are provided", () => {
    const sections = [
      makeSection("identity", "Senior product manager"),
      makeSection("goals_and_priorities", "Ship faster, reduce churn"),
    ];
    const prompt = compileSystemPrompt(unstructuredAgent, sections);
    expect(prompt).toContain("## About This User");
    expect(prompt).toContain("**Identity**: Senior product manager");
    expect(prompt).toContain("**Goals And Priorities**: Ship faster, reduce churn");
  });

  it("does NOT append PCP block when all contextSections have empty content", () => {
    const sections = [
      makeSection("identity", ""),
      makeSection("communication_style", "   "),
    ];
    const prompt = compileSystemPrompt(unstructuredAgent, sections);
    expect(prompt).not.toContain("## About This User");
  });

  it("does NOT append PCP block when contextSections is not provided", () => {
    const prompt = compileSystemPrompt(unstructuredAgent);
    expect(prompt).not.toContain("## About This User");
  });

  it("includes only sections with non-empty content in the PCP block", () => {
    const sections = [
      makeSection("identity", "UX designer"),
      makeSection("communication_style", ""),  // empty — should be excluded
      makeSection("goals_and_priorities", "Build intuitive products"),
    ];
    const prompt = compileSystemPrompt(unstructuredAgent, sections);
    expect(prompt).toContain("**Identity**: UX designer");
    expect(prompt).toContain("**Goals And Priorities**: Build intuitive products");
    expect(prompt).not.toContain("Communication Style");
  });
});

// ─── Review + Synthesis functions ─────────────────────────────────────────

const sampleOutputs = [
  { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Research findings here." },
];

describe("parseReviewVerdict", () => {
  it("parses approve verdict", () => {
    expect(parseReviewVerdict('{"verdict":"approve"}')).toEqual({ verdict: "approve" });
  });

  it("parses revise verdict with feedback", () => {
    const result = parseReviewVerdict('{"verdict":"revise","feedback":"needs more depth"}');
    expect(result.verdict).toBe("revise");
    expect(result.feedback).toBe("needs more depth");
  });

  it("parses ask_user verdict with question", () => {
    const result = parseReviewVerdict('{"verdict":"ask_user","question":"What is the target audience?"}');
    expect(result.verdict).toBe("ask_user");
    expect(result.question).toBe("What is the target audience?");
  });

  it("defaults to approve on invalid verdict", () => {
    expect(parseReviewVerdict('{"verdict":"unknown"}')).toEqual({ verdict: "approve" });
  });

  it("defaults to approve on malformed JSON", () => {
    expect(parseReviewVerdict("not json at all")).toEqual({ verdict: "approve" });
  });

  it("extracts JSON from markdown fences", () => {
    const result = parseReviewVerdict('```json\n{"verdict":"approve"}\n```');
    expect(result.verdict).toBe("approve");
  });
});

describe("assembleReviewHandoff", () => {
  it("includes the lead name in system prompt", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("Indy");
  });

  it("includes verdict instructions in system prompt", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("approve");
    expect(envelope.systemPrompt).toContain("revise");
    expect(envelope.systemPrompt).toContain("ask_user");
  });

  it("includes user request and specialist outputs in message", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.messages).toHaveLength(1);
    expect(envelope.messages[0].content).toContain("Help me with research");
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Research findings here.");
  });
});

describe("assembleRevisionHandoff", () => {
  const riley = contentTeam.agents[0];

  it("includes feedback in message", () => {
    const envelope = assembleRevisionHandoff(riley, "Explain AI", "Initial output", "Add more examples");
    expect(envelope.messages[0].content).toContain("Add more examples");
    expect(envelope.messages[0].content).toContain("Initial output");
    expect(envelope.messages[0].content).toContain("Explain AI");
  });

  it("uses the agent system prompt", () => {
    const envelope = assembleRevisionHandoff(riley, "Explain AI", "Initial output", "Add more examples");
    expect(envelope.systemPrompt).toBe(riley.systemPrompt);
  });
});

describe("assembleSynthesisHandoff", () => {
  it("includes synthesis instruction in system prompt", () => {
    const envelope = assembleSynthesisHandoff(directAnswerPrompt, "Help me", history, sampleOutputs);
    expect(envelope.systemPrompt).toContain("Presenting Your Team's Work");
  });

  it("includes specialist outputs in message", () => {
    const envelope = assembleSynthesisHandoff(directAnswerPrompt, "Help me", history, sampleOutputs);
    const lastMsg = envelope.messages[envelope.messages.length - 1];
    expect(lastMsg.content).toContain("Riley");
    expect(lastMsg.content).toContain("Research findings here.");
  });

  it("includes conversation history before specialist outputs", () => {
    const envelope = assembleSynthesisHandoff(directAnswerPrompt, "Help me", history, sampleOutputs);
    expect(envelope.messages[0]).toEqual({ role: "user", content: "Earlier question" });
    expect(envelope.messages[1]).toEqual({ role: "assistant", content: "Earlier answer" });
  });
});
