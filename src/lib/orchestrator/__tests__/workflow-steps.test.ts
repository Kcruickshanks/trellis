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

import { buildToolUsageSummary, buildFailureBlurbs } from "../workflow-steps";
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
