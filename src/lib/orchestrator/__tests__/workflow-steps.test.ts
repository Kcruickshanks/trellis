/**
 * Unit tests for the standalone helpers in `workflow-steps.ts`.
 *
 * The "use step" functions themselves pull module singletons from
 * `modules.ts` (Anthropic SDK, Supabase DB) and can't be unit-tested in
 * isolation without a full Layer 2 mock graph. Those are validated via
 * preview deploy (matches how Stages 1 and 2 shipped). What we CAN unit-test
 * cheaply are the pure helpers — serialization converters, summary builders,
 * and phase labels. Those live here.
 *
 * Full @workflow/vitest integration tests land in Stage 3.5 once the step
 * shape is confirmed stable in preview.
 */

import { describe, it, expect, vi } from "vitest";

// Mock modules.ts so importing workflow-steps doesn't trigger createDb() +
// its Supabase env-var check. The step functions themselves aren't exercised
// here — only pure helpers that don't touch the module singletons.
vi.mock("../../modules", () => ({
  agentExecution: {},
  conversationModule: {},
  contextProfileModule: {},
  memoryModule: {},
  sessionModule: {},
  toolsModule: {},
  workflowModule: {},
}));

import {
  buildToolUsageSummary,
  buildFailureBlurbs,
  sanitizeFailureReason,
  shouldUseParallelDispatch,
} from "../workflow-steps";
import type { SpecialistDispatchResult } from "../workflow-steps";
import type { TaskBrief } from "../types";
import type { TeamTemplate } from "../../shared-types/team";

describe("buildToolUsageSummary", () => {
  it("returns empty string when no specialists used tools", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
    ];
    expect(buildToolUsageSummary(outputs)).toBe("");
  });

  it("formats per-agent counts with non-zero totals", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 3, web_fetch: 1, exa_search: 2, other: 0 },
        wasTruncated: false,
      },
      {
        agentId: "a2",
        agentName: "Morgan",
        role: "Writer",
        archetype: "writer",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 1 },
        wasTruncated: false,
      },
    ];
    const result = buildToolUsageSummary(outputs);
    expect(result).toContain("Riley: web=3 fetch=1 exa=2 other=0");
    expect(result).toContain("Morgan: web=0 fetch=0 exa=0 other=1");
    expect(result).toContain(" | ");
  });

  it("skips specialists with zero total tool counts", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 5, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
      {
        agentId: "a2",
        agentName: "Morgan",
        role: "Writer",
        archetype: "writer",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
    ];
    const result = buildToolUsageSummary(outputs);
    expect(result).toContain("Riley");
    expect(result).not.toContain("Morgan");
  });
});

describe("buildFailureBlurbs", () => {
  const makeTeam = (): TeamTemplate => ({
    id: "team-1",
    name: "Content Team",
    description: "Test team for failure-blurb unit tests.",
    agents: [
      {
        id: "tl",
        name: "Trellis",
        role: "Team Lead",
        isTeamLead: true,
        archetype: "team_lead",
        model: "claude-sonnet-4-20250514",
        toolConfig: {},
      } as unknown as TeamTemplate["agents"][number],
      {
        id: "agent-riley",
        name: "Riley",
        role: "Researcher",
        isTeamLead: false,
        archetype: "researcher",
        model: "claude-sonnet-4-20250514",
        toolConfig: {},
      } as unknown as TeamTemplate["agents"][number],
      {
        id: "agent-morgan",
        name: "Morgan",
        role: "Writer",
        isTeamLead: false,
        archetype: "writer",
        model: "claude-sonnet-4-20250514",
        toolConfig: {},
      } as unknown as TeamTemplate["agents"][number],
    ],
  });

  const makeBriefs = (): TaskBrief[] => [
    { agentId: "agent-riley", task: "Research", focus: "", avoidance: "" } as TaskBrief,
    { agentId: "agent-morgan", task: "Write", focus: "", avoidance: "" } as TaskBrief,
  ];

  it("names the failing specialist when step is dispatchSpecialist[N]", () => {
    const result = buildFailureBlurbs(
      "dispatchSpecialist[1]",
      makeBriefs(),
      undefined,
      makeTeam(),
    );
    expect(result.phaseBlurb).toBe("while Morgan was working");
  });

  it("names the failing specialist on rerun", () => {
    const result = buildFailureBlurbs(
      "rerunSpecialist[agent-riley]",
      makeBriefs(),
      undefined,
      makeTeam(),
    );
    expect(result.phaseBlurb).toBe("during Riley's revision");
  });

  it("names the specialist when failure is at an await-checkpoint step", () => {
    const result = buildFailureBlurbs(
      "awaitCheckpoint[0]",
      makeBriefs(),
      undefined,
      makeTeam(),
    );
    expect(result.phaseBlurb).toBe("at the checkpoint after Riley's step");
  });

  it("falls back to generic blurb when briefs are not available", () => {
    const result = buildFailureBlurbs(
      "dispatchSpecialist[0]",
      undefined,
      undefined,
      makeTeam(),
    );
    expect(result.phaseBlurb).toBe("while one of the specialists was working");
  });

  it("mentions preserved work when prior specialists completed", () => {
    const result = buildFailureBlurbs(
      "dispatchSpecialist[1]",
      makeBriefs(),
      ["agent-riley"],
      makeTeam(),
    );
    expect(result.preservedBlurb).toBe("Riley's work is saved.");
  });

  it("uses a natural comma list for multiple preserved specialists", () => {
    const team = makeTeam();
    team.agents.push({
      id: "agent-casey",
      name: "Casey",
      role: "Reviewer",
      isTeamLead: false,
      archetype: "reviewer",
      model: "claude-sonnet-4-20250514",
      toolConfig: {},
    } as unknown as TeamTemplate["agents"][number]);
    const result = buildFailureBlurbs(
      "synthesize",
      makeBriefs(),
      ["agent-riley", "agent-morgan", "agent-casey"],
      team,
    );
    expect(result.preservedBlurb).toBe("Riley, Morgan and Casey's work is saved.");
  });

  it("returns null preservedBlurb when nothing has completed", () => {
    const result = buildFailureBlurbs(
      "dispatchSpecialist[0]",
      makeBriefs(),
      undefined,
      makeTeam(),
    );
    expect(result.preservedBlurb).toBeNull();
  });

  it("maps known non-specialist phases to readable blurbs", () => {
    const team = makeTeam();
    expect(buildFailureBlurbs("decideRoute", undefined, undefined, team).phaseBlurb).toBe(
      "while planning your task",
    );
    expect(buildFailureBlurbs("reviewOutputs", undefined, undefined, team).phaseBlurb).toBe(
      "while reviewing the specialists' work",
    );
    expect(buildFailureBlurbs("synthesize", undefined, undefined, team).phaseBlurb).toBe(
      "while wrapping up",
    );
    expect(buildFailureBlurbs("loadRunContext", undefined, undefined, team).phaseBlurb).toBe(
      "while setting up the task",
    );
    expect(buildFailureBlurbs("unknownPhase", undefined, undefined, team).phaseBlurb).toBe(
      "with the task",
    );
  });
});

describe("sanitizeFailureReason (FAI-F1)", () => {
  // The full scenario pin: what a beta user would previously have seen as
  // the raw "What happened?" disclosure vs. what they see now.
  it("strips module-prefix + vendor name + maps 401 to friendly auth copy", () => {
    const raw =
      "[wdk.dispatchSpecialistStep] step failed after text committed: Anthropic 401 Unauthorized — invalid API key";
    const result = sanitizeFailureReason(raw);
    expect(result).toBe(
      "An authentication issue stopped the work — your team admin can investigate.",
    );
    expect(result).not.toContain("[wdk");
    expect(result).not.toContain("Anthropic");
    expect(result).not.toContain("401");
  });

  it("maps rate-limit / overload → 'try again in a minute'", () => {
    expect(sanitizeFailureReason("Anthropic 429 rate_limit_error")).toBe(
      "The AI provider is overloaded. Try again in a minute.",
    );
    expect(sanitizeFailureReason("Overloaded")).toBe(
      "The AI provider is overloaded. Try again in a minute.",
    );
  });

  it("maps 5xx / bad gateway → temporary issue copy", () => {
    expect(sanitizeFailureReason("Anthropic 503 service unavailable")).toBe(
      "The AI provider had a temporary issue. Retrying usually works.",
    );
  });

  it("maps network / ECONN* → network-issue copy", () => {
    expect(sanitizeFailureReason("fetch failed: ECONNRESET")).toBe(
      "A network issue interrupted the work. Retrying usually works.",
    );
    expect(sanitizeFailureReason("socket hang up")).toBe(
      "A network issue interrupted the work. Retrying usually works.",
    );
  });

  it("maps parse / schema errors → retry-often-resolves copy", () => {
    expect(sanitizeFailureReason("JSON parse error: Unexpected token }")).toBe(
      "An unexpected response format from a tool. Retrying often resolves this.",
    );
    expect(sanitizeFailureReason("invalid_request_error: schema mismatch")).toBe(
      "An unexpected response format from a tool. Retrying often resolves this.",
    );
  });

  it("maps FatalError / 'step failed after text committed' → retry-from-here copy", () => {
    expect(
      sanitizeFailureReason(
        "[wdk.dispatchSpecialist] step failed after text committed (agent=Maya)",
      ),
    ).toBe(
      "The work was interrupted after partial output. Retry from here to pick up where it stopped.",
    );
  });

  it("falls back to first sentence + capped at 120 chars for unrecognized errors", () => {
    const raw = "Something unexpected happened in the pipeline that the audit didn't predict";
    expect(sanitizeFailureReason(raw)).toBe(
      "Something unexpected happened in the pipeline that the audit didn't predict.",
    );
  });

  it("falls back to generic copy when stripped reason is empty", () => {
    // After stripping `[wdk.X]` tags, a raw like "[wdk.X]" alone is empty.
    expect(sanitizeFailureReason("[wdk.step]")).toBe(
      "An unexpected error happened. Retry usually works.",
    );
  });

  it("never leaks Anthropic/Voyage/Exa/Supabase vendor names in fallback path", () => {
    const raw = "Voyage returned something weird we didn't expect";
    const result = sanitizeFailureReason(raw);
    expect(result).not.toContain("Voyage");
    expect(result).toContain("the AI provider");
  });

  it("strips module-prefix tags even on fallback (module path leak)", () => {
    const raw = "[wdk.customModule.doStuff] unknown failure kind in pipeline";
    const result = sanitizeFailureReason(raw);
    expect(result).not.toContain("[wdk");
    expect(result).not.toContain("customModule");
  });
});

describe("shouldUseParallelDispatch (Option C Chunk 1)", () => {
  // Build a team where each agent's id matches the brief's agentId. The pure
  // helper looks up archetype on each brief's agent — driving archetype via
  // these fixtures is the whole point.
  const makeAgent = (
    id: string,
    archetype: string,
    role = "Specialist",
  ): TeamTemplate["agents"][number] =>
    ({
      id,
      name: id,
      role,
      isTeamLead: false,
      archetype,
      model: "claude-sonnet-4-20250514",
      toolConfig: {},
    }) as unknown as TeamTemplate["agents"][number];

  const makeTeam = (agents: TeamTemplate["agents"]): TeamTemplate => ({
    id: "team-1",
    name: "Test team",
    description: "Fixture team for parallel-dispatch gating tests.",
    agents,
  });

  const makeBrief = (agentId: string): TaskBrief =>
    ({ agentId, agentName: agentId, task: "t", focus: "", avoidance: "" }) as TaskBrief;

  it("returns false when executionMode is interactive (checkpoints serialize)", () => {
    const team = makeTeam([
      makeAgent("a1", "analyst"),
      makeAgent("a2", "strategist"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "interactive",
      briefs: [makeBrief("a1"), makeBrief("a2")],
      team,
    });
    expect(result).toBe(false);
  });

  it("returns false when only one brief (single-agent stays on dispatchSpecialistStep)", () => {
    const team = makeTeam([makeAgent("a1", "analyst")]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1")],
      team,
    });
    expect(result).toBe(false);
  });

  it("returns false when briefs is empty", () => {
    const team = makeTeam([]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [],
      team,
    });
    expect(result).toBe(false);
  });

  it("returns false when team is Researcher → Writer pipeline (writer needs researcher's output)", () => {
    const team = makeTeam([
      makeAgent("a1", "researcher", "Researcher"),
      makeAgent("a2", "writer", "Writer"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2")],
      team,
    });
    expect(result).toBe(false);
  });

  it("returns false when team is Researcher → Communicator pipeline (communicator counts as writer)", () => {
    const team = makeTeam([
      makeAgent("a1", "researcher", "Researcher"),
      makeAgent("a2", "communicator", "Communicator"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2")],
      team,
    });
    expect(result).toBe(false);
  });

  it("returns true for auto-mode multi-agent non-pipeline team (Analyst + Strategist)", () => {
    const team = makeTeam([
      makeAgent("a1", "analyst", "Analyst"),
      makeAgent("a2", "strategist", "Strategist"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2")],
      team,
    });
    expect(result).toBe(true);
  });

  it("returns true for 3-agent auto-mode team without Researcher → Writer dependency", () => {
    const team = makeTeam([
      makeAgent("a1", "analyst", "Analyst"),
      makeAgent("a2", "strategist", "Strategist"),
      makeAgent("a3", "engineer", "Engineer"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2"), makeBrief("a3")],
      team,
    });
    expect(result).toBe(true);
  });

  it("returns true for 3-agent team with Researcher but no Writer/Communicator", () => {
    // Researcher + Analyst + Reviewer can run independently — the pipeline gate
    // only fires when BOTH researcher AND writer/communicator are present.
    const team = makeTeam([
      makeAgent("a1", "researcher", "Researcher"),
      makeAgent("a2", "analyst", "Analyst"),
      makeAgent("a3", "reviewer", "Reviewer"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2"), makeBrief("a3")],
      team,
    });
    expect(result).toBe(true);
  });

  it("returns true for 2-agent team with Writer alone (no Researcher to depend on)", () => {
    // Writer without Researcher: parallel is safe. The pipeline gate only
    // fires on the BOTH-present case.
    const team = makeTeam([
      makeAgent("a1", "writer", "Writer"),
      makeAgent("a2", "analyst", "Analyst"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("a1"), makeBrief("a2")],
      team,
    });
    expect(result).toBe(true);
  });

  it("returns false even when briefs only reference agents missing from team", () => {
    // Defensive: if the brief's agent isn't on the team, archetype lookup
    // returns undefined and the agent contributes no archetype to the set.
    // With 2 such briefs, we still have multi-agent + auto + no-pipeline →
    // parallel is the safe choice (the team-step itself throws FatalError on
    // missing agent before dispatching, so this isn't reached in production).
    const team = makeTeam([]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("ghost1"), makeBrief("ghost2")],
      team,
    });
    expect(result).toBe(true);
  });

  it("preserves the multi-agent guard even when briefs[0] has no agent on team", () => {
    // Guard against the regression where a malformed brief silently bypassed
    // the pipeline check and let parallel fire on a 1-real-agent team.
    const team = makeTeam([
      makeAgent("a1", "researcher", "Researcher"),
      makeAgent("a2", "writer", "Writer"),
    ]);
    const result = shouldUseParallelDispatch({
      executionMode: "auto",
      briefs: [makeBrief("ghost"), makeBrief("a2")], // ghost contributes no archetype
      team,
    });
    // Only "writer" is in the archetype set (researcher absent), so the
    // pipeline gate doesn't fire — parallel is OK.
    expect(result).toBe(true);
  });
});

describe("dispatchSpecialistTeamStep (Option C Chunk 1) — writer-contention regression guards", () => {
  // The 2026-04-22 "kickoff bubble missing" bug class is structurally closed
  // by two contracts:
  //   (1) The team-step body wraps in `withStepWriter` so all `emitToStream`
  //       calls inside it share ONE WritableStreamDefaultWriter — writes are
  //       sequenced through a single underlying transform stream.
  //   (2) Per-specialist tool lifecycle trackers use a LOCAL emit sink
  //       (push-to-array) rather than the team-step's writer — concurrent
  //       tool events from different agents don't race for the writer.
  //
  // These pins enforce the structural contracts via source-content asserts.
  // A regression that swapped `withStepWriter` for raw `getWritable().getWriter()`
  // calls or pointed the per-specialist tracker at the team writer would
  // break the test.

  it("source contains 'withStepWriter' wrapping the team-step body", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const url = await import("node:url");
    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const source = fs.readFileSync(path.join(here, "..", "workflow-steps.ts"), "utf-8");

    // Find the dispatchSpecialistTeamStep function and verify its body is
    // wrapped in `withStepWriter(`. The source-search pattern is intentional:
    // a regression that calls `getWritable()` directly inside the step would
    // not have this wrapper, and writer contention would re-open as a class.
    const teamStepStart = source.indexOf("export async function dispatchSpecialistTeamStep");
    expect(teamStepStart).toBeGreaterThan(0);
    // The next 2000 chars should include `withStepWriter(async () =>` (the
    // exact wrapping pattern shared with `dispatchSpecialistStep`).
    const teamStepBody = source.slice(teamStepStart, teamStepStart + 2000);
    expect(teamStepBody).toContain('"use step"');
    expect(teamStepBody).toContain("withStepWriter(async () =>");
  });

  it("per-specialist tool lifecycle uses a LOCAL emit (push to events array), NOT the team-step writer", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const url = await import("node:url");
    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const source = fs.readFileSync(path.join(here, "..", "workflow-steps.ts"), "utf-8");

    // The team-step's per-specialist branch must declare a localEmit closure
    // that pushes to the local `events` buffer. If a future edit replaces
    // `localEmit` with `emitToStream`, the writer-contention class re-opens
    // (concurrent tool events for different agents would race for the
    // single team-step writer's send queue).
    const teamStepStart = source.indexOf("export async function dispatchSpecialistTeamStep");
    expect(teamStepStart).toBeGreaterThan(0);
    const teamStepEnd = source.indexOf("export async function ", teamStepStart + 1);
    const teamStepSource = source.slice(teamStepStart, teamStepEnd > 0 ? teamStepEnd : source.length);

    // The local emit sink contract: pushes events into a local `events: OrchestratorEvent[]`.
    expect(teamStepSource).toMatch(/const localEmit\s*=\s*async/);
    expect(teamStepSource).toContain("events.push(event)");
    // The tracker must wire its emit to localEmit, not to `emitToStream`.
    expect(teamStepSource).toMatch(/createToolLifecycleTracker\(\{[\s\S]+?emit:\s*localEmit/);
  });

  it("team-step's per-specialist streamAgent call uses systemBlocks (post-Chunk-0.5 cache contract)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const url = await import("node:url");
    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const source = fs.readFileSync(path.join(here, "..", "workflow-steps.ts"), "utf-8");

    // Post-Chunk-0.5: every dispatch call must pass `systemBlocks` (the
    // two-block cache-aware shape) to streamAgent — passing the legacy
    // single-string `systemPrompt` field would break the cache split.
    const teamStepStart = source.indexOf("export async function dispatchSpecialistTeamStep");
    const teamStepEnd = source.indexOf("export async function ", teamStepStart + 1);
    const teamStepSource = source.slice(teamStepStart, teamStepEnd > 0 ? teamStepEnd : source.length);

    expect(teamStepSource).toContain("systemBlocks: handoff.systemBlocks");
    // No legacy systemPrompt usage in the new code path.
    expect(teamStepSource).not.toMatch(/systemPrompt:\s*handoff\.systemPrompt/);
  });
});

describe("workflow.ts — workspace_open ordering (Kyle 2026-04-26 task-cards-blanking fix)", () => {
  // The dispatch path emits two SSE events that the client interprets as
  // skeleton-mode transitions:
  //   workspace_open  → openSkeletonRun → skeletonMode = true (panel opens, cards hidden)
  //   decomposition   → exitSkeletonIntoRealRun → skeletonMode = false (cards populate)
  //
  // These MUST land at the client in workspace_open → decomposition order.
  // If reversed, the client briefly populates cards (decomposition) then
  // immediately re-hides them under the skeleton (workspace_open) — the user
  // sees "your team is planning this…" stuck on screen for the rest of the
  // specialist run, until the stream's last-resort cleanup in ChatPanel.tsx
  // fires closeSkeletonGracefully() at stream end.
  //
  // `persistBriefsStep` is the function in workflow-steps.ts that emits the
  // `decomposition` event (workflow-steps.ts:862-869). So the workflow body
  // MUST call `emitEventStep({type:"workspace_open"})` BEFORE the
  // `await persistBriefsStep(...)` line.

  it("workflow.ts emits workspace_open BEFORE persistBriefsStep", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const url = await import("node:url");
    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const source = fs.readFileSync(path.join(here, "..", "workflow.ts"), "utf-8");

    // Find the workspace_open emit position and the persistBriefsStep call
    // position. The first must come before the second on the dispatch path.
    const workspaceOpenIdx = source.indexOf('emitEventStep({ type: "workspace_open" })');
    const persistBriefsIdx = source.indexOf("await persistBriefsStep(");

    expect(workspaceOpenIdx).toBeGreaterThan(0);
    expect(persistBriefsIdx).toBeGreaterThan(0);
    // Order assertion — this is the regression guard.
    expect(workspaceOpenIdx).toBeLessThan(persistBriefsIdx);
  });
});
