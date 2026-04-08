import { describe, it, expect } from "vitest";
import {
  assembleDirectHandoff,
  assembleAgentHandoff,
  compileSystemPrompt,
  parseReviewToolCall,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
  buildMemoryBlock,
} from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import type { AgentTemplate, AgentOutput, ChatMessage } from "../types";
import type { ContextSection } from "../../context-profile/types";
import type { ScoredMemory } from "../../memory/types";
import type { ToolCall } from "../../agent-execution/types";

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
    expect(envelope.systemPrompt).toContain(riley.systemPrompt);
    // Specialist guardrail must be present
    expect(envelope.systemPrompt).toContain("Specialist Rules");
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
    expect(envelope.systemPrompt).toContain(morgan.systemPrompt);
    // Specialist guardrail must be present
    expect(envelope.systemPrompt).toContain("Specialist Rules");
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
    expect(prompt).toContain("You are Sam, a writer.");
    // Guardrail is NOT in compileSystemPrompt — it's appended by handoff functions
    expect(prompt).not.toContain("Specialist Rules");
  });

  it("falls back to systemPrompt when steps field is an empty string", () => {
    const agentWithEmptySteps: AgentTemplate = { ...structuredAgent, steps: "   " };
    const prompt = compileSystemPrompt(agentWithEmptySteps);
    expect(prompt).toContain("Fallback system prompt");
    // Guardrail is NOT in compileSystemPrompt — it's appended by handoff functions
    expect(prompt).not.toContain("Specialist Rules");
  });

  it("does NOT contain specialist guardrail (guardrail is appended by handoff functions, not compileSystemPrompt)", () => {
    const teamLeadAgent: AgentTemplate = { ...unstructuredAgent, isTeamLead: true };
    const promptLead = compileSystemPrompt(teamLeadAgent);
    const promptSpec = compileSystemPrompt(unstructuredAgent);
    expect(promptLead).not.toContain("Specialist Rules");
    expect(promptSpec).not.toContain("Specialist Rules");
  });

  it("includes Trellis platform awareness in compiled prompt", () => {
    const prompt = compileSystemPrompt(structuredAgent);
    expect(prompt).toContain("Trellis");
    expect(prompt).toContain("AI team platform");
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

describe("parseReviewToolCall", () => {
  const makeToolCall = (input: Record<string, unknown>): ToolCall => ({
    name: "submit_review",
    input,
  });

  it("parses approve verdict", () => {
    const result = parseReviewToolCall(makeToolCall({ verdict: "approve" }));
    expect(result.verdict).toBe("approve");
  });

  it("parses revise verdict with feedback", () => {
    const result = parseReviewToolCall(makeToolCall({ verdict: "revise", feedback: "needs more depth" }));
    expect(result.verdict).toBe("revise");
    expect(result.feedback).toBe("needs more depth");
  });

  it("parses ask_user verdict with question", () => {
    const result = parseReviewToolCall(makeToolCall({ verdict: "ask_user", question: "What is the target audience?" }));
    expect(result.verdict).toBe("ask_user");
    expect(result.question).toBe("What is the target audience?");
  });

  it("defaults to approve on undefined tool call", () => {
    expect(parseReviewToolCall(undefined)).toEqual({ verdict: "approve" });
  });

  it("defaults to approve on wrong tool name", () => {
    expect(parseReviewToolCall({ name: "wrong_tool", input: { verdict: "approve" } })).toEqual({ verdict: "approve" });
  });

  it("defaults to approve on invalid verdict", () => {
    const result = parseReviewToolCall(makeToolCall({ verdict: "unknown" }));
    expect(result.verdict).toBe("approve");
  });
});

describe("assembleReviewHandoff", () => {
  it("includes the lead name in system prompt", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("Indy");
  });

  it("includes submit_review tool definition", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.tool.name).toBe("submit_review");
    expect(envelope.toolChoice).toEqual({ type: "tool", name: "submit_review" });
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
    expect(envelope.systemPrompt).toContain(riley.systemPrompt);
    // Specialist guardrail must be present
    expect(envelope.systemPrompt).toContain("Specialist Rules");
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

// ─── buildMemoryBlock ──────────────────────────────────────────────────────

function makeScoredMemory(overrides: Partial<ScoredMemory> = {}): ScoredMemory {
  return {
    id: "mem-1",
    userId: "user-1",
    agentId: null,
    sessionId: null,
    conversationId: null,
    projectId: null,
    type: "lesson",
    content: "Always use formal tone",
    contextQualifier: null,
    source: "user_explicit",
    sourceMessage: null,
    confidence: "high",
    status: "confirmed",
    supersededBy: null,
    pinned: false,
    accessCount: 0,
    lastAccessedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    semanticRank: 1,
    keywordRank: 1,
    rrfScore: 0.9,
    finalScore: 0.9,
    ...overrides,
  };
}

describe("buildMemoryBlock", () => {
  it("returns empty string when memories array is empty", () => {
    expect(buildMemoryBlock([])).toBe("");
  });

  it("returns a block with ## What You Remember heading when memories exist", () => {
    const mem = makeScoredMemory({ finalScore: 0.9 });
    const block = buildMemoryBlock([mem]);
    expect(block).toContain("## What You Remember");
    expect(block).toContain("Always use formal tone");
  });

  it("groups high-confidence memories by type heading", () => {
    const lesson = makeScoredMemory({ type: "lesson", content: "No bullet points", finalScore: 0.9 });
    const knowledge = makeScoredMemory({ type: "knowledge", content: "Client X is in healthcare", finalScore: 0.9 });
    const block = buildMemoryBlock([lesson, knowledge]);
    expect(block).toContain("Lessons");
    expect(block).toContain("No bullet points");
    expect(block).toContain("Knowledge");
    expect(block).toContain("Client X is in healthcare");
  });

  it("puts low-confidence memories under 'less sure' heading", () => {
    const highMem = makeScoredMemory({ content: "High confidence fact", finalScore: 0.9 });
    const lowMem = makeScoredMemory({ content: "Uncertain pattern", finalScore: 0.5 });
    const block = buildMemoryBlock([highMem, lowMem]);
    expect(block).toContain("less sure");
    expect(block).toContain("Uncertain pattern");
  });

  it("caps low-confidence memories at 5", () => {
    const lowMems = Array.from({ length: 8 }, (_, i) =>
      makeScoredMemory({ id: `mem-${i}`, content: `Low fact ${i}`, finalScore: 0.3 })
    );
    const block = buildMemoryBlock(lowMems);
    // Should show at most 5 low-confidence items
    const matches = (block.match(/Low fact/g) ?? []).length;
    expect(matches).toBeLessThanOrEqual(5);
  });

  it("includes context qualifier when present", () => {
    const mem = makeScoredMemory({ contextQualifier: "for client emails", finalScore: 0.9 });
    const block = buildMemoryBlock([mem]);
    expect(block).toContain("for client emails");
  });

  it("is backward compatible — omitting tokenBudget still returns non-empty block", () => {
    const mem = makeScoredMemory({ finalScore: 0.9 });
    const block = buildMemoryBlock([mem]);
    expect(block).toContain("## What You Remember");
    expect(block).toContain("Always use formal tone");
  });

  it("enforces token budget — tight budget excludes later items", () => {
    // Each memory has ~200 char content (~50 tokens). Budget of 100 fits at most 1-2 items.
    const longContent = "A".repeat(200);
    const mems = Array.from({ length: 5 }, (_, i) =>
      makeScoredMemory({ id: `mem-${i}`, content: `${longContent} item-${i}`, finalScore: 0.9, type: "lesson" })
    );
    const full = buildMemoryBlock(mems);
    const tight = buildMemoryBlock(mems, 100);
    expect(tight.length).toBeLessThan(full.length);
    // The tight budget should exclude at least some items
    const fullMatches = (full.match(/item-/g) ?? []).length;
    const tightMatches = (tight.match(/item-/g) ?? []).length;
    expect(tightMatches).toBeLessThan(fullMatches);
  });

  it("returns empty string when token budget is 0", () => {
    const mem = makeScoredMemory({ finalScore: 0.9 });
    expect(buildMemoryBlock([mem], 0)).toBe("");
  });
});

describe("parseReviewToolCall — memory extraction", () => {
  const makeToolCall = (input: Record<string, unknown>): ToolCall => ({
    name: "submit_review",
    input,
  });

  it("extracts valid memory candidates from memories array", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "approve",
      memories: [
        { type: "lesson", content: "Always cite sources", confidence: "high", source: "user_explicit" },
      ],
    }));
    expect(result.memories).toHaveLength(1);
    expect(result.memories?.[0].content).toBe("Always cite sources");
    expect(result.memories?.[0].type).toBe("lesson");
  });

  it("filters out memories with invalid type", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "approve",
      memories: [{ type: "invalid_type", content: "something", confidence: "high", source: "user_explicit" }],
    }));
    expect(result.memories).toBeUndefined();
  });

  it("filters out memories with invalid confidence", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "approve",
      memories: [{ type: "lesson", content: "test", confidence: "very_high", source: "user_explicit" }],
    }));
    expect(result.memories).toBeUndefined();
  });

  it("filters out memories with empty content", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "approve",
      memories: [{ type: "lesson", content: "  ", confidence: "high", source: "user_explicit" }],
    }));
    expect(result.memories).toBeUndefined();
  });

  it("returns undefined memories when array is empty", () => {
    const result = parseReviewToolCall(makeToolCall({ verdict: "approve", memories: [] }));
    expect(result.memories).toBeUndefined();
  });

  it("still parses verdict correctly when memories are present", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "revise",
      feedback: "needs more depth",
      memories: [{ type: "lesson", content: "user prefers detail", confidence: "medium", source: "system_detected" }],
    }));
    expect(result.verdict).toBe("revise");
    expect(result.feedback).toBe("needs more depth");
    expect(result.memories).toHaveLength(1);
  });
});
