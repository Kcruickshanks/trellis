import { describe, it, expect, vi } from "vitest";
import {
  assembleDirectHandoff,
  assembleAgentHandoff,
  assembleDecomposition,
  parseDecompositionToolCall,
  briefToUserMessage,
  compileSystemPrompt,
  parseReviewToolCall,
  parsePcpProposalToolCall,
  PROPOSE_PCP_UPDATE_TOOL,
  buildReviewTool,
  assembleReviewHandoff,
  assembleRevisionHandoff,
  assembleSynthesisHandoff,
  buildMemoryBlock,
  truncateForPriorWork,
  buildWorkspaceContextBlock,
  buildWorkspaceContextSummary,
  assembleTeamLeadDecision,
  parseTeamLeadDecision,
} from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import type { AgentTemplate, AgentOutput, ChatMessage, TaskBrief, ToolCounts, PriorAgentWork, WorkspaceRunContext } from "../types";
import { createToolCounts, recordToolUse } from "../types";
import type { ContextSection } from "../../context-profile/types";
import type { ScoredMemory } from "../../memory/types";
import type { CustomTool, ToolCall } from "../../agent-execution/types";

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
    status: "active" as const,
    proposedContent: null,
    proposedByAgentId: null,
    proposedReasoning: null,
    proposedAt: null,
    proposedSourceMemoryId: null,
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

  // Chunk 0.6 — Temporal/Project context threading regression
  it("injects Temporal Context block when temporal options are passed", () => {
    const envelope = assembleDirectHandoff(
      directAnswerPrompt, "Hello!", [], undefined, undefined, undefined, undefined,
      {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
      },
    );
    expect(envelope.systemPrompt).toContain("## Temporal Context");
    expect(envelope.systemPrompt).toContain("Today is Saturday, April 25, 2026");
    expect(envelope.systemPrompt).toContain("15 months before today");
  });

  it("injects Project Context block when projectName is passed", () => {
    const envelope = assembleDirectHandoff(
      directAnswerPrompt, "Hello!", [], undefined, undefined, undefined, undefined,
      { projectName: "Marketing Q3" },
    );
    expect(envelope.systemPrompt).toContain('"Marketing Q3" project');
  });

  it("places Temporal Context before memory + PCP blocks (anchors world-state first)", () => {
    const sections = [makeSection("identity", "PM at a startup")];
    const envelope = assembleDirectHandoff(
      directAnswerPrompt, "Hello!", [], sections,
      "\n\n## What You Remember\n- Likes data viz", undefined, undefined,
      {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
      },
    );
    const temporalIdx = envelope.systemPrompt.indexOf("## Temporal Context");
    const memoryIdx = envelope.systemPrompt.indexOf("## What You Remember");
    const pcpIdx = envelope.systemPrompt.indexOf("## About This User");
    expect(temporalIdx).toBeGreaterThan(-1);
    expect(memoryIdx).toBeGreaterThan(temporalIdx);
    expect(pcpIdx).toBeGreaterThan(memoryIdx);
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

  // Chunk 0.6 — Temporal/Project context threading regression
  it("threads Temporal + Project Context through to compileSystemPrompt", () => {
    const envelope = assembleAgentHandoff(
      riley, "Research GPT-5.5 release", history, [], undefined, undefined, undefined, undefined, undefined,
      {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
        projectName: "AI Industry Research",
      },
    );
    expect(envelope.systemPrompt).toContain("## Temporal Context");
    expect(envelope.systemPrompt).toContain("Today is Saturday, April 25, 2026");
    expect(envelope.systemPrompt).toContain("training data has a cutoff of January 2025");
    expect(envelope.systemPrompt).toContain('"AI Industry Research" project');
    // Existing rule: guardrail still appended after Chunk 0.6 blocks.
    expect(envelope.systemPrompt).toContain("Specialist Rules");
  });

  it("Chunk 0.5 split: Temporal Context lands in variableSuffix; guardrail lands in staticPrefix", () => {
    // Pre-Chunk-0.5 the combined prompt rendered guardrail AFTER temporal
    // (one big string, natural reading order). Post-Chunk-0.5 the cache
    // split puts the static guardrail in the cached prefix and the
    // per-request temporal in the variable suffix; in the COMBINED prompt
    // the textual order flips. The cache split is what the user is paying
    // for in this chunk — pin both halves' membership directly.
    const envelope = assembleAgentHandoff(
      riley, "Research X", history, [], undefined, undefined, undefined, undefined, undefined,
      {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
      },
    );
    // Membership pins (the load-bearing assertion for caching to work):
    expect(envelope.systemBlocks.variableSuffix).toContain("## Temporal Context");
    expect(envelope.systemBlocks.staticPrefix).toContain("Specialist Rules");
    // Temporal MUST NOT leak into the cached prefix or the cache busts daily.
    expect(envelope.systemBlocks.staticPrefix).not.toContain("## Temporal Context");
    // Combined order regression: in the concatenated prompt, guardrail now
    // appears BEFORE temporal (prefix-then-suffix layout).
    const temporalIdx = envelope.systemPrompt.indexOf("## Temporal Context");
    const guardrailIdx = envelope.systemPrompt.indexOf("Specialist Rules");
    expect(temporalIdx).toBeGreaterThan(-1);
    expect(guardrailIdx).toBeGreaterThan(-1);
    expect(guardrailIdx).toBeLessThan(temporalIdx);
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

  it("SPECIALIST_GUARDRAIL includes an instruction-hierarchy preamble naming the precedence order", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    // The preamble must identify the precedence explicitly — this is the C21
    // instruction-hierarchy-explicitness class from the meta-plan.
    expect(envelope.systemPrompt).toContain("Rule priority");
    expect(envelope.systemPrompt).toContain("Specialist Rules");
    // Must name at least these levels so the LLM knows what wins:
    expect(envelope.systemPrompt).toContain("archetype protocol");
    expect(envelope.systemPrompt).toContain("brief");
    expect(envelope.systemPrompt).toMatch(/PCP|memory/);
    // The preamble must appear BEFORE the existing substitution-ban bullet
    // (i.e., at the top of the guardrail, not buried after the bullets).
    const preambleIdx = envelope.systemPrompt.indexOf("Rule priority");
    const substBulletIdx = envelope.systemPrompt.indexOf("NEVER silently substitute");
    expect(preambleIdx).toBeGreaterThan(-1);
    expect(substBulletIdx).toBeGreaterThan(preambleIdx);
  });

  it("injects SPECIALIST_VERIFICATION_PROTOCOL with all 5 numbered sections", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    // Header anchors the block so downstream tests can rely on it being stable.
    expect(envelope.systemPrompt).toContain("## Verification Protocol (Specialist)");
    // Five numbered sections in order.
    expect(envelope.systemPrompt).toContain("### 1. Classify Before Verifying");
    expect(envelope.systemPrompt).toContain("### 2. User-Provided Inputs Are Primary");
    expect(envelope.systemPrompt).toContain("### 3. Error Recovery");
    expect(envelope.systemPrompt).toContain("### 4. Output Structure");
    expect(envelope.systemPrompt).toContain("### 5. Confidence Calibration");
  });

  it("Verification Protocol's Class A/B framing explicitly calls out subject-level fallback + default-to-Class-A", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    // C22 / CLAUDE.md invariant backstop: subject-level trigger is independent
    // of temporal keyword; default-to-Class-A on ambiguity.
    expect(envelope.systemPrompt).toContain("Default to Class A on ambiguity");
    expect(envelope.systemPrompt).toContain("subject-level");
    expect(envelope.systemPrompt).toContain("temporal");
  });

  it("Verification Protocol names the three-case Source-of-X pattern", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    expect(envelope.systemPrompt).toContain("User provided the input");
    expect(envelope.systemPrompt).toContain("External input needed");
    expect(envelope.systemPrompt).toContain("Mixed");
  });

  it("SPECIALIST_VERIFICATION_PROTOCOL is appended ONLY for non-team-lead agents", () => {
    const teamLeadAgent = { ...riley, isTeamLead: true };
    const envelope = assembleAgentHandoff(teamLeadAgent, "Hi", history, []);
    expect(envelope.systemPrompt).not.toContain("## Verification Protocol (Specialist)");
  });

  it("Researcher archetype protocol keeps its domain-adaptive freshness thresholds after strip", () => {
    const envelope = assembleAgentHandoff(riley, "research", history, []);
    // Researcher-specific triggers/thresholds MUST stay in the archetype —
    // the shared block only has the Class A/B shape, not the domains.
    expect(envelope.systemPrompt).toContain("Class A");
    expect(envelope.systemPrompt).toContain("Class B");
    // Domain-adaptive freshness thresholds (fast-moving / quarterly / slow-moving).
    expect(envelope.systemPrompt).toMatch(/2 weeks|quarter|1 year/);
    // At least 5 of the 10 time-varying-subject domains should survive the strip.
    const subjectTokens = ["policy", "grant", "earning", "roster", "ranking", "price"];
    const matches = subjectTokens.filter((s) => envelope.systemPrompt.toLowerCase().includes(s));
    expect(matches.length).toBeGreaterThanOrEqual(5);
    // Stop Conditions stay archetype-specific (numbers reference tool caps).
    expect(envelope.systemPrompt).toContain("Stop Conditions");
    // Iterative search wording stays.
    expect(envelope.systemPrompt).toContain("Iterative");
  });

  it("Researcher's Class A/B naming lives in the archetype; the generic shape lives in the shared block — no duplicate Section 1 header", () => {
    const envelope = assembleAgentHandoff(riley, "research", history, []);
    // The shared block's numbered "### 1. Classify Before Verifying" must appear EXACTLY once.
    const matches = envelope.systemPrompt.match(/### 1\. Classify Before Verifying/g);
    expect(matches?.length ?? 0).toBe(1);
    // The archetype's own Freshness-Check sub-section should no longer carry
    // the generic "default to Class A on ambiguity" clause — that's in the
    // shared block now. Archetype names domains + thresholds.
    const defaultClauseMatches = envelope.systemPrompt.match(/Default to Class A on ambiguity/g);
    // Allow exactly once (in the shared block). Archetype shouldn't duplicate.
    expect(defaultClauseMatches?.length ?? 0).toBe(1);
  });

  it("Writer archetype protocol keeps its domain-specific fact-check triggers after strip", () => {
    const morgan = contentTeam.agents[1]; // Writer
    const envelope = assembleAgentHandoff(morgan, "Write a blog", history, []);
    // Writer-specific triggers survive — what counts as a "fact in prose".
    expect(envelope.systemPrompt).toMatch(/stati?s?tic|named|pric|version/);
    // Keep cross-domain examples — writing spans every domain.
    const writerDomains = ["health", "policy", "sport", "civic", "finance"];
    const matches = writerDomains.filter((d) => envelope.systemPrompt.toLowerCase().includes(d));
    expect(matches.length).toBeGreaterThanOrEqual(3);
    // Archetype-specific rules survive.
    expect(envelope.systemPrompt).toContain("Audience First");
    expect(envelope.systemPrompt).toContain("Match the Format");
    expect(envelope.systemPrompt).toContain("Revisions Replace");
    // Default-to-Class-A clause is in shared block only — archetype shouldn't duplicate.
    const defaultMatches = envelope.systemPrompt.match(/Default to Class A on ambiguity/g);
    expect(defaultMatches?.length ?? 0).toBe(1);
  });

  it("Analyst archetype protocol keeps Methodology-Conclusion-First + domain examples after strip", () => {
    // content-team.ts has no Analyst by default. Synthesize one from an existing template.
    const analystAgent = {
      ...contentTeam.agents[0],
      archetype: "analyst" as const,
      name: "Avery",
      role: "Analyst",
      systemPrompt: "You are Avery, an analyst.",
    };
    const envelope = assembleAgentHandoff(analystAgent, "Analyze Q3 revenue", history, []);
    expect(envelope.systemPrompt).toContain("Methodology Visible, Conclusion First");
    expect(envelope.systemPrompt).toContain("Assumptions Visible");
    expect(envelope.systemPrompt).toContain("Data vs Inference");
    expect(envelope.systemPrompt).toContain("Confidence Levels");
    expect(envelope.systemPrompt).toContain("Actionable Output");
    // Analyst-specific case-mapping (names what "input" means for Analyst = data)
    expect(envelope.systemPrompt).toContain("User-provided data");
    // Cross-domain examples — analyst isn't just finance.
    const analystDomains = ["finance", "health", "civic", "sport", "lifestyle", "marketing"];
    const matches = analystDomains.filter((d) => envelope.systemPrompt.toLowerCase().includes(d));
    expect(matches.length).toBeGreaterThanOrEqual(4);
    // Generic three-case SHAPE wording "User provided the input" from shared block
    // must appear exactly once — the archetype must NOT duplicate the exact wording.
    const genericInputMatches = envelope.systemPrompt.match(/User provided the input/g);
    expect(genericInputMatches?.length ?? 0).toBe(1);
  });

  it("Strategist archetype protocol keeps BLUF + risk-per-path + framework selection after strip", () => {
    const strategistAgent = {
      ...contentTeam.agents[0],
      archetype: "strategist" as const,
      name: "Sage",
      role: "Strategist",
      systemPrompt: "You are Sage, a strategist.",
    };
    const envelope = assembleAgentHandoff(strategistAgent, "Plan Q3", history, []);
    expect(envelope.systemPrompt).toContain("Lead With the Recommendation");
    expect(envelope.systemPrompt).toContain("Framework Selection");
    expect(envelope.systemPrompt).toContain("Always Name One Risk");
    expect(envelope.systemPrompt).toContain("Actionable Steps");
    expect(envelope.systemPrompt).toContain("Prioritization Rationale");
    // Strategist-specific Class A trigger categories
    expect(envelope.systemPrompt).toMatch(/Market|regulatory|policy/);
    const strategistDomains = ["business", "policy", "health", "civic", "sport", "lifestyle"];
    const matches = strategistDomains.filter((d) => envelope.systemPrompt.toLowerCase().includes(d));
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });

  it("Engineer archetype protocol keeps artifact-shape + version categories + security after strip", () => {
    const engineerAgent = {
      ...contentTeam.agents[0],
      archetype: "engineer" as const,
      name: "Pat",
      role: "Engineer",
      systemPrompt: "You are Pat, an engineer.",
    };
    const envelope = assembleAgentHandoff(engineerAgent, "Build a script", history, []);
    expect(envelope.systemPrompt).toContain("Security");
    expect(envelope.systemPrompt).toContain("Error Handling");
    expect(envelope.systemPrompt).toContain("Produce the Right Deliverable");
    expect(envelope.systemPrompt).toContain("Explain Trade-offs");
    // At least 4 of 5 artifact types named in the archetype.
    const artifacts = ["code", "configuration", "no-code", "infrastructure", "architecture"];
    const matches = artifacts.filter((a) => envelope.systemPrompt.toLowerCase().includes(a));
    expect(matches.length).toBeGreaterThanOrEqual(4);
    // At least 3 of 5 version-state category keywords.
    const categories = ["code/library", "platform", "integration", "hardware", "ops"];
    const catMatches = categories.filter((c) => envelope.systemPrompt.toLowerCase().includes(c));
    expect(catMatches.length).toBeGreaterThanOrEqual(3);
  });

  it("Reviewer archetype protocol keeps fix-don't-annotate rule after strip", () => {
    const reviewerAgent = contentTeam.agents[2]; // Casey is the Reviewer
    const envelope = assembleAgentHandoff(reviewerAgent, "Review my draft", history, []);
    expect(envelope.systemPrompt).toContain("What Review Means Here");
    expect(envelope.systemPrompt).toContain("FINAL deliverable");
    expect(envelope.systemPrompt).toContain("Internal Quality Standards");
    expect(envelope.systemPrompt).toContain("Voice preservation");
    expect(envelope.systemPrompt).toContain("Completeness");
    expect(envelope.systemPrompt).toContain("Audience fit");
    expect(envelope.systemPrompt).toContain("What to Surface");
    // Reviewer-specific cross-domain examples.
    const reviewerDomains = ["health", "product", "company", "sport", "civic", "finance"];
    const matches = reviewerDomains.filter((d) => envelope.systemPrompt.toLowerCase().includes(d));
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });

  it("Chunk 0.5 split: VERIFICATION + GUARDRAIL land in staticPrefix; memory + PCP land in variableSuffix", () => {
    const sections = [makeSection("identity", "Senior product manager")];
    const memoryBlock = "\n\n## What You Remember\n[Lessons — always follow these]\n- user prefers concise output (today)";
    const envelope = assembleAgentHandoff(riley, "Research AI", history, [], sections, memoryBlock);

    // Static (cached) prefix must include the verification protocol +
    // guardrail and MUST NOT include memory or PCP (those vary per user).
    expect(envelope.systemBlocks.staticPrefix).toContain("## Verification Protocol (Specialist)");
    expect(envelope.systemBlocks.staticPrefix).toContain("IMPORTANT — Specialist Rules");
    expect(envelope.systemBlocks.staticPrefix).not.toContain("## What You Remember");
    expect(envelope.systemBlocks.staticPrefix).not.toContain("## About This User");

    // Variable (uncached) suffix must include memory + PCP and MUST NOT
    // include verification or guardrail (those are byte-stable, belong in
    // the cached prefix).
    expect(envelope.systemBlocks.variableSuffix).toContain("## What You Remember");
    expect(envelope.systemBlocks.variableSuffix).toContain("## About This User");
    expect(envelope.systemBlocks.variableSuffix).not.toContain("## Verification Protocol (Specialist)");
    expect(envelope.systemBlocks.variableSuffix).not.toContain("IMPORTANT — Specialist Rules");

    // Within the prefix: verification → guardrail (guardrail is last so its
    // Rule-priority preamble can reference everything above it).
    const prefix = envelope.systemBlocks.staticPrefix;
    expect(prefix.indexOf("## Verification Protocol (Specialist)")).toBeLessThan(
      prefix.indexOf("IMPORTANT — Specialist Rules"),
    );

    // Within the suffix: memory → PCP (matches the pre-0.5 ordering).
    const suffix = envelope.systemBlocks.variableSuffix;
    expect(suffix.indexOf("## What You Remember")).toBeLessThan(suffix.indexOf("## About This User"));
  });

  // ─── Prior-work injection ──────────────────────────────────────────────
  // The point of these tests: when a user comes back and asks Casey to revise
  // her earlier blog post ("this is too AI-sounding"), the specialist must
  // actually receive her prior output in the handoff. Before this change she
  // ran blind and had to ask the user to paste it back.

  const casey = contentTeam.agents[2];

  const caseyPriorWork: PriorAgentWork = {
    agentName: "Casey",
    role: "Reviewer",
    content: "Original blog post about dogs with some AI-sounding phrases.",
    runStartedAt: new Date(Date.now() - 10 * 60 * 1000), // 10 minutes ago
  };

  it("injects prior-work section into the brief message when priorOutputs is empty", () => {
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Rewrite the blog post to sound less AI-generated",
      focus: "Make it sound natural",
      avoidance: "Do not change the facts",
    };
    const envelope = assembleAgentHandoff(casey, "Make it less AI-sounding", history, [], undefined, undefined, brief, caseyPriorWork);
    expect(envelope.messages).toHaveLength(1);
    const content = envelope.messages[0].content;
    expect(content).toContain("## Your Task");
    expect(content).toContain("Rewrite the blog post");
    expect(content).toContain("## Your Most Recent Work in This Conversation");
    expect(content).toContain("Original blog post about dogs with some AI-sounding phrases.");
    expect(content).toMatch(/From a run started .* ago\]/);
  });

  it("injects prior-work section into the legacy history+message path when no brief is provided", () => {
    const envelope = assembleAgentHandoff(casey, "Fix the blog post", history, [], undefined, undefined, undefined, caseyPriorWork);
    // Legacy path: history is present + final user message with prior-work appended
    expect(envelope.messages.length).toBeGreaterThan(1);
    const lastMessage = envelope.messages[envelope.messages.length - 1];
    expect(lastMessage.role).toBe("user");
    expect(lastMessage.content).toContain("Fix the blog post");
    expect(lastMessage.content).toContain("## Your Most Recent Work in This Conversation");
    expect(lastMessage.content).toContain("Original blog post about dogs");
  });

  it("does NOT inject prior-work section when priorOutputs is non-empty", () => {
    // Pipeline continuation — priorOutputs already carries the upstream agents'
    // content. Injecting prior-run content on top would be redundant noise.
    const priorOutputs: AgentOutput[] = [
      { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Research findings from earlier in this run" },
    ];
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Review the researcher's output",
      focus: "Accuracy",
      avoidance: "",
    };
    const envelope = assembleAgentHandoff(casey, "Fix the blog post", history, priorOutputs, undefined, undefined, brief, caseyPriorWork);
    expect(envelope.messages[0].content).not.toContain("## Your Most Recent Work in This Conversation");
    expect(envelope.messages[0].content).not.toContain("Original blog post about dogs");
    // But the pipeline priorOutputs IS included
    expect(envelope.messages[0].content).toContain("Research findings from earlier in this run");
  });

  it("omits the prior-work section entirely when priorWork is undefined", () => {
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Write something",
      focus: "Clarity",
      avoidance: "",
    };
    const envelope = assembleAgentHandoff(casey, "Write something", history, [], undefined, undefined, brief);
    expect(envelope.messages[0].content).not.toContain("## Your Most Recent Work in This Conversation");
    expect(envelope.messages[0].content).not.toContain("truncated");
  });

  it("truncates long prior-work content with a visible marker", () => {
    const bigContent = "X".repeat(8000);
    const longPriorWork: PriorAgentWork = { ...caseyPriorWork, content: bigContent };
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Revise",
      focus: "Length",
      avoidance: "",
    };
    const envelope = assembleAgentHandoff(casey, "Revise", history, [], undefined, undefined, brief, longPriorWork);
    const content = envelope.messages[0].content;
    expect(content).toContain("[…truncated — full version visible in the workspace panel]");
    // Under the 4000-char cap for the prior-work body itself.
    const priorWorkBodyMatch = content.match(/## Your Most Recent Work in This Conversation[\s\S]*/);
    expect(priorWorkBodyMatch).toBeTruthy();
    if (priorWorkBodyMatch) expect(priorWorkBodyMatch[0].length).toBeLessThan(5000);
  });

  it("shared VERIFICATION_PROTOCOL markers appear exactly once per archetype (no archetype duplicates)", () => {
    const archetypes = ["researcher", "writer", "analyst", "strategist", "engineer", "reviewer"] as const;
    const markers = [
      "## Verification Protocol (Specialist)",
      "### 1. Classify Before Verifying",
      "### 2. User-Provided Inputs Are Primary",
      "### 3. Error Recovery",
      "### 4. Output Structure",
      "### 5. Confidence Calibration",
      "Default to Class A on ambiguity",
      "User provided the input",
    ];

    for (const arch of archetypes) {
      const agent = {
        ...contentTeam.agents[0],
        archetype: arch,
        name: `Test-${arch}`,
        role: arch.charAt(0).toUpperCase() + arch.slice(1),
        systemPrompt: `You are Test-${arch}.`,
      };
      const envelope = assembleAgentHandoff(agent, "a task", history, []);
      for (const marker of markers) {
        const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const matches = envelope.systemPrompt.match(new RegExp(escaped, "g"));
        expect(matches?.length ?? 0).toBe(1);
      }
    }
  });

  // ----------------------------------------------------------------------
  // Slim voice block (Chunk 0 — voice-block-for-specialists tactical patch).
  //
  // Writer / Reviewer / Strategist archetypes get the slim block injected
  // between SPECIALIST_VERIFICATION_PROTOCOL and SPECIALIST_GUARDRAIL.
  // Researcher / Analyst / Engineer don't — their deliverables aren't prose
  // and their archetype protocols already govern output shape.
  // ----------------------------------------------------------------------

  it("Writer dispatches receive the slim voice block (How to sound human header + bullets)", () => {
    const writer = {
      ...contentTeam.agents[0],
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const envelope = assembleAgentHandoff(writer, "Write a blog post", history, []);
    expect(envelope.systemPrompt).toContain("## Voice & Tone");
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
    expect(envelope.systemPrompt).toContain("em-dash tic");
  });

  it("Reviewer dispatches receive the slim voice block", () => {
    const reviewer = {
      ...contentTeam.agents[0],
      archetype: "reviewer" as const,
      name: "Test-Reviewer",
      role: "Reviewer",
      systemPrompt: "You are Test-Reviewer.",
    };
    const envelope = assembleAgentHandoff(reviewer, "Review my draft", history, []);
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
  });

  it("Strategist dispatches receive the slim voice block", () => {
    const strategist = {
      ...contentTeam.agents[0],
      archetype: "strategist" as const,
      name: "Test-Strategist",
      role: "Strategist",
      systemPrompt: "You are Test-Strategist.",
    };
    const envelope = assembleAgentHandoff(strategist, "Plan Q4", history, []);
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
  });

  it("Researcher dispatches do NOT receive the slim voice block (deliverable is reference doc, not prose)", () => {
    const researcher = {
      ...contentTeam.agents[0],
      archetype: "researcher" as const,
      name: "Test-Researcher",
      role: "Researcher",
      systemPrompt: "You are Test-Researcher.",
    };
    const envelope = assembleAgentHandoff(researcher, "Research X", history, []);
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
    expect(envelope.systemPrompt).not.toContain("em-dash tic");
  });

  it("Analyst dispatches do NOT receive the slim voice block (deliverable is data, not prose)", () => {
    const analyst = {
      ...contentTeam.agents[0],
      archetype: "analyst" as const,
      name: "Test-Analyst",
      role: "Analyst",
      systemPrompt: "You are Test-Analyst.",
    };
    const envelope = assembleAgentHandoff(analyst, "Analyze Q3", history, []);
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("Engineer dispatches do NOT receive the slim voice block (deliverable is code, not prose)", () => {
    const engineer = {
      ...contentTeam.agents[0],
      archetype: "engineer" as const,
      name: "Test-Engineer",
      role: "Engineer",
      systemPrompt: "You are Test-Engineer.",
    };
    const envelope = assembleAgentHandoff(engineer, "Build a script", history, []);
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("team-lead dispatches do NOT receive the slim voice block via this path (team lead has its own voice path)", () => {
    const teamLead = {
      ...contentTeam.agents[0],
      isTeamLead: true,
      archetype: "team_lead" as const,
      name: "Test-TeamLead",
    };
    const envelope = assembleAgentHandoff(teamLead, "Hi", history, []);
    // Team-lead path goes through `assembleDirectHandoff` / `assembleSynthesisHandoff` etc
    // which inject buildVoiceBlock when displayName is provided. The specialist-handoff
    // path here MUST stay clean — buildSpecialistVoiceBlock is gated on prose-archetypes,
    // and team_lead is excluded.
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("agents with no archetype set do NOT receive the slim voice block (defensive default)", () => {
    const agentNoArchetype = {
      ...contentTeam.agents[0],
      archetype: undefined,
      name: "Test-NoArchetype",
      systemPrompt: "You are Test-NoArchetype.",
    };
    const envelope = assembleAgentHandoff(agentNoArchetype, "do something", history, []);
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("slim voice block sits AFTER the verification protocol and BEFORE the specialist guardrail", () => {
    const writer = {
      ...contentTeam.agents[0],
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const envelope = assembleAgentHandoff(writer, "Write", history, []);
    const verificationIdx = envelope.systemPrompt.indexOf("## Verification Protocol (Specialist)");
    const voiceIdx = envelope.systemPrompt.indexOf("How to sound human, not AI-ish:");
    const guardrailIdx = envelope.systemPrompt.indexOf("IMPORTANT — Specialist Rules");
    expect(verificationIdx).toBeGreaterThan(-1);
    expect(voiceIdx).toBeGreaterThan(verificationIdx);
    expect(guardrailIdx).toBeGreaterThan(voiceIdx);
  });

  it("slim voice block includes the PCP communication_style line when present", () => {
    const writer = {
      ...contentTeam.agents[0],
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const sections = [makeSection("communication_style", "Casual, contraction-friendly, no jargon")];
    const envelope = assembleAgentHandoff(writer, "Write", history, [], sections);
    expect(envelope.systemPrompt).toContain("Casual, contraction-friendly, no jargon");
    expect(envelope.systemPrompt).toContain("Match this user's preferred communication style");
  });

  it("slim voice block omits the communication_style line when PCP doesn't have one", () => {
    const writer = {
      ...contentTeam.agents[0],
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const envelope = assembleAgentHandoff(writer, "Write", history, []);
    // Default-tone fallback that the FULL voice block adds for conversational
    // surfaces does NOT appear in the slim block — specialist deliverables
    // don't need a generic tone calibration.
    expect(envelope.systemPrompt).not.toContain("Default tone:");
    expect(envelope.systemPrompt).not.toContain("warm, direct, concise");
  });

  // ----------------------------------------------------------------------
  // Soft 4500-token prompt-budget guard (Chunk 0).
  // ----------------------------------------------------------------------

  it("budget guard does NOT fire on a normal-sized writer dispatch (no warn, no trim)", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const writer = {
        ...contentTeam.agents[0],
        archetype: "writer" as const,
        name: "Test-Writer",
        role: "Writer",
        systemPrompt: "You are Test-Writer.",
      };
      assembleAgentHandoff(writer, "Write a short post", history, []);
      const budgetWarns = warnSpy.mock.calls.filter((c) =>
        typeof c[0] === "string" && c[0].startsWith("[prompt-assembler.budget-"),
      );
      expect(budgetWarns).toEqual([]);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("budget guard trims the low-confidence memory subsection when over budget and logs a structured warn", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const writer = {
        ...contentTeam.agents[0],
        archetype: "writer" as const,
        name: "Test-Writer",
        role: "Writer",
        systemPrompt: "You are Test-Writer.",
      };
      // Synthesize a memory block that pushes the prompt over 4500 tokens.
      // The block must contain the literal LOW_CONFIDENCE header so the guard
      // recognizes a trim target. Body is irrelevant — only the bytes count.
      const lowConfHeader = "[Relevant context you're less sure about — confirm with the user if useful]";
      const lowConfBody = "- low-confidence memory line that adds bulk\n".repeat(400);
      const highConf = "[Lessons — always follow these]\n- A high-confidence lesson\n";
      const memoryBlock = `\n\n## What You Remember\n${highConf}\n\n${lowConfHeader}\n${lowConfBody}`;

      const envelope = assembleAgentHandoff(writer, "task", history, [], undefined, memoryBlock);

      // High-confidence lesson MUST survive the trim.
      expect(envelope.systemPrompt).toContain("A high-confidence lesson");
      // Low-confidence subsection MUST NOT appear in the final prompt.
      expect(envelope.systemPrompt).not.toContain(lowConfHeader);
      expect(envelope.systemPrompt).not.toContain("low-confidence memory line that adds bulk");

      // Structured warn fired with the trim signal.
      const trimWarns = warnSpy.mock.calls.filter(
        (c) => typeof c[0] === "string" && c[0] === "[prompt-assembler.budget-trim]",
      );
      expect(trimWarns.length).toBeGreaterThanOrEqual(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("budget guard logs an overflow warn when over budget with no low-confidence subsection to trim", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const writer = {
        ...contentTeam.agents[0],
        archetype: "writer" as const,
        name: "Test-Writer",
        role: "Writer",
        // Inflate the systemPrompt itself so we go over budget without any
        // memory block — guarantees the strip path can't apply, exercising
        // the overflow-only branch.
        systemPrompt: `You are Test-Writer.\n${"PADDING ".repeat(2500)}`,
      };
      assembleAgentHandoff(writer, "task", history, []);
      const overflowWarns = warnSpy.mock.calls.filter(
        (c) => typeof c[0] === "string" && c[0] === "[prompt-assembler.budget-overflow]",
      );
      expect(overflowWarns.length).toBeGreaterThanOrEqual(1);
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("truncateForPriorWork", () => {
  it("returns content unchanged when under the cap", () => {
    const input = "short output";
    expect(truncateForPriorWork(input)).toBe(input);
  });

  it("returns content unchanged when exactly at the cap", () => {
    const input = "x".repeat(4000);
    expect(truncateForPriorWork(input)).toBe(input);
    expect(truncateForPriorWork(input).length).toBe(4000);
  });

  it("truncates over-cap content with a marker", () => {
    const input = "x".repeat(10000);
    const result = truncateForPriorWork(input);
    expect(result).toContain("[…truncated — full version visible in the workspace panel]");
    expect(result.length).toBeLessThan(4200); // body + marker stays under cap + small headroom
    expect(result.startsWith("x")).toBe(true);
  });

  it("honors a custom maxChars argument", () => {
    const input = "x".repeat(1000);
    const result = truncateForPriorWork(input, 500);
    expect(result).toContain("[…truncated");
    expect(result.length).toBeLessThan(700);
  });

  it("does not mangle unicode on the boundary", () => {
    // Ensure the truncation doesn't crash on multi-byte characters — simple
    // sanity test since we're using .slice() on a JS string (UTF-16 code units).
    const input = "🚀".repeat(3000); // each emoji = 2 code units
    const result = truncateForPriorWork(input, 2000);
    expect(result).toContain("[…truncated");
  });
});

// ─── Workspace context helpers ─────────────────────────────────────────────

function makeWorkspaceCtx(overrides?: Partial<WorkspaceRunContext>): WorkspaceRunContext {
  return {
    runId: "run-fixture",
    userMessage: "Write a blog post about AI workflows",
    startedAt: new Date(Date.now() - 30 * 60 * 1000), // 30m ago
    outputs: [
      {
        agentId: "writer",
        agentName: "Morgan",
        role: "Writer",
        archetype: "writer",
        content: "Blog post body about AI workflows. Hook: ...",
      },
    ],
    ...overrides,
  };
}

describe("buildWorkspaceContextBlock", () => {
  it("returns null when ctx is null", () => {
    expect(buildWorkspaceContextBlock(null)).toBeNull();
  });

  it("returns null when ctx has zero outputs", () => {
    const ctx = makeWorkspaceCtx({ outputs: [] });
    expect(buildWorkspaceContextBlock(ctx)).toBeNull();
  });

  it("includes a header, the user's original message, agent name, and content", () => {
    const block = buildWorkspaceContextBlock(makeWorkspaceCtx());
    expect(block).toBeTruthy();
    expect(block!).toContain("## Content in the User's Workspace Panel");
    expect(block!).toContain("Write a blog post about AI workflows");
    expect(block!).toContain("Morgan");
    expect(block!).toContain("Writer Output");
    expect(block!).toContain("Blog post body about AI workflows");
    expect(block!).toContain("The user is viewing this run right now");
  });

  it("includes all specialist outputs when there are multiple", () => {
    const ctx = makeWorkspaceCtx({
      outputs: [
        { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Research findings on llamas." },
        { agentId: "writer", agentName: "Morgan", role: "Writer", content: "Blog draft about llamas." },
        { agentId: "reviewer", agentName: "Casey", role: "Reviewer", content: "Review notes on the draft." },
      ],
    });
    const block = buildWorkspaceContextBlock(ctx);
    expect(block).toContain("Riley");
    expect(block).toContain("Research findings on llamas");
    expect(block).toContain("Morgan");
    expect(block).toContain("Blog draft about llamas");
    expect(block).toContain("Casey");
    expect(block).toContain("Review notes on the draft");
  });

  it("truncates per-output content over the cap with the shared marker", () => {
    // 10000 chars is over the post-2026-04-21 8000 per-output default cap.
    const longBody = "x".repeat(10000);
    const ctx = makeWorkspaceCtx({
      outputs: [{ agentId: "writer", agentName: "Morgan", role: "Writer", content: longBody }],
    });
    const block = buildWorkspaceContextBlock(ctx);
    expect(block).toContain("[…truncated — full version visible in the workspace panel]");
  });

  it("fits typical content-team continuations under the default caps without truncation", () => {
    // 5000 chars × 3 agents = 15000 raw — well under the post-2026-04-21
    // 24000 total cap. Intent: typical single-hop continuations stop hitting
    // the cap and losing tail content.
    const ctx = makeWorkspaceCtx({
      outputs: [
        { agentId: "a", agentName: "A", role: "Researcher", content: "a".repeat(5000) },
        { agentId: "b", agentName: "B", role: "Writer", content: "b".repeat(5000) },
        { agentId: "c", agentName: "C", role: "Reviewer", content: "c".repeat(5000) },
      ],
    });
    const block = buildWorkspaceContextBlock(ctx);
    expect(block).toBeTruthy();
    expect(block!).toContain("A's Researcher Output");
    expect(block!).toContain("B's Writer Output");
    expect(block!).toContain("C's Reviewer Output");
    expect(block!).not.toContain("[…truncated");
  });

  it("enforces the overall cap by giving each output a fair share when total exceeds cap", () => {
    // 10000 chars × 3 agents = 30000 raw, over the 24000 default total cap.
    // Fair-share: each gets ~24000/3 = 8000 chars (then truncateForPriorWork
    // trims each to cap - 200 = 7800 chars + marker).
    const ctx = makeWorkspaceCtx({
      outputs: [
        { agentId: "a", agentName: "A", role: "Researcher", content: "a".repeat(10000) },
        { agentId: "b", agentName: "B", role: "Writer", content: "b".repeat(10000) },
        { agentId: "c", agentName: "C", role: "Reviewer", content: "c".repeat(10000) },
      ],
    });
    const block = buildWorkspaceContextBlock(ctx);
    expect(block).toBeTruthy();
    // All three agents should have content (none dropped entirely).
    expect(block!).toContain("A's Researcher Output");
    expect(block!).toContain("B's Writer Output");
    expect(block!).toContain("C's Reviewer Output");
    // Each output should have been truncated (the marker appears for at least one).
    expect(block!).toContain("[…truncated");
    // The combined block should be bounded — well below the raw 30000 chars.
    expect(block!.length).toBeLessThan(28000);
  });

  it("respects custom perOutputMaxChars + totalMaxChars", () => {
    const ctx = makeWorkspaceCtx({
      outputs: [
        { agentId: "a", agentName: "A", role: "Writer", content: "a".repeat(3000) },
      ],
    });
    const block = buildWorkspaceContextBlock(ctx, 1000, 2000);
    expect(block).toContain("[…truncated");
  });
});

describe("buildWorkspaceContextSummary", () => {
  it("returns null when ctx is null or empty", () => {
    expect(buildWorkspaceContextSummary(null)).toBeNull();
    expect(buildWorkspaceContextSummary(makeWorkspaceCtx({ outputs: [] }))).toBeNull();
  });

  it("includes agent names, roles, and short previews — but not full content", () => {
    const summary = buildWorkspaceContextSummary(makeWorkspaceCtx({
      outputs: [
        { agentId: "writer", agentName: "Morgan", role: "Writer", content: "z".repeat(400) },
      ],
    }));
    expect(summary).toBeTruthy();
    expect(summary!).toContain("Workspace Context");
    expect(summary!).toContain("Morgan");
    expect(summary!).toContain("Writer");
    // The 400-char body should be truncated to 200 chars + ellipsis
    expect(summary!).toContain("…");
    // Critically, summary tells Haiku NOT to copy content into the brief
    expect(summary!).toContain("do NOT copy");
  });

  it("includes the user's original message in the summary header", () => {
    const summary = buildWorkspaceContextSummary(makeWorkspaceCtx());
    expect(summary).toContain("Write a blog post about AI workflows");
  });
});

describe("assembleAgentHandoff with workspaceBlock", () => {
  const casey = contentTeam.agents[2];
  const blockText =
    "\n\n## Content in the User's Workspace Panel\nMorgan's blog body here.\n---\nReference it.";

  it("injects the workspace block onto the brief when priorOutputs is empty", () => {
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Revise the blog",
      focus: "Make it less AI-like",
      avoidance: "Do not start over",
    };
    const envelope = assembleAgentHandoff(
      casey,
      "Make it less AI-sounding",
      history,
      [],
      undefined,
      undefined,
      brief,
      undefined,
      blockText,
    );
    const content = envelope.messages[0].content;
    expect(content).toContain("Revise the blog");
    expect(content).toContain("Content in the User's Workspace Panel");
    expect(content).toContain("Morgan's blog body here");
  });

  it("workspaceBlock takes precedence over priorWork when both are present", () => {
    const priorWork: PriorAgentWork = {
      agentName: "Casey",
      role: "Reviewer",
      content: "Casey's stale review notes from a different run.",
      runStartedAt: new Date(Date.now() - 60 * 60 * 1000),
    };
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Revise the blog",
      focus: "Less AI-like",
      avoidance: "",
    };
    const envelope = assembleAgentHandoff(
      casey,
      "Make it less AI-sounding",
      history,
      [],
      undefined,
      undefined,
      brief,
      priorWork,
      blockText,
    );
    const content = envelope.messages[0].content;
    // Workspace block wins
    expect(content).toContain("Morgan's blog body here");
    // Per-agent prior work is suppressed
    expect(content).not.toContain("Casey's stale review notes");
    expect(content).not.toContain("Your Most Recent Work in This Conversation");
  });

  it("workspaceBlock is ignored when priorOutputs is non-empty (pipeline continuation)", () => {
    const priorOutputs: AgentOutput[] = [
      { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Fresh research" },
    ];
    const brief: TaskBrief = {
      agentId: casey.id,
      agentName: casey.name,
      task: "Review the draft",
      focus: "Grammar",
      avoidance: "",
    };
    const envelope = assembleAgentHandoff(
      casey,
      "Review",
      history,
      priorOutputs,
      undefined,
      undefined,
      brief,
      undefined,
      blockText,
    );
    const content = envelope.messages[0].content;
    expect(content).not.toContain("Content in the User's Workspace Panel");
    expect(content).toContain("Fresh research");
  });
});

describe("assembleDirectHandoff with workspaceBlock", () => {
  it("appends workspaceBlock onto the user message", () => {
    const block = "\n\n## Content in the User's Workspace Panel\nMorgan's blog body here.";
    const envelope = assembleDirectHandoff(
      directAnswerPrompt,
      "Tell me about the blog post",
      [],
      undefined,
      undefined,
      block,
    );
    expect(envelope.messages).toHaveLength(1);
    const userMsg = envelope.messages[0];
    expect(userMsg.role).toBe("user");
    expect(userMsg.content).toContain("Tell me about the blog post");
    expect(userMsg.content).toContain("Content in the User's Workspace Panel");
    expect(userMsg.content).toContain("Morgan's blog body here");
  });

  it("ignores undefined workspaceBlock (legacy behavior preserved)", () => {
    const envelope = assembleDirectHandoff(directAnswerPrompt, "Hi", []);
    expect(envelope.messages[0].content).toBe("Hi");
  });
});

describe("assembleDecomposition with workspaceSummary", () => {
  it("appends workspaceSummary into the system prompt", () => {
    const summary = "\n\n## Workspace Context (User Is Viewing This Run)\nMorgan wrote a blog. Pick the right specialist.";
    const envelope = assembleDecomposition(
      directAnswerPrompt,
      "Make it shorter",
      [],
      contentTeam.agents.filter((a) => !a.isTeamLead),
      "",
      false,
      summary,
    );
    expect(envelope.systemPrompt).toContain("Workspace Context");
    expect(envelope.systemPrompt).toContain("Morgan wrote a blog");
  });

  it("does not append anything when workspaceSummary is undefined", () => {
    const envelope = assembleDecomposition(
      directAnswerPrompt,
      "Make it shorter",
      [],
      contentTeam.agents.filter((a) => !a.isTeamLead),
      "",
      false,
    );
    expect(envelope.systemPrompt).not.toContain("Workspace Context (User Is Viewing This Run)");
  });
});

describe("parseDecompositionToolCall — title field", () => {
  it("extracts title when Haiku provides it", () => {
    const toolCall = {
      name: "decompose_task",
      input: {
        title: "Llama market research",
        kickoffMessage: "I'll research the llama market.",
        briefs: [
          { agentId: "researcher", agentName: "Riley", task: "Research llamas", focus: "Sources", avoidance: "No writing" },
        ],
      },
    };
    const result = parseDecompositionToolCall(toolCall, ["researcher"]);
    expect(result?.title).toBe("Llama market research");
  });

  it("returns undefined title when Haiku omits it", () => {
    const toolCall = {
      name: "decompose_task",
      input: {
        kickoffMessage: "Doing the work.",
        briefs: [
          { agentId: "researcher", agentName: "Riley", task: "Research", focus: "Sources", avoidance: "No writing" },
        ],
      },
    };
    const result = parseDecompositionToolCall(toolCall, ["researcher"]);
    expect(result?.title).toBeUndefined();
  });

  it("trims and length-caps the title", () => {
    const toolCall = {
      name: "decompose_task",
      input: {
        title: "  Padded title  ",
        kickoffMessage: "Doing it.",
        briefs: [
          { agentId: "researcher", agentName: "Riley", task: "Research", focus: "Sources", avoidance: "No writing" },
        ],
      },
    };
    const result = parseDecompositionToolCall(toolCall, ["researcher"]);
    expect(result?.title).toBe("Padded title");
  });

  it("drops oversize titles (>120 chars) instead of crashing", () => {
    const toolCall = {
      name: "decompose_task",
      input: {
        title: "x".repeat(200),
        kickoffMessage: "Doing it.",
        briefs: [
          { agentId: "researcher", agentName: "Riley", task: "Research", focus: "Sources", avoidance: "No writing" },
        ],
      },
    };
    const result = parseDecompositionToolCall(toolCall, ["researcher"]);
    expect(result?.title).toBeUndefined();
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

  it("does NOT contain Verification Protocol (injected by handoff functions, not compileSystemPrompt)", () => {
    const prompt = compileSystemPrompt(unstructuredAgent);
    expect(prompt).not.toContain("## Verification Protocol (Specialist)");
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

  // ── Chunk 0.6 — Temporal + Project Context ─────────────────────────────
  describe("Temporal Context (Chunk 0.6)", () => {
    const fixedTemporal = {
      currentDate: "Saturday, April 25, 2026",
      trainingCutoff: "January 2025",
      monthsElapsedSinceCutoff: 15,
    };

    it("injects Temporal Context header + date + cutoff + months elapsed when fields are passed", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, fixedTemporal);
      expect(prompt).toContain("## Temporal Context");
      expect(prompt).toContain("Today is Saturday, April 25, 2026");
      expect(prompt).toContain("training data has a cutoff of January 2025");
      expect(prompt).toContain("15 months before today");
    });

    it("anchors the staleness rule to verify-before-asserting wording", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, fixedTemporal);
      expect(prompt).toContain("verify before asserting");
      expect(prompt).toContain("changes frequently");
    });

    it("renders '1 month before today' (singular) when monthsElapsedSinceCutoff is 1", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        ...fixedTemporal,
        monthsElapsedSinceCutoff: 1,
      });
      expect(prompt).toContain("1 month before today");
      expect(prompt).not.toContain("1 months");
    });

    it("renders 'this month' when monthsElapsedSinceCutoff is 0", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        ...fixedTemporal,
        monthsElapsedSinceCutoff: 0,
      });
      expect(prompt).toContain("this month");
    });

    it("OMITS Temporal Context when temporal options is undefined", () => {
      const prompt = compileSystemPrompt(unstructuredAgent);
      expect(prompt).not.toContain("## Temporal Context");
      expect(prompt).not.toContain("Today is");
    });

    it("OMITS Temporal Context when currentDate is missing", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        currentDate: null,
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
      });
      expect(prompt).not.toContain("## Temporal Context");
    });

    it("OMITS Temporal Context when trainingCutoff is missing", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: null,
        monthsElapsedSinceCutoff: 15,
      });
      expect(prompt).not.toContain("## Temporal Context");
    });

    it("OMITS Temporal Context when monthsElapsedSinceCutoff is null", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: null,
      });
      expect(prompt).not.toContain("## Temporal Context");
    });

    it("places Temporal Context AFTER Platform Context (anchors world-state before identity)", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, fixedTemporal);
      const platformIdx = prompt.indexOf("## Platform Context");
      const temporalIdx = prompt.indexOf("## Temporal Context");
      expect(platformIdx).toBeGreaterThan(-1);
      expect(temporalIdx).toBeGreaterThan(platformIdx);
    });

    it("places Temporal Context BEFORE PCP block (world-state precedes user identity)", () => {
      const sections = [makeSection("identity", "PM at a startup")];
      const prompt = compileSystemPrompt(unstructuredAgent, sections, undefined, fixedTemporal);
      const temporalIdx = prompt.indexOf("## Temporal Context");
      const pcpIdx = prompt.indexOf("## About This User");
      expect(temporalIdx).toBeGreaterThan(-1);
      expect(pcpIdx).toBeGreaterThan(temporalIdx);
    });
  });

  describe("Project Context (Chunk 0.6)", () => {
    it("injects Project Context block with project name when projectName is passed", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        projectName: "Marketing Q3",
      });
      expect(prompt).toContain("## Project Context");
      expect(prompt).toContain('You\'re working in the user\'s "Marketing Q3" project');
    });

    it("appends projectBrief after the project name when present", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        projectName: "Marketing Q3",
        projectBrief: "Launch campaign for the new SaaS pricing tier.",
      });
      expect(prompt).toContain('"Marketing Q3" project. Launch campaign for the new SaaS pricing tier.');
    });

    it("OMITS the project block when projectName is undefined", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
      });
      expect(prompt).not.toContain("## Project Context");
    });

    it("OMITS the project block when projectName is empty string", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        projectName: "",
      });
      expect(prompt).not.toContain("## Project Context");
    });

    it("OMITS the projectBrief suffix when projectBrief is null/empty", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        projectName: "Marketing Q3",
        projectBrief: null,
      });
      expect(prompt).toContain('"Marketing Q3" project.');
      // Trim test: Project block ends at "project." with no trailing brief.
      expect(prompt).not.toMatch(/Marketing Q3" project\. \w/);
    });

    it("places Project Context immediately AFTER Temporal Context when both are present", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {
        currentDate: "Saturday, April 25, 2026",
        trainingCutoff: "January 2025",
        monthsElapsedSinceCutoff: 15,
        projectName: "Marketing Q3",
      });
      const temporalIdx = prompt.indexOf("## Temporal Context");
      const projectIdx = prompt.indexOf("## Project Context");
      expect(temporalIdx).toBeGreaterThan(-1);
      expect(projectIdx).toBeGreaterThan(temporalIdx);
    });
  });

  describe("Stability — same inputs produce byte-identical output (Chunk 0.5 cache prep)", () => {
    const fixedTemporal = {
      currentDate: "Saturday, April 25, 2026",
      trainingCutoff: "January 2025",
      monthsElapsedSinceCutoff: 15,
      projectName: "Marketing Q3",
      projectBrief: "Launch campaign brief.",
    };

    it("compileSystemPrompt is deterministic — repeated calls with same args match exactly", () => {
      const a = compileSystemPrompt(unstructuredAgent, undefined, undefined, fixedTemporal);
      const b = compileSystemPrompt(unstructuredAgent, undefined, undefined, fixedTemporal);
      expect(a).toBe(b);
    });

    it("compileSystemPrompt with PCP sections is deterministic", () => {
      const sections = [makeSection("identity", "PM"), makeSection("goals_and_priorities", "Ship")];
      const a = compileSystemPrompt(unstructuredAgent, sections, undefined, fixedTemporal);
      const b = compileSystemPrompt(unstructuredAgent, sections, undefined, fixedTemporal);
      expect(a).toBe(b);
    });
  });

  describe("Backward compatibility (Chunk 0.6 fields all optional)", () => {
    it("compileSystemPrompt with no temporal arg produces same output as before Chunk 0.6", () => {
      // Sentinel: an existing prompt should NOT contain any Chunk 0.6 markers.
      const prompt = compileSystemPrompt(unstructuredAgent);
      expect(prompt).not.toContain("## Temporal Context");
      expect(prompt).not.toContain("## Project Context");
      // Original sentinel: Platform Context still present.
      expect(prompt).toContain("## Platform Context");
    });

    it("compileSystemPrompt with empty temporal options produces no Chunk 0.6 blocks", () => {
      const prompt = compileSystemPrompt(unstructuredAgent, undefined, undefined, {});
      expect(prompt).not.toContain("## Temporal Context");
      expect(prompt).not.toContain("## Project Context");
    });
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

  it("Sprint M Piece 5: returns dual-tool surface (submit_review + propose_pcp_update) with toolChoice='auto'", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.tools).toHaveLength(2);
    expect(envelope.tools[0].name).toBe("submit_review");
    expect(envelope.tools[1].name).toBe("propose_pcp_update");
    expect(envelope.toolChoice).toEqual({ type: "auto" });
  });

  it("includes user request and specialist outputs in message", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.messages).toHaveLength(1);
    expect(envelope.messages[0].content).toContain("Help me with research");
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Research findings here.");
  });

  it("injects the memory block when provided so reviewer sees existing memories before proposing new ones", () => {
    const memoryBlock = "\n\n## What You Remember\n[Lessons — always follow these]\n- user prefers concise output (today)";
    const envelope = assembleReviewHandoff(
      "Indy",
      "Help me with research",
      sampleOutputs,
      undefined, // contextSections
      undefined, // history
      undefined, // briefs
      undefined, // toolUsage
      undefined, // displayName
      memoryBlock,
    );
    expect(envelope.systemPrompt).toContain("## What You Remember");
    expect(envelope.systemPrompt).toContain("user prefers concise output");
  });

  it("includes the 'only propose NEW memories' dedup rule in the system prompt", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("only propose memories that are NEW");
    expect(envelope.systemPrompt).toContain("SKIP");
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

  it("injects the workspace block as a section so the specialist sees prior-turn content before revising", () => {
    const workspaceBlock = `\n\n## Content in the User's Workspace Panel\nThe user is currently looking at a workflow run from 5 minutes ago. Their original request for that run was:\n> Research the current MacBook lineup\n\n### Maya's Researcher Output\nThe current MacBook lineup features M5 chips across Air, Pro 14, Pro 16, and Max configurations...`;
    const envelope = assembleRevisionHandoff(
      riley,
      "Revise to include MacBook specs",
      "Initial Windows-only research",
      "Please fold in the MacBook stats from the prior research",
      undefined,
      workspaceBlock,
    );
    // Workspace block content should be in the user message.
    expect(envelope.messages[0].content).toContain("Content in the User's Workspace Panel");
    expect(envelope.messages[0].content).toContain("M5 chips across Air, Pro 14");
    // Source-of-truth rule is the revise-path anti-hallucination guard.
    expect(envelope.messages[0].content).toContain("USE THAT PRIOR CONTENT as your source of truth");
  });

  it("falls back to priorWork when no workspaceBlock is provided", () => {
    const priorWork = {
      agentName: "Riley",
      role: "Researcher",
      content: "Previous standalone research output from Riley",
      runStartedAt: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago
    };
    const envelope = assembleRevisionHandoff(
      riley,
      "Revise",
      "Initial output",
      "Add more depth",
      undefined,
      undefined,
      priorWork,
    );
    expect(envelope.messages[0].content).toContain("Your Most Recent Work in This Conversation");
    expect(envelope.messages[0].content).toContain("Previous standalone research output from Riley");
  });

  it("omits prior-content section entirely when neither workspaceBlock nor priorWork is provided", () => {
    const envelope = assembleRevisionHandoff(riley, "Explain AI", "Initial output", "Add more examples");
    // The source-of-truth RULE mentions the workspace heading as conditional
    // guidance — "if a ## Content... section is present above". What we
    // actually want to assert is the HEADER itself (as a leading section)
    // isn't injected, and the "currently looking at" body isn't present.
    expect(envelope.messages[0].content).not.toContain("The user is currently looking at a workflow run");
    expect(envelope.messages[0].content).not.toContain("Your Most Recent Work in This Conversation");
  });

  it("includes SPECIALIST_VERIFICATION_PROTOCOL in the revision system prompt", () => {
    const envelope = assembleRevisionHandoff(riley, "Explain AI", "Initial output", "Add more examples");
    expect(envelope.systemPrompt).toContain("## Verification Protocol (Specialist)");
    expect(envelope.systemPrompt).toContain("Specialist Rules");
    // Order: Verification Protocol before Specialist Rules.
    const verificationIdx = envelope.systemPrompt.indexOf("## Verification Protocol (Specialist)");
    const guardrailIdx = envelope.systemPrompt.indexOf("IMPORTANT — Specialist Rules");
    expect(guardrailIdx).toBeGreaterThan(verificationIdx);
  });

  it("team lead revision omits the Verification Protocol", () => {
    const teamLead = { ...riley, isTeamLead: true };
    const envelope = assembleRevisionHandoff(teamLead, "Explain AI", "Initial output", "Add more examples");
    expect(envelope.systemPrompt).not.toContain("## Verification Protocol (Specialist)");
  });

  // ----------------------------------------------------------------------
  // Slim voice block on revisions — must mirror the dispatch-side gating.
  // Revisions to prose-archetype specialists need the same anti-AI-ish
  // discipline as fresh dispatches (especially the second-pass tone fixes
  // Kyle does most often: "make this less AI-sounding").
  // ----------------------------------------------------------------------

  it("Writer revisions receive the slim voice block", () => {
    const writer = {
      ...riley,
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const envelope = assembleRevisionHandoff(writer, "Write", "Initial draft", "Less formal please");
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
  });

  it("Reviewer revisions receive the slim voice block", () => {
    const reviewer = {
      ...riley,
      archetype: "reviewer" as const,
      name: "Test-Reviewer",
      role: "Reviewer",
      systemPrompt: "You are Test-Reviewer.",
    };
    const envelope = assembleRevisionHandoff(reviewer, "Review", "Initial review", "Make it sharper");
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
  });

  it("Strategist revisions receive the slim voice block", () => {
    const strategist = {
      ...riley,
      archetype: "strategist" as const,
      name: "Test-Strategist",
      role: "Strategist",
      systemPrompt: "You are Test-Strategist.",
    };
    const envelope = assembleRevisionHandoff(strategist, "Plan", "Initial plan", "Tighten the recs");
    expect(envelope.systemPrompt).toContain("How to sound human, not AI-ish:");
  });

  it("Researcher revisions do NOT receive the slim voice block", () => {
    const envelope = assembleRevisionHandoff(riley, "Research", "Initial research", "Add more sources");
    // Riley is the Researcher in contentTeam.agents[0].
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("Analyst revisions do NOT receive the slim voice block", () => {
    const analyst = {
      ...riley,
      archetype: "analyst" as const,
      name: "Test-Analyst",
      role: "Analyst",
      systemPrompt: "You are Test-Analyst.",
    };
    const envelope = assembleRevisionHandoff(analyst, "Analyze", "Initial analysis", "Add cohort split");
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("Engineer revisions do NOT receive the slim voice block", () => {
    const engineer = {
      ...riley,
      archetype: "engineer" as const,
      name: "Test-Engineer",
      role: "Engineer",
      systemPrompt: "You are Test-Engineer.",
    };
    const envelope = assembleRevisionHandoff(engineer, "Build", "Initial code", "Refactor");
    expect(envelope.systemPrompt).not.toContain("How to sound human, not AI-ish:");
  });

  it("slim voice block on revisions sits AFTER verification protocol and BEFORE specialist guardrail", () => {
    const writer = {
      ...riley,
      archetype: "writer" as const,
      name: "Test-Writer",
      role: "Writer",
      systemPrompt: "You are Test-Writer.",
    };
    const envelope = assembleRevisionHandoff(writer, "Write", "Initial", "Less formal");
    const verificationIdx = envelope.systemPrompt.indexOf("## Verification Protocol (Specialist)");
    const voiceIdx = envelope.systemPrompt.indexOf("How to sound human, not AI-ish:");
    const guardrailIdx = envelope.systemPrompt.indexOf("IMPORTANT — Specialist Rules");
    expect(verificationIdx).toBeGreaterThan(-1);
    expect(voiceIdx).toBeGreaterThan(verificationIdx);
    expect(guardrailIdx).toBeGreaterThan(voiceIdx);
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

  // Sprint exec-mode-ux follow-up: the synthesis surface was mode-blind too —
  // even with the kickoff fix, the closing summary was happily saying "the
  // parallel work you requested" because it mirrored the user's wording.
  // Synthesis describes OUTPUTS, not the orchestration shape (the user can
  // see what landed in the workspace), so the cleanest fix is a mode-
  // independent rule: never describe execution mechanics here.
  it("instructs synthesis to never describe execution mechanics (parallel/sequential/etc.)", () => {
    const envelope = assembleSynthesisHandoff(directAnswerPrompt, "Help me", history, sampleOutputs);
    expect(envelope.systemPrompt).toContain("Never describe execution mechanics");
    expect(envelope.systemPrompt).toContain('"in parallel"');
    expect(envelope.systemPrompt).toContain('"simultaneously"');
    // The override-mirroring clause is the load-bearing half — without it
    // Haiku will keep parroting "parallel" back when the user said it.
    expect(envelope.systemPrompt).toMatch(/even if the user's original request used the word "parallel"/i);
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
    category: null,
    keywords: null,
    contextDescription: null,
    tier: "raw",
    parentMemoryIds: null,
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

  // ─── Sprint M Piece 3: per-agent attribution ─────────────────────────

  it("Piece 3: defaults agentId to 'team_lead' when no validAgentIds passed (back-compat)", () => {
    const result = parseReviewToolCall(makeToolCall({
      verdict: "approve",
      memories: [{ type: "lesson", content: "x", confidence: "high", source: "user_explicit" }],
    }));
    expect(result.memories?.[0].agentId).toBe("team_lead");
  });

  it("Piece 3: passes through specialist agentId when in the validAgentIds set", () => {
    const result = parseReviewToolCall(
      makeToolCall({
        verdict: "approve",
        memories: [{ type: "lesson", content: "x", confidence: "high", source: "user_explicit", agentId: "casey-uuid" }],
      }),
      new Set<string>(["casey-uuid", "morgan-uuid", "team_lead"]),
    );
    expect(result.memories).toHaveLength(1);
    expect(result.memories?.[0].agentId).toBe("casey-uuid");
  });

  it("Piece 3: passes through 'team_lead' sentinel when validAgentIds includes it", () => {
    const result = parseReviewToolCall(
      makeToolCall({
        verdict: "approve",
        memories: [{ type: "lesson", content: "x", confidence: "high", source: "user_explicit", agentId: "team_lead" }],
      }),
      new Set<string>(["casey-uuid", "team_lead"]),
    );
    expect(result.memories?.[0].agentId).toBe("team_lead");
  });

  it("Piece 3: drops memories with hallucinated agentId not in validAgentIds set", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = parseReviewToolCall(
        makeToolCall({
          verdict: "approve",
          memories: [
            { type: "lesson", content: "valid", confidence: "high", source: "user_explicit", agentId: "casey-uuid" },
            { type: "lesson", content: "hallucinated", confidence: "high", source: "user_explicit", agentId: "ghost-uuid" },
          ],
        }),
        new Set<string>(["casey-uuid", "team_lead"]),
      );
      expect(result.memories).toHaveLength(1);
      expect(result.memories?.[0].content).toBe("valid");
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("Piece 3: drops memories missing agentId when validAgentIds is set (schema enforcement)", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = parseReviewToolCall(
        makeToolCall({
          verdict: "approve",
          memories: [
            // Missing agentId entirely — Anthropic schema layer should reject,
            // but the parser is defensive.
            { type: "lesson", content: "x", confidence: "high", source: "user_explicit" },
          ],
        }),
        new Set<string>(["casey-uuid", "team_lead"]),
      );
      expect(result.memories).toBeUndefined();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("buildReviewTool — dynamic agentId enum (Sprint M Piece 3)", () => {
  it("builds the agentId enum from specialist UUIDs + 'team_lead' sentinel", () => {
    const outputs = [
      { agentId: "casey-uuid", agentName: "Casey", role: "Writer", content: "draft", archetype: "writer" as const },
      { agentId: "morgan-uuid", agentName: "Morgan", role: "Researcher", content: "report", archetype: "researcher" as const },
    ];
    const tool = buildReviewTool(outputs) as CustomTool;
    const schema = tool.input_schema as {
      properties: {
        memories: {
          items: { properties: { agentId: { enum: string[] } } };
        };
      };
    };
    expect(schema.properties.memories.items.properties.agentId.enum).toEqual([
      "casey-uuid",
      "morgan-uuid",
      "team_lead",
    ]);
  });

  it("makes agentId required at the schema level (no nullable / undefined)", () => {
    const outputs = [
      { agentId: "casey-uuid", agentName: "Casey", role: "Writer", content: "draft", archetype: "writer" as const },
    ];
    const tool = buildReviewTool(outputs) as CustomTool;
    const schema = tool.input_schema as {
      properties: {
        memories: { items: { required: string[] } };
      };
    };
    expect(schema.properties.memories.items.required).toEqual([
      "type",
      "content",
      "confidence",
      "source",
      "agentId",
    ]);
  });

  it("handles empty specialist list (only 'team_lead' in enum — degenerate but valid)", () => {
    const tool = buildReviewTool([]) as CustomTool;
    const schema = tool.input_schema as {
      properties: {
        memories: {
          items: { properties: { agentId: { enum: string[] } } };
        };
      };
    };
    expect(schema.properties.memories.items.properties.agentId.enum).toEqual([
      "team_lead",
    ]);
  });

  it("description includes the UUID → agentName + role mapping (Sonnet attribution helper)", () => {
    const outputs = [
      { agentId: "casey-uuid", agentName: "Casey", role: "Writer", content: "draft", archetype: "writer" as const },
      { agentId: "morgan-uuid", agentName: "Morgan", role: "Researcher", content: "report", archetype: "researcher" as const },
    ];
    const tool = buildReviewTool(outputs) as CustomTool;
    const schema = tool.input_schema as {
      properties: {
        memories: {
          items: { properties: { agentId: { description: string } } };
        };
      };
    };
    const desc = schema.properties.memories.items.properties.agentId.description;
    expect(desc).toContain("casey-uuid = Casey");
    expect(desc).toContain("morgan-uuid = Morgan");
    expect(desc).toContain("team_lead");
  });
});

describe("PROPOSE_PCP_UPDATE_TOOL schema (Sprint M Piece 5)", () => {
  it("is a custom tool named propose_pcp_update", () => {
    expect(PROPOSE_PCP_UPDATE_TOOL.name).toBe("propose_pcp_update");
    expect(
      (PROPOSE_PCP_UPDATE_TOOL as CustomTool).input_schema,
    ).toBeDefined();
  });

  it("requires section, proposed_content, reasoning", () => {
    const schema = (PROPOSE_PCP_UPDATE_TOOL as CustomTool).input_schema as {
      required: string[];
    };
    expect(schema.required).toEqual([
      "section",
      "proposed_content",
      "reasoning",
    ]);
  });

  it("constrains section to the closed PCP section enum (active sections only)", () => {
    const schema = (PROPOSE_PCP_UPDATE_TOOL as CustomTool).input_schema as {
      properties: { section: { enum: string[] } };
    };
    // Active section keys per context-profile/sections.ts. The 2 deferred
    // V2 sections (role_and_responsibilities, team_and_relationships) are
    // intentionally excluded — Sonnet shouldn't propose updates to
    // sections that aren't active in the product yet.
    const activeSections = [
      "identity",
      "communication_style",
      "goals_and_priorities",
      "preferences_and_constraints",
      "current_projects",
      "domain_knowledge",
      "decision_log",
      "operating_rhythms",
      "dependencies",
      "friction_points",
      "quality_standards",
      "delegation_boundaries",
      "mental_models",
      "tools_and_systems",
    ];
    expect(schema.properties.section.enum.sort()).toEqual(activeSections.sort());
  });
});

describe("parsePcpProposalToolCall (Sprint M Piece 5)", () => {
  it("returns null on undefined / wrong tool name", () => {
    expect(parsePcpProposalToolCall(undefined)).toBeNull();
    expect(
      parsePcpProposalToolCall({ name: "submit_review", input: {} }),
    ).toBeNull();
  });

  it("parses a well-formed proposal", () => {
    const result = parsePcpProposalToolCall({
      name: "propose_pcp_update",
      input: {
        section: "communication_style",
        proposed_content: "casual, contraction-friendly",
        reasoning: "shifted across 7 corrections",
      },
    });
    expect(result).toEqual({
      section: "communication_style",
      proposedContent: "casual, contraction-friendly",
      reasoning: "shifted across 7 corrections",
    });
  });

  it("returns null when section is outside the closed enum", () => {
    const result = parsePcpProposalToolCall({
      name: "propose_pcp_update",
      input: {
        section: "drift_section",
        proposed_content: "x",
        reasoning: "y",
      },
    });
    expect(result).toBeNull();
  });

  it("returns null when proposed_content is empty / whitespace", () => {
    expect(
      parsePcpProposalToolCall({
        name: "propose_pcp_update",
        input: { section: "identity", proposed_content: "", reasoning: "y" },
      }),
    ).toBeNull();
    expect(
      parsePcpProposalToolCall({
        name: "propose_pcp_update",
        input: { section: "identity", proposed_content: "   ", reasoning: "y" },
      }),
    ).toBeNull();
  });

  it("returns null when reasoning is empty (audit safety)", () => {
    expect(
      parsePcpProposalToolCall({
        name: "propose_pcp_update",
        input: {
          section: "identity",
          proposed_content: "ok",
          reasoning: "",
        },
      }),
    ).toBeNull();
  });

  it("trims whitespace from content + reasoning", () => {
    const result = parsePcpProposalToolCall({
      name: "propose_pcp_update",
      input: {
        section: "identity",
        proposed_content: "  hello  ",
        reasoning: "  why  ",
      },
    });
    expect(result?.proposedContent).toBe("hello");
    expect(result?.reasoning).toBe("why");
  });
});

describe("assembleReviewHandoff — Sprint M Piece 5 dual-tool surface", () => {
  it("system prompt includes the PCP self-evolution guidance section", () => {
    const envelope = assembleReviewHandoff(
      "Indy",
      "Help me with research",
      sampleOutputs,
    );
    expect(envelope.systemPrompt).toContain("PCP self-evolution");
    expect(envelope.systemPrompt).toContain("propose_pcp_update");
  });

  it("system prompt names the example PCP shifts (when to propose)", () => {
    const envelope = assembleReviewHandoff(
      "Indy",
      "Help me with research",
      sampleOutputs,
    );
    expect(envelope.systemPrompt).toContain("communication style has clearly shifted");
    expect(envelope.systemPrompt).toContain("identity-level shift");
  });

  it("system prompt includes the 'when NOT to propose' guardrail", () => {
    const envelope = assembleReviewHandoff(
      "Indy",
      "Help me with research",
      sampleOutputs,
    );
    expect(envelope.systemPrompt).toContain("NOT to propose");
    expect(envelope.systemPrompt).toContain("single correction");
  });
});

describe("assembleReviewHandoff — Sprint M Piece 3 ABOUT_USER discipline", () => {
  it("system prompt includes the ABOUT_USER vs ABOUT_WORLD self-check phrasing", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("ABOUT THE USER");
    expect(envelope.systemPrompt).toContain("ABOUT THE WORLD");
  });

  it("system prompt includes the DO / DO NOT extraction examples", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    // DO examples
    expect(envelope.systemPrompt).toContain("User prefers casual");
    expect(envelope.systemPrompt).toContain("User works in B2B SaaS");
    // DO NOT examples (research findings, world knowledge)
    expect(envelope.systemPrompt).toContain("research finding");
    expect(envelope.systemPrompt).toContain("workspace");
  });

  it("system prompt instructs each candidate to be tagged with agentId", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    expect(envelope.systemPrompt).toContain("agentId");
    expect(envelope.systemPrompt).toContain("team_lead");
  });

  it("review tool agentId enum includes the specialist UUIDs from sampleOutputs", () => {
    const envelope = assembleReviewHandoff("Indy", "Help me with research", sampleOutputs);
    // Sprint M Piece 5: tools[0] is the dynamic submit_review tool.
    const reviewTool = envelope.tools[0];
    const schema = (reviewTool as CustomTool).input_schema as {
      properties: {
        memories: {
          items: { properties: { agentId: { enum: string[] } } };
        };
      };
    };
    // sampleOutputs is defined elsewhere in this file with at least one
    // specialist; the enum MUST include those UUIDs + "team_lead".
    expect(schema.properties.memories.items.properties.agentId.enum).toContain("team_lead");
    for (const o of sampleOutputs) {
      expect(schema.properties.memories.items.properties.agentId.enum).toContain(o.agentId);
    }
  });
});

// ─── Task Decomposition functions ─────────────────────────────────────────────

const testSpecialists: AgentTemplate[] = [
  { id: "a1", name: "Maya", role: "Researcher", systemPrompt: "You are Maya", model: "claude-sonnet-4-20250514", domain: "biology" },
  { id: "a2", name: "Alex", role: "Writer", systemPrompt: "You are Alex", model: "claude-sonnet-4-20250514" },
];

describe("assembleDecomposition", () => {
  it("includes specialist IDs and roles in system prompt", () => {
    const envelope = assembleDecomposition(directAnswerPrompt, "Write about biology", [], testSpecialists, "", false);
    expect(envelope.systemPrompt).toContain("a1");
    expect(envelope.systemPrompt).toContain("Maya");
    expect(envelope.systemPrompt).toContain("Researcher");
    expect(envelope.systemPrompt).toContain("a2");
    expect(envelope.systemPrompt).toContain("Alex");
    expect(envelope.systemPrompt).toContain("Writer");
  });

  it("limits history to last 6 turns", () => {
    const longHistory: ChatMessage[] = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 === 0 ? "user" as const : "assistant" as const,
      content: `Message ${i}`,
    }));
    const envelope = assembleDecomposition(directAnswerPrompt, "Write about biology", longHistory, testSpecialists, "", false);
    // 6 history messages + 1 user message = 7 total
    expect(envelope.messages).toHaveLength(7);
  });

  it("forces decompose_task tool", () => {
    const envelope = assembleDecomposition(directAnswerPrompt, "Write about biology", [], testSpecialists, "", false);
    expect(envelope.toolChoice).toEqual({ type: "tool", name: "decompose_task" });
    expect(envelope.tool.name).toBe("decompose_task");
  });
});

describe("parseDecompositionToolCall", () => {
  it("returns valid result for well-formed input", () => {
    const result = parseDecompositionToolCall(
      {
        name: "decompose_task",
        input: {
          kickoffMessage: "Maya will research, Alex will write",
          briefs: [
            { agentId: "a1", agentName: "Maya", task: "Research X", focus: "Focus Y", avoidance: "Avoid Z" },
          ],
        },
      },
      ["a1", "a2"],
    );
    expect(result).not.toBeNull();
    expect(result!.kickoffMessage).toBe("Maya will research, Alex will write");
    expect(result!.briefs).toHaveLength(1);
    expect(result!.briefs[0].agentId).toBe("a1");
  });

  it("returns null for missing tool call", () => {
    expect(parseDecompositionToolCall(undefined, ["a1"])).toBeNull();
  });

  it("returns null for wrong tool name", () => {
    expect(parseDecompositionToolCall(
      { name: "wrong_tool", input: { kickoffMessage: "hi", briefs: [] } },
      ["a1"],
    )).toBeNull();
  });

  it("filters briefs with invalid agentIds", () => {
    const result = parseDecompositionToolCall(
      {
        name: "decompose_task",
        input: {
          kickoffMessage: "Test",
          briefs: [
            { agentId: "valid", agentName: "A", task: "Do X", focus: "F", avoidance: "A" },
            { agentId: "invalid", agentName: "B", task: "Do Y", focus: "F", avoidance: "A" },
          ],
        },
      },
      ["valid"],
    );
    expect(result!.briefs).toHaveLength(1);
    expect(result!.briefs[0].agentId).toBe("valid");
  });

  it("returns null if zero briefs survive filtering", () => {
    const result = parseDecompositionToolCall(
      {
        name: "decompose_task",
        input: {
          kickoffMessage: "Test",
          briefs: [
            { agentId: "invalid", agentName: "A", task: "Do X", focus: "F", avoidance: "A" },
          ],
        },
      },
      ["valid"],
    );
    expect(result).toBeNull();
  });

  it("returns null if kickoff message is empty", () => {
    const result = parseDecompositionToolCall(
      {
        name: "decompose_task",
        input: {
          kickoffMessage: "",
          briefs: [{ agentId: "a1", agentName: "A", task: "Do X", focus: "F", avoidance: "A" }],
        },
      },
      ["a1"],
    );
    expect(result).toBeNull();
  });
});

describe("briefToUserMessage", () => {
  it("includes all required fields", () => {
    const msg = briefToUserMessage({
      agentId: "a1",
      agentName: "Maya",
      task: "Research withdrawal protocols",
      focus: "Focus on clinical sources",
      avoidance: "Do not write content",
    });
    expect(msg).toContain("## Your Task");
    expect(msg).toContain("Research withdrawal protocols");
    expect(msg).toContain("## Focus");
    expect(msg).toContain("## Boundaries");
  });

  it("omits optional fields when absent", () => {
    const msg = briefToUserMessage({
      agentId: "a1",
      agentName: "Maya",
      task: "T",
      focus: "F",
      avoidance: "A",
    });
    expect(msg).not.toContain("Context from Prior Conversation");
    expect(msg).not.toContain("Downstream");
  });

  it("includes optional fields when present", () => {
    const msg = briefToUserMessage({
      agentId: "a1",
      agentName: "Maya",
      task: "T",
      focus: "F",
      avoidance: "A",
      relevantContext: "User discussed benzo withdrawal earlier",
      downstreamNote: "Writer will use this for a patient guide",
    });
    expect(msg).toContain("Context from Prior Conversation");
    expect(msg).toContain("benzo withdrawal");
    expect(msg).toContain("Downstream");
    expect(msg).toContain("patient guide");
  });
});

describe("assembleAgentHandoff with brief", () => {
  const maya = testSpecialists[0];

  it("brief replaces history for first agent", () => {
    const brief: TaskBrief = { agentId: "a1", agentName: "Maya", task: "Research X", focus: "F", avoidance: "A" };
    const envelope = assembleAgentHandoff(
      maya,
      "raw user message",
      [{ role: "user", content: "old history" }, { role: "assistant", content: "old response" }],
      [],
      [],
      "",
      brief,
    );
    // When a brief is present and there are no prior outputs, specialist gets ONLY the brief
    expect(envelope.messages).toHaveLength(1);
    expect(envelope.messages[0].content).toContain("Research X");
    expect(envelope.messages[0].content).not.toContain("raw user message");
    expect(envelope.messages[0].content).not.toContain("old history");
  });

  it("without brief, behavior is unchanged (backward compat)", () => {
    const envelope = assembleAgentHandoff(
      maya,
      "user message",
      [{ role: "user", content: "history" }],
      [],
      [],
      "",
    );
    // Should contain history + message
    expect(envelope.messages).toHaveLength(2);
    expect(envelope.messages[1].content).toBe("user message");
  });
});

describe("assembleReviewHandoff with briefs", () => {
  it("includes brief criteria alongside output", () => {
    const briefs: TaskBrief[] = [
      { agentId: "a1", agentName: "Maya", task: "Research X", focus: "Quality sources", avoidance: "No content writing" },
    ];
    const envelope = assembleReviewHandoff(
      "Riker",
      "Research and write about X",
      [{ agentId: "a1", agentName: "Maya", role: "Researcher", content: "Here is my research..." }],
      [],
      [],
      briefs,
    );
    const userMsg = envelope.messages[envelope.messages.length - 1].content;
    expect(userMsg).toContain("Task Brief for Maya");
    expect(userMsg).toContain("Research X");
    expect(userMsg).toContain("Quality sources");
    expect(userMsg).toContain("No content writing");
  });

  it("still includes raw user message", () => {
    const briefs: TaskBrief[] = [
      { agentId: "a1", agentName: "Maya", task: "T", focus: "F", avoidance: "A" },
    ];
    const envelope = assembleReviewHandoff(
      "Riker",
      "Original user request",
      [{ agentId: "a1", agentName: "Maya", role: "Researcher", content: "output" }],
      [],
      [],
      briefs,
    );
    const userMsg = envelope.messages[envelope.messages.length - 1].content;
    expect(userMsg).toContain("Original User Request");
    expect(userMsg).toContain("Original user request");
  });
});

describe("assembleReviewHandoff — research quality with tool usage", () => {
  const researcher: AgentOutput = {
    agentId: "r1",
    agentName: "Maya",
    role: "Researcher",
    content: "Research findings about the topic.",
    archetype: "researcher",
  };

  it("includes the research quality block when any specialist is a researcher", () => {
    const envelope = assembleReviewHandoff("Indy", "Research X", [researcher]);
    expect(envelope.systemPrompt).toContain("RESEARCH QUALITY CHECK");
  });

  it("does NOT include the hard 'lacks sources → revise' rule from the old prompt", () => {
    const envelope = assembleReviewHandoff("Indy", "Research X", [researcher]);
    // This was the phrase that caused over-correction when tools WERE used
    // but the specialist synthesized findings without inline URLs.
    expect(envelope.systemPrompt).not.toContain("cite specific sources (URLs");
    expect(envelope.systemPrompt).not.toContain("If the output lacks sources or appears to be unsourced");
  });

  it("includes evidence-based rules that distinguish tool-use from citation format", () => {
    const envelope = assembleReviewHandoff("Indy", "Research X", [researcher]);
    // The rewritten prompt (RVW-F1 Chunk 06) tells the LLM to judge content,
    // not format. Changed from "factual claims" → "specific claims about
    // external state" to give Sonnet a clearer classification hook —
    // "factual claims" was too broad and caught opinion/instruction too.
    expect(envelope.systemPrompt).toContain("Tool activity present + output reads researched");
    expect(envelope.systemPrompt).toContain("NO tool activity + output makes specific claims about external state");
    expect(envelope.systemPrompt).toContain("Judge content, not citation format");
  });

  it("reports tool activity counts when toolUsage is provided", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "web_search_20260209");
    recordToolUse(counts, "web_search_20260209");
    recordToolUse(counts, "web_fetch_20260209");
    const toolUsage = new Map<string, ToolCounts>([["r1", counts]]);

    const envelope = assembleReviewHandoff(
      "Indy",
      "Research X",
      [researcher],
      undefined,
      undefined,
      undefined,
      toolUsage,
    );
    expect(envelope.systemPrompt).toContain("Maya: web_search×2, web_fetch×1");
  });

  it("reports NO tool activity when counts are all zero", () => {
    const counts = createToolCounts();
    const toolUsage = new Map<string, ToolCounts>([["r1", counts]]);

    const envelope = assembleReviewHandoff(
      "Indy",
      "Research X",
      [researcher],
      undefined,
      undefined,
      undefined,
      toolUsage,
    );
    expect(envelope.systemPrompt).toContain("Maya: NO tool activity recorded");
  });

  it("reports 'tool activity unknown' when toolUsage map has no entry for the agent", () => {
    const toolUsage = new Map<string, ToolCounts>();  // empty — no entry for r1

    const envelope = assembleReviewHandoff(
      "Indy",
      "Research X",
      [researcher],
      undefined,
      undefined,
      undefined,
      toolUsage,
    );
    expect(envelope.systemPrompt).toContain("Maya: tool activity unknown");
  });

  it("does NOT include research quality block when no researcher is in the outputs", () => {
    const writer: AgentOutput = {
      agentId: "w1",
      agentName: "Morgan",
      role: "Writer",
      content: "Written content.",
      archetype: "writer",
    };
    const envelope = assembleReviewHandoff("Indy", "Write X", [writer]);
    expect(envelope.systemPrompt).not.toContain("RESEARCH QUALITY CHECK");
  });
});

describe("recordToolUse", () => {
  it("buckets web_search tool names", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "web_search_20260209");
    recordToolUse(counts, "web_search");
    expect(counts.web_search).toBe(2);
    expect(counts.web_fetch).toBe(0);
  });

  it("buckets web_fetch tool names", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "web_fetch_20260209");
    expect(counts.web_fetch).toBe(1);
  });

  it("buckets exa tool names", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "exa_search");
    recordToolUse(counts, "exa_neural");
    expect(counts.exa_search).toBe(2);
  });

  it("buckets unknown tool names as other", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "custom_tool");
    expect(counts.other).toBe(1);
    expect(counts.web_search).toBe(0);
  });

  it("is case-insensitive", () => {
    const counts = createToolCounts();
    recordToolUse(counts, "WEB_SEARCH_20260209");
    expect(counts.web_search).toBe(1);
  });
});

// ─── Commit 4a: merged team_lead_decision tool ──────────────────────────────

describe("assembleTeamLeadDecision", () => {
  const specialists = contentTeam.agents.filter((a) => !a.isTeamLead);

  it("includes the directAnswerPrompt as the base", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt.startsWith(directAnswerPrompt)).toBe(true);
  });

  it("includes the specialist roster with names + roles", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("## Your Specialists");
    expect(env.systemPrompt).toContain("Riley");
    expect(env.systemPrompt).toContain("Morgan");
    expect(env.systemPrompt).toContain("Casey");
    expect(env.systemPrompt).toContain("Researcher");
  });

  it("includes trigger phrases when specialists have them", () => {
    const triggeredSpecialist: AgentTemplate = {
      ...specialists[0],
      triggerPhrases: ["academic papers", "literature review"],
    };
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], [triggeredSpecialist], "");
    expect(env.systemPrompt).toContain('Triggers: "academic papers", "literature review"');
  });

  it("includes the archetype reference", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("## Archetype Reference");
    expect(env.systemPrompt).toContain("researcher → research");
    expect(env.systemPrompt).toContain("writer → write");
  });

  it("includes the decision framework with route + missingRole semantics", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("## Decision Framework");
    expect(env.systemPrompt).toContain('route="direct"');
    expect(env.systemPrompt).toContain('route="dispatch"');
    expect(env.systemPrompt).toContain("missingRole");
  });

  it("appends memoryBlock when provided", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "\n\n## What You Remember\n- Test memory");
    expect(env.systemPrompt).toContain("Test memory");
  });

  it("appends PCP block when contextSections are provided", () => {
    const sections: ContextSection[] = [makeSection("communication_style", "Brief and direct")];
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "", sections);
    expect(env.systemPrompt).toContain("Brief and direct");
  });

  it("appends workspaceSummary when provided", () => {
    const env = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      "\n\n## Workspace Context\nThe user is viewing a prior run.",
    );
    expect(env.systemPrompt).toContain("The user is viewing a prior run");
  });

  it("includes the continuation-briefs rule so Haiku writes expansion briefs when workspace context is present", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    // The rule is always in the prompt (not conditional on workspaceSummary).
    // It tells Haiku what to do WHEN it sees workspace context — so having it
    // unconditionally is cheap and catches the gap-resume case automatically.
    expect(env.systemPrompt).toContain("CONTINUATION briefs");
    expect(env.systemPrompt).toContain("Workspace Context");
  });

  it("returns a forced tool call configured for team_lead_decision", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.tool.name).toBe("team_lead_decision");
    expect(env.toolChoice).toEqual({ type: "tool", name: "team_lead_decision" });
  });

  // Chunk 1.5 — DEPENDENCIES guidance + tool-schema dependsOn field. These
  // pins make sure the routing prompt teaches Haiku how to declare per-brief
  // dependencies, and that the JSON schema actually accepts the field.
  it("includes the DEPENDENCIES guidance section so Haiku knows when to set dependsOn (Chunk 1.5)", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("DEPENDENCIES (briefs[i].dependsOn)");
    // Naming the contrast (independent → omit; data-flow → set) is the
    // load-bearing teaching moment — drop either side and Haiku over- or
    // under-fires the field.
    expect(env.systemPrompt).toContain("independent topics");
    expect(env.systemPrompt).toContain("dependsOn");
  });

  it("teaches Haiku to match user-named specialists by archetype, not by name (Chunk 1.5 follow-up)", () => {
    // The team-lead routing prompt must distinguish "user named an agent that
    // doesn't exist" from "team is missing this archetype". Pre-fix Haiku
    // would silently set missingRole=researcher when the user named "Riley"
    // (not on team) for research, even when Maya the Researcher was on the
    // team. The fix is structural: tell Haiku to match by archetype.
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("When the user names a specialist by name");
    expect(env.systemPrompt).toContain("Match by ARCHETYPE, not by user-spoken name");
    expect(env.systemPrompt).toContain("NEVER set missingRole just because the user named an agent that doesn't exist");
  });

  it("teaches Haiku that each agentId appears at most once in briefs[] (Chunk 1.5 follow-up)", () => {
    // The "one brief per agentId" contract must be visible in the prompt.
    // Workflow tables, workspace UI, and team-step drain all rely on it; if
    // Haiku ships duplicates, the parser dedupes as a safety net but the
    // primary mitigation is the prompt rule.
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("One brief per agentId");
    expect(env.systemPrompt).toContain("Each agentId appears AT MOST ONCE in briefs[]");
    expect(env.systemPrompt).toContain("combine into ONE brief");
  });

  it("missingRole section explicitly rules out name-mismatch and headcount-shortfall false positives (Chunk 1.5 follow-up)", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    // The two false positives the prompt must explicitly prevent.
    expect(env.systemPrompt).toContain("Name mismatch");
    expect(env.systemPrompt).toContain("Headcount shortfall");
    expect(env.systemPrompt).toContain("ONLY when the team has ZERO specialists of that archetype");
  });

  it("the team_lead_decision tool schema accepts a dependsOn field on each brief (Chunk 1.5)", () => {
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    // The tool schema is a JSON-Schema object — the SDK type is a union so
    // we narrow via `unknown` rather than type-asserting on the union member.
    const tool = env.tool as unknown as {
      input_schema: {
        properties: { briefs: { items: { properties: Record<string, { type: string }> } } };
      };
    };
    const briefSchema = tool.input_schema.properties.briefs.items.properties;
    expect(briefSchema.dependsOn).toBeDefined();
    expect(briefSchema.dependsOn.type).toBe("array");
  });

  it("limits message history to first-2 + last-8 (TLD-F3) when > 10 turns", () => {
    const longHistory: ChatMessage[] = Array.from({ length: 15 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `msg ${i}`,
    }));
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Latest", longHistory, specialists, "");
    // first-2 + last-8 from history + 1 user message = 11
    expect(env.messages).toHaveLength(11);
    expect(env.messages[10]).toEqual({ role: "user", content: "Latest" });
    // TLD-F3: messages[0] is msg 0 (first turn — often carries early format
    // constraints like "keep under 500 words" that pure sliding-window
    // would drop as soon as the conversation exceeded 10 turns). Messages
    // [1] is msg 1. Then the last-8 slice picks up at msg 7.
    expect(env.messages[0]).toEqual({ role: "user", content: "msg 0" });
    expect(env.messages[1]).toEqual({ role: "assistant", content: "msg 1" });
    expect(env.messages[2]).toEqual({ role: "assistant", content: "msg 7" });
    expect(env.messages[9]).toEqual({ role: "user", content: "msg 14" });
  });

  it("passes full history untouched when it's ≤ 10 turns", () => {
    const shortHistory: ChatMessage[] = Array.from({ length: 6 }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `msg ${i}`,
    }));
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Latest", shortHistory, specialists, "");
    // All 6 history + 1 user = 7
    expect(env.messages).toHaveLength(7);
    expect(env.messages[0]).toEqual({ role: "user", content: "msg 0" });
    expect(env.messages[5]).toEqual({ role: "assistant", content: "msg 5" });
    expect(env.messages[6]).toEqual({ role: "user", content: "Latest" });
  });

  // ─── Sprint exec-mode-ux: mode-aware kickoff framing ──────────────────────
  // The kickoffMessage must match what the runtime will actually do.
  // Interactive mode serializes specialists with checkpoints; auto mode
  // dispatches independent specialists in parallel waves. Pre-fix the
  // kickoff was mode-blind and would happily promise "in parallel" while
  // interactive serialized — the [prompts] no-promises invariant violation
  // this work resolves.

  it("injects the AUTO execution-mode block when mode='auto'", () => {
    const env = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      null,
      "auto",
    );
    expect(env.systemPrompt).toContain("## Execution Mode: AUTO");
    expect(env.systemPrompt).toContain("independent specialists run together");
    expect(env.systemPrompt).toContain("parallel waves");
    expect(env.systemPrompt).not.toContain("## Execution Mode: REVIEW");
  });

  it("injects the REVIEW execution-mode block when mode='interactive'", () => {
    const env = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      null,
      "interactive",
    );
    expect(env.systemPrompt).toContain("## Execution Mode: REVIEW (Interactive)");
    expect(env.systemPrompt).toContain("PAUSES between every specialist");
    expect(env.systemPrompt).toContain('Never use "in parallel"');
    expect(env.systemPrompt).not.toContain("## Execution Mode: AUTO");
  });

  // Sprint exec-mode-ux follow-up: the first preview run had Haiku mirroring
  // the user's "in parallel" wording into a "Maya and Jordan in parallel"
  // kickoff even with the interactive block injected. Strengthened block now
  // has an explicit override-mirroring clause + worked examples.
  it("instructs the kickoff to override mirroring when user says 'in parallel' but mode is interactive", () => {
    const env = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      null,
      "interactive",
    );
    expect(env.systemPrompt).toMatch(/This rule overrides any temporal\/literal mirroring/);
    expect(env.systemPrompt).toMatch(/if the user said.*in parallel.*you still describe sequential/i);
    // Worked example with the exact preview-bug user phrasing — proves the
    // rephrasing pattern lands in the prompt verbatim.
    expect(env.systemPrompt).toContain("research llamas then write a 200-word post and in parallel analyze migration patterns");
  });

  it("defaults to REVIEW (interactive) framing when mode is omitted", () => {
    // Backward-compat: existing callers (and the existing test rows above)
    // that don't pass mode get the load-bearing on-ramp default.
    const env = assembleTeamLeadDecision(directAnswerPrompt, "Hi", [], specialists, "");
    expect(env.systemPrompt).toContain("## Execution Mode: REVIEW (Interactive)");
    expect(env.systemPrompt).not.toContain("## Execution Mode: AUTO");
  });

  it("places the execution-mode block in the variable suffix (not the cached static prefix)", () => {
    // Per Tier 1.1 cache split: mode framing is per-request and must NOT
    // fragment the per-team static prefix. Toggling auto↔interactive should
    // change variableSuffix, not staticPrefix.
    const envInteractive = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      null,
      "interactive",
    );
    const envAuto = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "",
      undefined,
      null,
      "auto",
    );
    expect(envInteractive.systemBlocks.staticPrefix).toBe(envAuto.systemBlocks.staticPrefix);
    expect(envInteractive.systemBlocks.variableSuffix).not.toBe(envAuto.systemBlocks.variableSuffix);
    expect(envInteractive.systemBlocks.variableSuffix).toContain("## Execution Mode: REVIEW");
    expect(envAuto.systemBlocks.variableSuffix).toContain("## Execution Mode: AUTO");
  });

  it("composes the mode block AFTER memory + PCP + workspace in the variable suffix", () => {
    // Recency-favors-mode-framing: the runtime mode framing should land
    // closest to the user message so it's the freshest constraint Haiku
    // sees when phrasing the kickoff.
    const sections: ContextSection[] = [makeSection("communication_style", "Brief and direct")];
    const env = assembleTeamLeadDecision(
      directAnswerPrompt,
      "Hi",
      [],
      specialists,
      "\n\n## What You Remember\n- Sample memory",
      sections,
      "\n\n## Workspace Context (User Is Viewing This Run)\nSample workspace summary",
      "auto",
    );
    const suffix = env.systemBlocks.variableSuffix;
    const memoryIdx = suffix.indexOf("Sample memory");
    const pcpIdx = suffix.indexOf("Brief and direct");
    const workspaceIdx = suffix.indexOf("Sample workspace summary");
    const modeIdx = suffix.indexOf("## Execution Mode: AUTO");
    expect(memoryIdx).toBeGreaterThanOrEqual(0);
    expect(pcpIdx).toBeGreaterThan(memoryIdx);
    expect(workspaceIdx).toBeGreaterThan(pcpIdx);
    expect(modeIdx).toBeGreaterThan(workspaceIdx);
  });
});

describe("parseTeamLeadDecision", () => {
  const validIds = ["researcher", "writer", "reviewer"];

  function makeToolCall(input: Record<string, unknown>): ToolCall {
    return { name: "team_lead_decision", input };
  }

  it("parses a valid direct decision (empty briefs)", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "direct",
        reasoning: "Greeting",
        title: "Greeting",
        kickoffMessage: "Hi! How can I help?",
        missingRole: "none",
        briefs: [],
      }),
      validIds,
    );
    expect(result).not.toBeNull();
    expect(result!.route).toBe("direct");
    expect(result!.briefs).toEqual([]);
    expect(result!.missingRole).toBeUndefined(); // "none" maps to undefined
    expect(result!.title).toBe("Greeting");
  });

  it("parses a valid dispatch decision with one brief", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "dispatch",
        reasoning: "Research request",
        title: "Lichen species research",
        kickoffMessage: "Riley will research this for you.",
        missingRole: "none",
        briefs: [
          {
            agentId: "researcher",
            agentName: "Riley",
            task: "Research the top 3 lichen species",
            focus: "Scientific accuracy",
            avoidance: "Don't write the blog content",
          },
        ],
      }),
      validIds,
    );
    expect(result).not.toBeNull();
    expect(result!.route).toBe("dispatch");
    expect(result!.briefs).toHaveLength(1);
    expect(result!.briefs[0].agentId).toBe("researcher");
    expect(result!.briefs[0].task).toBe("Research the top 3 lichen species");
  });

  it("preserves missingRole when set to a real archetype", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "direct",
        reasoning: "Need analyst",
        title: "Q3 analysis",
        kickoffMessage: "I don't have an Analyst on the team yet.",
        missingRole: "analyst",
        briefs: [],
      }),
      validIds,
    );
    expect(result!.missingRole).toBe("analyst");
  });

  it("drops briefs with invalid agentIds", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "dispatch",
        reasoning: "Mixed valid + invalid",
        title: "Test",
        kickoffMessage: "Running.",
        missingRole: "none",
        briefs: [
          {
            agentId: "researcher",
            agentName: "Riley",
            task: "Research X",
            focus: "Y",
            avoidance: "Z",
          },
          {
            agentId: "nonexistent",
            agentName: "Ghost",
            task: "Do nothing",
            focus: "Y",
            avoidance: "Z",
          },
        ],
      }),
      validIds,
    );
    // Only the valid brief should survive
    expect(result!.briefs).toHaveLength(1);
    expect(result!.briefs[0].agentId).toBe("researcher");
  });

  it("returns null on dispatch with zero valid briefs", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "dispatch",
        reasoning: "All bogus",
        title: "Test",
        kickoffMessage: "Running.",
        missingRole: "none",
        briefs: [
          { agentId: "ghost", agentName: "Ghost", task: "X", focus: "Y", avoidance: "Z" },
        ],
      }),
      validIds,
    );
    expect(result).toBeNull();
  });

  it("returns null on missing tool call", () => {
    expect(parseTeamLeadDecision(undefined, validIds)).toBeNull();
  });

  it("returns null on wrong tool name", () => {
    const wrongTool: ToolCall = { name: "decompose_task", input: {} };
    expect(parseTeamLeadDecision(wrongTool, validIds)).toBeNull();
  });

  it("returns null on invalid route value", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "team", // not "direct" or "dispatch"
        reasoning: "Mixed",
        title: "Test",
        kickoffMessage: "Running.",
        missingRole: "none",
        briefs: [],
      }),
      validIds,
    );
    expect(result).toBeNull();
  });

  it("returns null on missing kickoffMessage", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "direct",
        reasoning: "Greeting",
        title: "Greeting",
        kickoffMessage: "",
        missingRole: "none",
        briefs: [],
      }),
      validIds,
    );
    expect(result).toBeNull();
  });

  it("drops title that exceeds 120 chars", () => {
    const longTitle = "x".repeat(121);
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "direct",
        reasoning: "Test",
        title: longTitle,
        kickoffMessage: "Hi.",
        missingRole: "none",
        briefs: [],
      }),
      validIds,
    );
    expect(result!.title).toBeUndefined();
  });

  it("trims title whitespace", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "direct",
        reasoning: "Test",
        title: "   Spaced Title   ",
        kickoffMessage: "Hi.",
        missingRole: "none",
        briefs: [],
      }),
      validIds,
    );
    expect(result!.title).toBe("Spaced Title");
  });

  it("preserves optional brief fields (relevantContext, downstreamNote)", () => {
    const result = parseTeamLeadDecision(
      makeToolCall({
        route: "dispatch",
        reasoning: "Pipeline",
        title: "Test",
        kickoffMessage: "Running.",
        missingRole: "none",
        briefs: [
          {
            agentId: "researcher",
            agentName: "Riley",
            task: "Research X",
            focus: "Y",
            avoidance: "Z",
            relevantContext: "User mentioned X earlier",
            downstreamNote: "Morgan will use this for the blog",
          },
        ],
      }),
      validIds,
    );
    expect(result!.briefs[0].relevantContext).toBe("User mentioned X earlier");
    expect(result!.briefs[0].downstreamNote).toBe("Morgan will use this for the blog");
  });

  // Chunk 1.5 — dependsOn parsing pins. The wave-based dispatcher
  // (`planDispatchWaves`) reads `dependsOn` from briefs at workflow time;
  // these pins lock down the parser-side behavior so a regression doesn't
  // silently strip valid deps or pass through bad shapes.
  describe("dependsOn (Chunk 1.5)", () => {
    it("preserves dependsOn when set to a valid array of strings", () => {
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "Pipeline",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            { agentId: "researcher", agentName: "Riley", task: "R", focus: "f", avoidance: "a" },
            {
              agentId: "writer",
              agentName: "Morgan",
              task: "W",
              focus: "f",
              avoidance: "a",
              dependsOn: ["researcher"],
            },
          ],
        }),
        validIds,
      );
      expect(result!.briefs[1].dependsOn).toEqual(["researcher"]);
    });

    it("filters non-string entries from dependsOn", () => {
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "Mixed types",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            { agentId: "researcher", agentName: "Riley", task: "R", focus: "f", avoidance: "a" },
            {
              agentId: "writer",
              agentName: "Morgan",
              task: "W",
              focus: "f",
              avoidance: "a",
              dependsOn: ["researcher", 42, null, { id: "x" }],
            },
          ],
        }),
        validIds,
      );
      expect(result!.briefs[1].dependsOn).toEqual(["researcher"]);
    });

    it("drops a self-reference (brief depending on its own agentId)", () => {
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "Self-ref bug",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            {
              agentId: "writer",
              agentName: "Morgan",
              task: "W",
              focus: "f",
              avoidance: "a",
              dependsOn: ["writer"],
            },
          ],
        }),
        validIds,
      );
      // Self-ref dropped → array becomes empty → field becomes undefined so
      // the planner doesn't see a misleading empty-array case.
      expect(result!.briefs[0].dependsOn).toBeUndefined();
    });

    it("returns dependsOn=undefined when the field is absent", () => {
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "No deps",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            { agentId: "researcher", agentName: "Riley", task: "R", focus: "f", avoidance: "a" },
          ],
        }),
        validIds,
      );
      expect(result!.briefs[0].dependsOn).toBeUndefined();
    });

    it("returns dependsOn=undefined when the field is a non-array (e.g. string)", () => {
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "Wrong shape",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            {
              agentId: "researcher",
              agentName: "Riley",
              task: "R",
              focus: "f",
              avoidance: "a",
              dependsOn: "writer", // accidentally a string
            },
          ],
        }),
        validIds,
      );
      expect(result!.briefs[0].dependsOn).toBeUndefined();
    });

    it("dedupes briefs with duplicate agentIds (drop subsequent + warn)", () => {
      // The exact failure mode Kyle hit on 2026-04-26 with "Maya research
      // alpacas and Maya research llamas". Workflow tables UNIQUE on
      // (run, agent, revision); workspace UI keys tabs on agentId; team-step
      // Phase 3 drains via results.find(r => r.agent.id === ...). Duplicate
      // agentIds break all three. Drop subsequent + warn so Haiku-side
      // misbehavior is visible in logs without breaking downstream.
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "Two Maya briefs",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            { agentId: "researcher", agentName: "Maya", task: "Research alpacas", focus: "f", avoidance: "a" },
            { agentId: "researcher", agentName: "Maya", task: "Research llamas", focus: "f", avoidance: "a" },
            { agentId: "writer", agentName: "Alex", task: "Compare", focus: "f", avoidance: "a", dependsOn: ["researcher"] },
          ],
        }),
        validIds,
      );
      expect(result!.briefs).toHaveLength(2);
      expect(result!.briefs[0].agentId).toBe("researcher");
      expect(result!.briefs[0].task).toBe("Research alpacas"); // first wins
      expect(result!.briefs[1].agentId).toBe("writer");
      // Warn-log fires so the slip is visible in operator output.
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Dropping duplicate-agentId brief"),
        "researcher",
        expect.stringContaining("one brief per agentId"),
      );
      warnSpy.mockRestore();
    });

    it("returns dependsOn=undefined when the array filters down to empty", () => {
      // dependsOn=[42] → all non-strings → filtered to [] → undefined.
      const result = parseTeamLeadDecision(
        makeToolCall({
          route: "dispatch",
          reasoning: "All bad entries",
          title: "Test",
          kickoffMessage: "Running.",
          missingRole: "none",
          briefs: [
            {
              agentId: "researcher",
              agentName: "Riley",
              task: "R",
              focus: "f",
              avoidance: "a",
              dependsOn: [42, null],
            },
          ],
        }),
        validIds,
      );
      expect(result!.briefs[0].dependsOn).toBeUndefined();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Chunk 0.5 — prompt cache split. Pins the membership contract per the new
// staticPrefix vs variableSuffix layout. The agent-execution module sends
// staticPrefix as a `cache_control: ephemeral` block and variableSuffix as
// an uncached block; if volatile content leaks into the prefix, the cache
// busts and the chunk's whole reason for existing evaporates. These pins
// are the load-bearing assertions for that contract.
// ─────────────────────────────────────────────────────────────────────────────

describe("Chunk 0.5 — prompt cache split membership", () => {
  const riley = contentTeam.agents[0]; // Researcher
  const morgan = contentTeam.agents[1]; // Writer / Casey is reviewer in our team — depends on team layout

  const fixedTemporal = {
    currentDate: "Saturday, April 25, 2026",
    trainingCutoff: "January 2025",
    monthsElapsedSinceCutoff: 15,
    projectName: "Marketing Q3",
  };

  const memBlock =
    "\n\n## What You Remember\n[Lessons — always follow these]\n- user prefers concise output (today)";

  const sections: ContextSection[] = [
    makeSection("identity", "Senior product manager"),
    makeSection("communication_style", "Direct, no fluff"),
  ];

  describe("assembleAgentHandoff (specialist)", () => {
    it("staticPrefix contains the byte-stable shared content (archetype + Platform + Verification + Voice static + Guardrail)", () => {
      const env = assembleAgentHandoff(
        riley, "Research X", history, [], sections, memBlock, undefined, undefined, undefined,
        fixedTemporal,
      );
      expect(env.systemBlocks.staticPrefix).toContain("## Platform Context");
      expect(env.systemBlocks.staticPrefix).toContain("## Verification Protocol (Specialist)");
      expect(env.systemBlocks.staticPrefix).toContain("IMPORTANT — Specialist Rules");
    });

    it("variableSuffix contains all per-request content (Temporal + Project + memory + PCP)", () => {
      const env = assembleAgentHandoff(
        riley, "Research X", history, [], sections, memBlock, undefined, undefined, undefined,
        fixedTemporal,
      );
      expect(env.systemBlocks.variableSuffix).toContain("## Temporal Context");
      expect(env.systemBlocks.variableSuffix).toContain("## Project Context");
      expect(env.systemBlocks.variableSuffix).toContain("## What You Remember");
      expect(env.systemBlocks.variableSuffix).toContain("## About This User");
    });

    it("staticPrefix MUST NOT contain Temporal/Project/memory/PCP (otherwise cache busts daily / per-user)", () => {
      const env = assembleAgentHandoff(
        riley, "Research X", history, [], sections, memBlock, undefined, undefined, undefined,
        fixedTemporal,
      );
      expect(env.systemBlocks.staticPrefix).not.toContain("## Temporal Context");
      expect(env.systemBlocks.staticPrefix).not.toContain("## Project Context");
      expect(env.systemBlocks.staticPrefix).not.toContain("## What You Remember");
      expect(env.systemBlocks.staticPrefix).not.toContain("## About This User");
    });

    it("variableSuffix MUST NOT contain Verification/Guardrail (those belong in cached prefix)", () => {
      const env = assembleAgentHandoff(
        riley, "Research X", history, [], sections, memBlock, undefined, undefined, undefined,
        fixedTemporal,
      );
      expect(env.systemBlocks.variableSuffix).not.toContain("## Verification Protocol (Specialist)");
      expect(env.systemBlocks.variableSuffix).not.toContain("IMPORTANT — Specialist Rules");
    });

    it("staticPrefix is byte-stable across users with the same archetype (cross-user cache hit)", () => {
      // Two different users (different PCP, different temporal, different memory)
      // should produce IDENTICAL staticPrefix — that's the cross-user cache key.
      const userA = assembleAgentHandoff(
        riley, "Research A", history, [],
        [makeSection("identity", "User A — pharma exec")],
        "\n\n## What You Remember\n- A's lesson",
        undefined, undefined, undefined,
        { ...fixedTemporal, projectName: "Project A" },
      );
      const userB = assembleAgentHandoff(
        riley, "Research B", history, [],
        [makeSection("identity", "User B — biotech founder")],
        "\n\n## What You Remember\n- B's lesson",
        undefined, undefined, undefined,
        { ...fixedTemporal, projectName: "Project B" },
      );
      expect(userA.systemBlocks.staticPrefix).toBe(userB.systemBlocks.staticPrefix);
      expect(userA.systemBlocks.variableSuffix).not.toBe(userB.systemBlocks.variableSuffix);
    });

    it("staticPrefix is byte-stable across calls with the same agent (same-user cache hit)", () => {
      const env1 = assembleAgentHandoff(riley, "First request", history, [], sections, memBlock, undefined, undefined, undefined, fixedTemporal);
      const env2 = assembleAgentHandoff(riley, "Second request", history, [], sections, memBlock, undefined, undefined, undefined, fixedTemporal);
      expect(env1.systemBlocks.staticPrefix).toBe(env2.systemBlocks.staticPrefix);
    });

    it("for a prose archetype (Writer), slim voice staticRules in prefix and commStyleLine in suffix", () => {
      const writer = contentTeam.agents.find((a) => a.archetype === "writer")!;
      const env = assembleAgentHandoff(
        writer, "Draft a post", history, [],
        [makeSection("communication_style", "Direct, no fluff")],
        undefined, undefined, undefined, undefined,
        fixedTemporal,
      );
      // Slim voice STATIC rules anchor in prefix
      expect(env.systemBlocks.staticPrefix).toContain("## Voice & Tone");
      expect(env.systemBlocks.staticPrefix).toContain("Skip the greeting theater");
      // Comm style line lands in suffix (per-user, PCP-derived)
      expect(env.systemBlocks.variableSuffix).toContain("Match this user's preferred communication style");
      expect(env.systemBlocks.variableSuffix).toContain("Direct, no fluff");
      // The static prefix MUST NOT contain the comm-style line (per-user variance breaks caching)
      expect(env.systemBlocks.staticPrefix).not.toContain("Match this user's preferred communication style");
    });

    it("for a non-prose archetype (Researcher), neither voice block half is injected", () => {
      // Researcher's archetype protocol governs output shape; voice rules
      // would dilute the methodology discipline. Confirm neither half lands.
      const env = assembleAgentHandoff(riley, "Research X", history, [], sections, memBlock);
      expect(env.systemBlocks.staticPrefix).not.toContain("## Voice & Tone");
      expect(env.systemBlocks.variableSuffix).not.toContain("Match this user's preferred communication style");
    });

    it("composed systemPrompt equals staticPrefix + variableSuffix (legacy field is the concatenation)", () => {
      const env = assembleAgentHandoff(riley, "Research X", history, [], sections, memBlock, undefined, undefined, undefined, fixedTemporal);
      expect(env.systemPrompt).toBe(env.systemBlocks.staticPrefix + env.systemBlocks.variableSuffix);
    });
  });

  describe("assembleDirectHandoff (team-lead direct)", () => {
    it("staticPrefix is the directPrompt (byte-stable per team)", () => {
      const env = assembleDirectHandoff(
        directAnswerPrompt, "Hi", history, sections, memBlock, undefined, "Kyle", fixedTemporal,
      );
      expect(env.systemBlocks.staticPrefix).toBe(directAnswerPrompt);
    });

    it("variableSuffix carries Temporal + Project + memory + PCP + Voice block", () => {
      const env = assembleDirectHandoff(
        directAnswerPrompt, "Hi", history, sections, memBlock, undefined, "Kyle", fixedTemporal,
      );
      expect(env.systemBlocks.variableSuffix).toContain("## Temporal Context");
      expect(env.systemBlocks.variableSuffix).toContain("## Project Context");
      expect(env.systemBlocks.variableSuffix).toContain("## What You Remember");
      expect(env.systemBlocks.variableSuffix).toContain("## About This User");
      expect(env.systemBlocks.variableSuffix).toContain("## Voice & Tone");
      expect(env.systemBlocks.variableSuffix).toContain("Kyle"); // displayName in voice block greeting
    });

    it("staticPrefix does NOT contain anything that varies per request", () => {
      const env = assembleDirectHandoff(
        directAnswerPrompt, "Hi", history, sections, memBlock, undefined, "Kyle", fixedTemporal,
      );
      expect(env.systemBlocks.staticPrefix).not.toContain("## Temporal Context");
      expect(env.systemBlocks.staticPrefix).not.toContain("## Project Context");
      expect(env.systemBlocks.staticPrefix).not.toContain("## What You Remember");
      expect(env.systemBlocks.staticPrefix).not.toContain("## About This User");
      expect(env.systemBlocks.staticPrefix).not.toContain("Kyle");
    });
  });

  describe("assembleSynthesisHandoff (team-lead synthesis)", () => {
    it("staticPrefix contains directPrompt + Presenting block (byte-stable per briefMode variant)", () => {
      const outputs: AgentOutput[] = [
        { agentId: "r", agentName: "Maya", role: "Researcher", content: "Findings here" },
      ];
      const env = assembleSynthesisHandoff(
        directAnswerPrompt, "Hi", history, outputs, sections, memBlock, false, "Kyle", fixedTemporal,
      );
      expect(env.systemBlocks.staticPrefix).toContain("## Presenting Your Team's Work");
      expect(env.systemBlocks.staticPrefix).not.toContain("## Temporal Context");
      expect(env.systemBlocks.staticPrefix).not.toContain("## What You Remember");
    });

    it("staticPrefix is identical across calls when briefMode + directPrompt are the same", () => {
      const outputs: AgentOutput[] = [
        { agentId: "r", agentName: "Maya", role: "Researcher", content: "F" },
      ];
      const a = assembleSynthesisHandoff(directAnswerPrompt, "Q1", [], outputs, sections, memBlock, false, "Kyle", fixedTemporal);
      const b = assembleSynthesisHandoff(directAnswerPrompt, "Q2", [], outputs, sections, memBlock, false, "Kyle", fixedTemporal);
      expect(a.systemBlocks.staticPrefix).toBe(b.systemBlocks.staticPrefix);
    });

    it("briefMode=true vs false produce different staticPrefix (two cache variants)", () => {
      const outputs: AgentOutput[] = [
        { agentId: "r", agentName: "Maya", role: "Researcher", content: "F" },
      ];
      const briefEnv = assembleSynthesisHandoff(directAnswerPrompt, "Q", [], outputs, sections, memBlock, true, "Kyle", fixedTemporal);
      const fullEnv = assembleSynthesisHandoff(directAnswerPrompt, "Q", [], outputs, sections, memBlock, false, "Kyle", fixedTemporal);
      expect(briefEnv.systemBlocks.staticPrefix).not.toBe(fullEnv.systemBlocks.staticPrefix);
    });
  });

  describe("assembleReviewHandoff", () => {
    it("staticPrefix contains the review template; variableSuffix carries Temporal + memory + PCP + Voice", () => {
      const outputs: AgentOutput[] = [
        { agentId: "r", agentName: "Maya", role: "Researcher", content: "Findings" },
      ];
      const env = assembleReviewHandoff(
        "Riley", "Original request", outputs, sections, [], [], undefined, "Kyle", memBlock, fixedTemporal,
      );
      // Static prefix has the review template (byte-stable).
      expect(env.systemBlocks.staticPrefix).toContain("Riley, reviewing your team's work");
      // Variable suffix carries per-request content.
      expect(env.systemBlocks.variableSuffix).toContain("## Temporal Context");
      expect(env.systemBlocks.variableSuffix).toContain("## What You Remember");
      expect(env.systemBlocks.variableSuffix).toContain("## About This User");
      expect(env.systemBlocks.variableSuffix).toContain("## Voice & Tone");
    });
  });

  describe("assembleRevisionHandoff", () => {
    it("staticPrefix contains archetype + Platform + Verification + Guardrail; variableSuffix has identity + Temporal + PCP", () => {
      const env = assembleRevisionHandoff(
        riley, "Original message", "Original output", "Make it more specific",
        sections, undefined, undefined, fixedTemporal,
      );
      // Static prefix
      expect(env.systemBlocks.staticPrefix).toContain("## Platform Context");
      expect(env.systemBlocks.staticPrefix).toContain("## Verification Protocol (Specialist)");
      expect(env.systemBlocks.staticPrefix).toContain("IMPORTANT — Specialist Rules");
      // Variable suffix
      expect(env.systemBlocks.variableSuffix).toContain("## Temporal Context");
      expect(env.systemBlocks.variableSuffix).toContain("## Project Context");
      expect(env.systemBlocks.variableSuffix).toContain("## About This User");
      // Cross-contamination check
      expect(env.systemBlocks.staticPrefix).not.toContain("## Temporal Context");
      expect(env.systemBlocks.variableSuffix).not.toContain("IMPORTANT — Specialist Rules");
    });
  });

  describe("Routing-decision assemblers — cache split (Tier 1.1)", () => {
    it("assembleTeamLeadDecision: team-stable framework in staticPrefix; memory/PCP/workspace in variableSuffix", () => {
      const specialists: AgentTemplate[] = [riley];
      const sectionsWithContent = [makeSection("identity", "Marketing director")];
      const env = assembleTeamLeadDecision(
        directAnswerPrompt,
        "Research X",
        history,
        specialists,
        "\n\n## What You Remember\n- User likes data viz",
        sectionsWithContent,
        "\n\n## Workspace Context\nUser is viewing run 42",
      );

      // Static prefix carries team-stable content: directPrompt + roster +
      // Decision Framework + Examples. Caches across requests in this team.
      expect(env.systemBlocks.staticPrefix).toContain("## Decision Framework");
      expect(env.systemBlocks.staticPrefix).toContain("## Your Specialists");
      expect(env.systemBlocks.staticPrefix).toContain("## Archetype Reference");
      expect(env.systemBlocks.staticPrefix).toContain("## Examples");

      // Variable suffix carries per-request context: memory + PCP + workspace.
      expect(env.systemBlocks.variableSuffix).toContain("## What You Remember");
      expect(env.systemBlocks.variableSuffix).toContain("## About This User");
      expect(env.systemBlocks.variableSuffix).toContain("User is viewing run 42");

      // Cross-contamination check — putting volatile content in staticPrefix
      // would invalidate the cache on every call. ("## Workspace" alone would
      // false-match the framework's "## Workspace Continuations" subsection,
      // so assert on the per-request workspaceSummary content instead.)
      expect(env.systemBlocks.staticPrefix).not.toContain("## What You Remember");
      expect(env.systemBlocks.staticPrefix).not.toContain("## About This User");
      expect(env.systemBlocks.staticPrefix).not.toContain("User is viewing run 42");
      expect(env.systemBlocks.variableSuffix).not.toContain("## Decision Framework");
    });

    it("assembleTeamLeadDecision: variableSuffix carries only the execution-mode block when no memory/PCP/workspace", () => {
      // Sprint exec-mode-ux: the per-request execution-mode framing always
      // lives in variableSuffix (defaults to "interactive" when omitted).
      // Pre-sprint this assertion was `toBe("")`; now the mode block is
      // always present even when memory/PCP/workspace are empty.
      const specialists: AgentTemplate[] = [riley];
      const env = assembleTeamLeadDecision(directAnswerPrompt, "Research X", history, specialists, "", []);
      expect(env.systemBlocks.variableSuffix).toContain("## Execution Mode: REVIEW (Interactive)");
      expect(env.systemBlocks.variableSuffix).not.toContain("## What You Remember");
      expect(env.systemBlocks.variableSuffix).not.toContain("## About This User");
      expect(env.systemBlocks.staticPrefix.length).toBeGreaterThan(100);
    });

    it("assembleDecomposition puts everything in staticPrefix, suffix is empty", () => {
      const env = assembleDecomposition(directAnswerPrompt, "Write X", [], testSpecialists, "", false);
      expect(env.systemBlocks.variableSuffix).toBe("");
      expect(env.systemBlocks.staticPrefix.length).toBeGreaterThan(100);
    });
  });
});
