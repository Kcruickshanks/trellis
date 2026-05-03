import { describe, it, expect, vi } from "vitest";
import { ARCHETYPES, ARCHETYPE_IDS, getArchetype } from "../archetypes";
import { validateAgentStructure } from "../extraction";
import type { Database } from "../../db";
import type { AgentExecutionModule } from "../../agent-execution/types";

/** Minimal mock agentExecution for interview tests (interview now uses agentExecution) */
function createMockAgentExecution(): AgentExecutionModule {
  return {
    executeAgent: async () => ({ content: "", inputTokens: 0, outputTokens: 0 }),
    streamAgent: async function* () {},
  };
}

const mockAgentExecution = createMockAgentExecution();

describe("archetypes", () => {
  it("has exactly 7 archetypes (6 specialist + 1 team_lead)", () => {
    expect(ARCHETYPE_IDS).toHaveLength(7);
    expect(ARCHETYPE_IDS).toContain("team_lead");
  });

  it("each archetype has required fields", () => {
    for (const id of ARCHETYPE_IDS) {
      const arch = ARCHETYPES[id];
      expect(arch.id).toBe(id);
      expect(arch.name).toBeTruthy();
      expect(arch.description).toBeTruthy();
      expect(arch.workPattern).toBeTruthy();
      expect(arch.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(arch.emoji).toBeTruthy();
    }
  });

  it("getArchetype returns correct archetype", () => {
    const analyst = getArchetype("analyst");
    expect(analyst?.name).toBe("Analyst");
    expect(analyst?.color).toBe("#7C5CBF");
  });

  it("getArchetype returns undefined for unknown id", () => {
    expect(getArchetype("nonexistent")).toBeUndefined();
  });
});

describe("interview meta-prompt", () => {
  it("builds prompt with team context", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Riley",
      existingAgents: [
        { name: "Riley", role: "Researcher", archetype: "researcher" },
        { name: "Morgan", role: "Writer", archetype: "writer" },
      ],
      userContext: { industry: "consulting" },
    });

    expect(prompt).toContain("You are Riley");
    expect(prompt).toContain("Riley (Researcher, researcher)");
    expect(prompt).toContain("Morgan (Writer, writer)");
    expect(prompt).toContain("industry: consulting");
    expect(prompt).toContain("Researcher");
    expect(prompt).toContain("Writer");
    expect(prompt).toContain("Analyst");
    expect(prompt).toContain("Strategist");
    expect(prompt).toContain("Engineer");
    expect(prompt).toContain("Reviewer");
    expect(prompt).toContain("extract_data");
  });

  it("builds prompt without existing team", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Trellis",
      existingAgents: [],
      userContext: {},
    });

    expect(prompt).toContain("No agents yet");
    expect(prompt).not.toContain("You already know this about the user");
  });

  it("includes agentStructure field guidance in finalizing section", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Trellis",
      existingAgents: [],
      userContext: {},
    });

    // Finalizing section explains the fields
    expect(prompt).toContain("agentStructure");
    expect(prompt).toContain("triggerPhrases");
    expect(prompt).toContain("contextRequirements");
  });

  // INT-F1 (Chunk 06): "Creative" was a stale archetype reference in the
  // task-family skip list. ARCHETYPES only defines the 6 canonical
  // specialists + team_lead. Keeping the stale "Creative" name produced
  // misclassification — Sonnet would try to honor the "skip for Creative"
  // rule by classifying ambiguous Writer-creative-content requests as
  // "Creative", then skip the task-family selection, then Writer dispatch
  // would fall back to the default task family with silently degraded
  // quality.
  it("does NOT reference the non-existent 'Creative' archetype in task-family skip list (INT-F1)", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Trellis",
      existingAgents: [],
      userContext: {},
    });

    // The skip-for-no-task-family rule must name only canonical archetypes.
    expect(prompt).not.toContain(", and Creative");
    expect(prompt).not.toContain("Skip for Engineer, Reviewer, and Creative");
  });
});

describe("finalizeInterview — structured fields", () => {
  function buildMockDbWithSession(sessionData: Record<string, unknown>): Database {
    const sessionId = "session-1";
    const sessions: Record<string, Record<string, unknown>> = {
      [sessionId]: sessionData,
    };

    return {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({
                single: async () => ({ data: sessions[sessionId] ?? null, error: null }),
              }),
            }),
            update: (data: Record<string, unknown>) => ({
              eq: (_col: string, _val: string) =>
                Promise.resolve(
                  (() => {
                    Object.assign(sessions[sessionId], data);
                    return { data: null, error: null };
                  })(),
                ),
            }),
          };
        }
        if (table === "agents") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({ data: [], error: null }),
            }),
            insert: (data: Record<string, unknown>) => ({
              select: (_cols?: string) => ({
                single: async () => {
                  const row = { ...data, id: "agent-1" };
                  return { data: row, error: null };
                },
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;
  }

  it("saves structured fields when agentStructure is present", async () => {
    const { createAgentManagementModule } = await import("../index");

    const agentStructure = {
      triggerPhrases: ["competitive analysis", "market research"],
      steps: "1. Identify key players\n2. Analyze positioning",
      outputExample: "Comparison matrix with recommendations",
      inputExamples: ["Who are our competitors?"],
      gotchas: "Don't just list facts",
      contextRequirements: ["pcp:domain_knowledge"],
    };

    const db = buildMockDbWithSession({
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {
        name: "Scout",
        archetype: "researcher",
        systemPrompt: "You are Scout, a Researcher.",
        agentStructure,
      },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const module = createAgentManagementModule(db, mockAgentExecution);
    const { agent } = await module.finalizeInterview("session-1");

    // The agent should have structured fields populated
    expect(agent.triggerPhrases).toEqual(["competitive analysis", "market research"]);
    expect(agent.steps).toBe("1. Identify key players\n2. Analyze positioning");
    expect(agent.outputExample).toBe("Comparison matrix with recommendations");
    expect(agent.inputExamples).toEqual(["Who are our competitors?"]);
    expect(agent.gotchas).toBe("Don't just list facts");
    expect(agent.contextRequirements).toEqual(["pcp:domain_knowledge"]);
  });

  it("saves empty structured fields when agentStructure is absent", async () => {
    const { createAgentManagementModule } = await import("../index");

    const db = buildMockDbWithSession({
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {
        name: "Scout",
        archetype: "researcher",
        systemPrompt: "You are Scout, a Researcher.",
        // No agentStructure
      },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const module = createAgentManagementModule(db, mockAgentExecution);
    const { agent } = await module.finalizeInterview("session-1");

    // Falls back to empty defaults for all structured fields
    expect(agent.triggerPhrases).toEqual([]);
    expect(agent.steps).toBe('');
    expect(agent.outputExample).toBe('');
    expect(agent.inputExamples).toEqual([]);
    expect(agent.gotchas).toBe('');
    expect(agent.contextRequirements).toEqual([]);
  });
});

/** Build a minimal DB mock for sendInterviewMessage tests */
function buildSessionDb(session: Record<string, unknown>): Database {
  return {
    from: (table: string) => {
      if (table === "interview_sessions") {
        return {
          select: (_cols?: string) => ({
            eq: (_col: string, _val: string) => ({
              single: async () => ({ data: session, error: null }),
            }),
          }),
          update: (_data: Record<string, unknown>) => ({
            eq: (_col: string, _val: string) => Promise.resolve({ data: null, error: null }),
          }),
        };
      }
      if (table === "agents") {
        return {
          select: (_cols?: string) => ({
            eq: (_col: string, _val: string) => ({ data: [], error: null }),
          }),
        };
      }
      if (table === "users") {
        return {
          select: (_cols?: string) => ({
            eq: (_col: string, _val: string) => ({
              single: async () => ({ data: { context: {} }, error: null }),
            }),
          }),
          update: (_data: Record<string, unknown>) => ({
            eq: (_col: string, _val: string) => Promise.resolve({ data: null, error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as Database;
}

/** Build an agentExecution mock that yields specific tool_call chunks */
function createToolCallMockExecution(toolCalls: Array<{ field: string; value: unknown }>): AgentExecutionModule {
  return {
    executeAgent: async () => ({ content: "", inputTokens: 0, outputTokens: 0 }),
    streamAgent: async function* () {
      for (const call of toolCalls) {
        yield { type: "tool_call" as const, name: "extract_data", input: { field: call.field, value: call.value } };
      }
    },
  };
}

describe("sendInterviewMessage — agentStructure extraction", () => {
  it("processes agentStructure tool call and yields extraction event", async () => {
    const agentStructureValue = {
      triggerPhrases: ["market analysis"],
      steps: "1. Research\n2. Synthesize",
      outputExample: "A brief summary",
      inputExamples: ["Analyze the market"],
      gotchas: "Don't fabricate data",
      contextRequirements: [],
    };

    const session = {
      id: "session-abc",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {},
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "agentStructure", value: agentStructureValue },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const events: Array<{ type: string; field?: string; value?: unknown }> = [];
    for await (const event of module.sendInterviewMessage("session-abc", "finalize it")) {
      events.push(event as { type: string; field?: string; value?: unknown });
    }

    const extractionEvent = events.find(
      (e) => e.type === "extraction" && e.field === "agentStructure",
    );
    expect(extractionEvent).toBeDefined();
    const structure = validateAgentStructure(extractionEvent?.value);
    expect(structure?.triggerPhrases).toEqual(["market analysis"]);
    expect(structure?.steps).toBe("1. Research\n2. Synthesize");
    expect(structure?.gotchas).toBe("Don't fabricate data");
  });
});

// ── Team Lead Interview Tests ──────────────────────────────────────────────

describe("buildTeamLeadInterviewPrompt", () => {
  it("returns a non-empty string", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(100);
  });

  it("contains extraction markers for all PCP sections", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();

    expect(prompt).toContain("identity");
    expect(prompt).toContain("communication_style");
    // goals_and_priorities intentionally removed — too broad for cold-start, populated via Phase 7 memory
    expect(prompt).toContain("preferences_and_constraints");
  });

  it("instructs the LLM to extract name and systemPrompt via extract_data tool", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();

    // New format: tool-based, uses field names as descriptors
    expect(prompt).toContain("name");
    expect(prompt).toContain("systemPrompt");
    expect(prompt).toContain("archetype");
    expect(prompt).toContain("extract_data");
  });

  it("uses contextSection for PCP data (not userContext)", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();

    expect(prompt).toContain("contextSection");
    // The team lead interview still does NOT use userContext for PCP sections
    // (only specialist interview does)
  });

  it("describes the 6-phase flow including the new Working Style beat", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();

    expect(prompt).toContain("Phase 1");
    expect(prompt).toContain("Phase 2");
    expect(prompt).toContain("Phase 3");
    expect(prompt).toContain("Phase 4");
    // Sprint exec-mode-ux: Phase 5 captures the user's execution mode preference.
    expect(prompt).toContain("Phase 5");
    expect(prompt).toContain("Working Style");
  });

  it("instructs auto-finalize at the end", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();

    expect(prompt).toContain("finalizing");
    expect(prompt).toContain("systemPrompt");
  });

  // Sprint exec-mode-ux: the team-lead interview asks the user to choose
  // between review-each-step (interactive) and let-them-run-together (auto).
  // The prompt must surface the question + map ambiguous answers to the
  // load-bearing default so silent flips to auto can't happen.
  it("includes the executionPreference extraction field with auto/interactive enum", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();
    expect(prompt).toContain("executionPreference");
    expect(prompt).toContain('"auto"');
    expect(prompt).toContain('"interactive"');
  });

  it("phrases the working-style question in plain English (review vs run-together)", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();
    expect(prompt).toContain("review each specialist");
    expect(prompt).toContain("let them run together");
  });

  it("instructs ambiguous answers to default to interactive (don't silently flip to auto)", async () => {
    const { buildTeamLeadInterviewPrompt } = await import("../interview-prompt");
    const prompt = buildTeamLeadInterviewPrompt();
    // Combined assertion: both halves of the rule must be present in close
    // proximity so the model gets the full instruction in context.
    expect(prompt).toMatch(/Ambiguous answers[\s\S]*"interactive"[\s\S]*load-bearing default/);
  });
});

describe("startInterview — sessionType stored in extracted_data", () => {
  it("stores sessionType: team_lead in extracted_data", async () => {
    let insertedData: Record<string, unknown> | null = null;

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            insert: (data: Record<string, unknown>) => {
              insertedData = data;
              return {
                select: (_cols?: string) => ({
                  single: async () => ({ data: { id: "session-tl-1" }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    const { sessionId } = await module.startInterview("user-1", "team-1", "team_lead");

    expect(sessionId).toBe("session-tl-1");
    expect(insertedData).not.toBeNull();
    const extracted = insertedData!.extracted_data as Record<string, unknown>;
    expect(extracted.sessionType).toBe("team_lead");
  });

  it("defaults sessionType to agent when not specified", async () => {
    let insertedData: Record<string, unknown> | null = null;

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            insert: (data: Record<string, unknown>) => {
              insertedData = data;
              return {
                select: (_cols?: string) => ({
                  single: async () => ({ data: { id: "session-agent-1" }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    await module.startInterview("user-1", "team-1");

    const extracted = insertedData!.extracted_data as Record<string, unknown>;
    expect(extracted.sessionType).toBe("agent");
  });
});

describe("getInterviewSession — sessionType mapped from extracted_data", () => {
  it("returns sessionType: team_lead when stored in extracted_data", async () => {
    const sessionRow = {
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({
                single: async () => ({ data: sessionRow, error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    const session = await module.getInterviewSession("session-1");

    expect(session?.sessionType).toBe("team_lead");
  });

  it("defaults sessionType to agent when not in extracted_data", async () => {
    const sessionRow = {
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {},
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({
                single: async () => ({ data: sessionRow, error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    const session = await module.getInterviewSession("session-1");

    expect(session?.sessionType).toBe("agent");
  });
});

describe("finalizeInterview — is_team_lead set for team_lead sessions", () => {
  it("sets is_team_lead: true when sessionType is team_lead", async () => {
    let insertedAgentData: Record<string, unknown> | null = null;

    const sessionRow = {
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {
        sessionType: "team_lead",
        name: "Alex",
        archetype: "strategist",
        systemPrompt: "You are Alex, the team lead.",
      },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({
                single: async () => ({ data: sessionRow, error: null }),
              }),
            }),
            update: (_data: Record<string, unknown>) => ({
              eq: (_col: string, _val: string) => Promise.resolve({ data: null, error: null }),
            }),
          };
        }
        if (table === "agents") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({ data: [], error: null }),
            }),
            insert: (data: Record<string, unknown>) => {
              insertedAgentData = data;
              return {
                select: (_cols?: string) => ({
                  single: async () => ({ data: { ...data, id: "agent-tl-1" }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    const { agent } = await module.finalizeInterview("session-1");

    expect(agent.isTeamLead).toBe(true);
    expect(agent.name).toBe("Alex");
    expect(insertedAgentData).not.toBeNull();
    expect(insertedAgentData!.is_team_lead).toBe(true);
    expect(insertedAgentData!.role).toBe("Team Lead");
  });

  it("does not set is_team_lead for regular agent sessions", async () => {
    let insertedAgentData: Record<string, unknown> | null = null;

    const sessionRow = {
      id: "session-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: {
        // No sessionType → defaults to "agent"
        name: "Scout",
        archetype: "researcher",
        systemPrompt: "You are Scout, a Researcher.",
      },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = {
      from: (table: string) => {
        if (table === "interview_sessions") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({
                single: async () => ({ data: sessionRow, error: null }),
              }),
            }),
            update: (_data: Record<string, unknown>) => ({
              eq: (_col: string, _val: string) => Promise.resolve({ data: null, error: null }),
            }),
          };
        }
        if (table === "agents") {
          return {
            select: (_cols?: string) => ({
              eq: (_col: string, _val: string) => ({ data: [], error: null }),
            }),
            insert: (data: Record<string, unknown>) => {
              insertedAgentData = data;
              return {
                select: (_cols?: string) => ({
                  single: async () => ({ data: { ...data, id: "agent-1" }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    } as unknown as Database;

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, mockAgentExecution);
    const { agent } = await module.finalizeInterview("session-1");

    expect(agent.isTeamLead).toBe(false);
    expect(insertedAgentData!.is_team_lead).toBe(false);
  });
});

describe("sendInterviewMessage — team_lead session uses buildTeamLeadInterviewPrompt", () => {
  it("yields context_section_update events for contextSection tool calls", async () => {
    const session = {
      id: "session-tl",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "name", value: "Alex" },
      { field: "contextSection", value: { section: "identity", content: "Works in marketing consulting." } },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const events: Array<Record<string, unknown>> = [];
    for await (const event of module.sendInterviewMessage("session-tl", "Hi there")) {
      events.push(event as Record<string, unknown>);
    }

    const sectionEvent = events.find((e) => e.type === "context_section_update");
    expect(sectionEvent).toBeDefined();
    expect(sectionEvent?.section).toBe("identity");
    expect(sectionEvent?.content).toBe("Works in marketing consulting.");

    const nameEvent = events.find((e) => e.type === "extraction" && e.field === "name");
    expect(nameEvent).toBeDefined();
    expect(nameEvent?.value).toBe("Alex");
  });

  // Sprint exec-mode-ux: when the team-lead interview extracts the user's
  // chosen execution mode, the module emits a typed user_preference_update
  // event so the API route can persist via userModule (Layer 2 isolation).
  it("emits a user_preference_update event for executionPreference='auto'", async () => {
    const session = {
      id: "session-tl-em-1",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "executionPreference", value: "auto" },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const events: Array<Record<string, unknown>> = [];
    for await (const event of module.sendInterviewMessage("session-tl-em-1", "Let them run together")) {
      events.push(event as Record<string, unknown>);
    }

    const prefEvent = events.find((e) => e.type === "user_preference_update");
    expect(prefEvent).toBeDefined();
    expect(prefEvent?.key).toBe("executionPreference");
    expect(prefEvent?.value).toBe("auto");
  });

  it("emits user_preference_update for executionPreference='interactive'", async () => {
    const session = {
      id: "session-tl-em-2",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "executionPreference", value: "interactive" },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const events: Array<Record<string, unknown>> = [];
    for await (const event of module.sendInterviewMessage("session-tl-em-2", "I'll review each step")) {
      events.push(event as Record<string, unknown>);
    }

    const prefEvent = events.find((e) => e.type === "user_preference_update");
    expect(prefEvent).toBeDefined();
    expect(prefEvent?.value).toBe("interactive");
  });

  it("normalizes uppercase / whitespace executionPreference values", async () => {
    const session = {
      id: "session-tl-em-3",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "executionPreference", value: "  AUTO  " },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const events: Array<Record<string, unknown>> = [];
    for await (const event of module.sendInterviewMessage("session-tl-em-3", "auto")) {
      events.push(event as Record<string, unknown>);
    }

    const prefEvent = events.find((e) => e.type === "user_preference_update");
    expect(prefEvent?.value).toBe("auto");
  });

  it("drops invalid executionPreference values without crashing the stream", async () => {
    const session = {
      id: "session-tl-em-4",
      user_id: "user-1",
      team_id: "team-1",
      status: "active",
      conversation_history: [],
      extracted_data: { sessionType: "team_lead" },
      resulting_agent_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const db = buildSessionDb(session);
    const agentExec = createToolCallMockExecution([
      { field: "executionPreference", value: "brainstorm" },
      { field: "name", value: "Alex" },
    ]);

    const { createAgentManagementModule } = await import("../index");
    const module = createAgentManagementModule(db, agentExec);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const events: Array<Record<string, unknown>> = [];
    try {
      for await (const event of module.sendInterviewMessage("session-tl-em-4", "test")) {
        events.push(event as Record<string, unknown>);
      }
    } finally {
      warnSpy.mockRestore();
    }

    // No preference event for the bad value — but stream still emits other extractions.
    expect(events.find((e) => e.type === "user_preference_update")).toBeUndefined();
    expect(events.find((e) => e.type === "extraction" && e.field === "name")?.value).toBe("Alex");
  });
});
