/**
 * Unit tests for `planDispatchWaves` (Chunk 1.5 — DAG dispatch).
 *
 * The planner is a pure function — these pins lock down the behavioral
 * contract. Wave-based dispatch behavior in the workflow body is validated
 * via preview (per workflow-steps.test.ts convention); the source-content
 * pins on `dispatchSpecialistTeamStep` continue to validate the
 * `withStepWriter` / `localEmit` / `systemBlocks` structural contracts.
 */

import { describe, it, expect } from "vitest";

import { planDispatchWaves } from "../dispatch-planner";
import type { TaskBrief } from "../types";

const makeBrief = (agentId: string, dependsOn?: string[]): TaskBrief => ({
  agentId,
  agentName: agentId.toUpperCase(),
  task: `do ${agentId}`,
  focus: "f",
  avoidance: "a",
  ...(dependsOn !== undefined ? { dependsOn } : {}),
});

describe("planDispatchWaves", () => {
  it("returns empty waves on empty briefs", () => {
    const plan = planDispatchWaves([]);
    expect(plan.waves).toEqual([]);
    expect(plan.cycle).toBe(false);
    expect(plan.droppedDependencies).toEqual([]);
  });

  it("returns 1 wave with all briefs when nobody declares dependsOn", () => {
    const briefs = [makeBrief("a"), makeBrief("b"), makeBrief("c")];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(1);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a", "b", "c"]);
    expect(plan.cycle).toBe(false);
    expect(plan.droppedDependencies).toEqual([]);
  });

  it("preserves INPUT ORDER within a wave (stable across replays)", () => {
    // Independent briefs declared in mixed-up order should still emit in the
    // exact order they appeared in the briefs array.
    const briefs = [makeBrief("c"), makeBrief("a"), makeBrief("b")];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["c", "a", "b"]);
  });

  it("returns 1 wave with all briefs when dependsOn is empty array (treated same as omitted)", () => {
    const briefs = [makeBrief("a", []), makeBrief("b", [])];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(1);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a", "b"]);
  });

  it("plans a single chain (a → b → c) into 3 waves of 1 brief each", () => {
    const briefs = [
      makeBrief("a"),
      makeBrief("b", ["a"]),
      makeBrief("c", ["b"]),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(3);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a"]);
    expect(plan.waves[1].map((b) => b.agentId)).toEqual(["b"]);
    expect(plan.waves[2].map((b) => b.agentId)).toEqual(["c"]);
    expect(plan.cycle).toBe(false);
  });

  it("plans two parallel chains (A1 → A2; B1 → B2) into 2 waves: [A1, B1], [A2, B2]", () => {
    const briefs = [
      makeBrief("A1"),
      makeBrief("A2", ["A1"]),
      makeBrief("B1"),
      makeBrief("B2", ["B1"]),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(2);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["A1", "B1"]);
    expect(plan.waves[1].map((b) => b.agentId)).toEqual(["A2", "B2"]);
    expect(plan.cycle).toBe(false);
  });

  it("plans a diamond (A → B; A → C; B+C → D) into 3 waves: [A], [B, C], [D]", () => {
    const briefs = [
      makeBrief("A"),
      makeBrief("B", ["A"]),
      makeBrief("C", ["A"]),
      makeBrief("D", ["B", "C"]),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(3);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["A"]);
    expect(plan.waves[1].map((b) => b.agentId)).toEqual(["B", "C"]);
    expect(plan.waves[2].map((b) => b.agentId)).toEqual(["D"]);
    expect(plan.cycle).toBe(false);
  });

  it("plans the canonical Kyle scenario: 2 researchers + 1 writer with dependencies on both", () => {
    // Maya (researcher) + Riley (researcher) both run wave 0. Casey waits on
    // both, runs wave 1.
    const briefs = [
      makeBrief("maya"),
      makeBrief("riley"),
      makeBrief("casey", ["maya", "riley"]),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(2);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["maya", "riley"]);
    expect(plan.waves[1].map((b) => b.agentId)).toEqual(["casey"]);
  });

  it("plans the canonical independent-dispatch scenario: 3 specialists, no deps → 1 wave", () => {
    // The bug case from Kyle's preview-test of PR #20 — Maya, Alex, Jordan
    // all working on different topics in parallel.
    const briefs = [
      makeBrief("maya"),
      makeBrief("alex"),
      makeBrief("jordan"),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(1);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["maya", "alex", "jordan"]);
  });

  it("plans the canonical pipeline scenario: Researcher → Writer → 2 waves", () => {
    const briefs = [
      makeBrief("researcher"),
      makeBrief("writer", ["researcher"]),
    ];
    const plan = planDispatchWaves(briefs);
    expect(plan.waves).toHaveLength(2);
    expect(plan.waves[0].map((b) => b.agentId)).toEqual(["researcher"]);
    expect(plan.waves[1].map((b) => b.agentId)).toEqual(["writer"]);
  });

  describe("cycle handling", () => {
    it("detects a 2-node cycle (A → B → A) and falls back to per-brief sequential", () => {
      const briefs = [
        makeBrief("A", ["B"]),
        makeBrief("B", ["A"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.cycle).toBe(true);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["A"]);
      expect(plan.waves[1].map((b) => b.agentId)).toEqual(["B"]);
    });

    it("detects a 3-node cycle (A → B → C → A) and falls back to per-brief sequential", () => {
      const briefs = [
        makeBrief("A", ["C"]),
        makeBrief("B", ["A"]),
        makeBrief("C", ["B"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.cycle).toBe(true);
      expect(plan.waves).toHaveLength(3);
      expect(plan.waves.map((w) => w[0].agentId)).toEqual(["A", "B", "C"]);
    });

    it("detects a partial cycle alongside resolvable nodes — fallback covers ALL briefs in input order", () => {
      // X stands alone (no deps), but A → B → A is a cycle. Kahn's would
      // resolve X then deadlock; we fall back to fully-sequential covering
      // every brief in input order so user gets some output.
      const briefs = [
        makeBrief("X"),
        makeBrief("A", ["B"]),
        makeBrief("B", ["A"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.cycle).toBe(true);
      expect(plan.waves).toHaveLength(3);
      expect(plan.waves.map((w) => w[0].agentId)).toEqual(["X", "A", "B"]);
    });
  });

  describe("stale dependsOn (referencing agentIds not in this dispatch)", () => {
    it("drops a stale dep, runs the brief in wave 0, records the drop", () => {
      const briefs = [
        makeBrief("a", ["nonexistent"]),
        makeBrief("b"),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.waves).toHaveLength(1);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a", "b"]);
      expect(plan.cycle).toBe(false);
      expect(plan.droppedDependencies).toEqual([
        { briefAgentId: "a", missingDep: "nonexistent" },
      ]);
    });

    it("drops MULTIPLE stale deps from the same brief — each tracked separately", () => {
      const briefs = [
        makeBrief("a", ["ghost1", "ghost2"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.droppedDependencies).toEqual([
        { briefAgentId: "a", missingDep: "ghost1" },
        { briefAgentId: "a", missingDep: "ghost2" },
      ]);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a"]);
    });

    it("preserves valid deps when only some are stale", () => {
      // a depends on [b, ghost] — b is real, ghost is dropped. a still
      // waits on b.
      const briefs = [
        makeBrief("b"),
        makeBrief("a", ["b", "ghost"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["b"]);
      expect(plan.waves[1].map((b) => b.agentId)).toEqual(["a"]);
      expect(plan.droppedDependencies).toEqual([
        { briefAgentId: "a", missingDep: "ghost" },
      ]);
    });
  });

  describe("duplicate agentIds (defensive — parser dedupes upstream)", () => {
    // The parser (`parseTeamLeadDecision`) dedupes duplicate agentIds before
    // they reach the planner. These pins ensure the planner stays correct
    // even if the parser-side contract is bypassed (e.g., test fixtures or a
    // future programmatic API). Without index-based placement tracking, the
    // termination invariant `placed.size < briefs.length` would break with
    // duplicate agentIds and silently fall into the cycle fallback.

    it("two same-agentId briefs with no deps stay in ONE wave (no cycle fallback)", () => {
      // The exact regression Kyle hit on 2026-04-26 with
      // "Maya alpacas / Maya llamas / Alex compare". Pre-fix, this triggered
      // the cycle fallback because `placed` (agentId-keyed Set) capped at
      // size=1 ("maya") even though 2 briefs had been placed → loop kept
      // running with no resolvable nodes → cycle=true → per-brief sequential.
      const briefs = [
        makeBrief("maya"),
        makeBrief("maya"),
        makeBrief("alex", ["maya"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.cycle).toBe(false);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0]).toHaveLength(2);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["maya", "maya"]);
      expect(plan.waves[1].map((b) => b.agentId)).toEqual(["alex"]);
    });

    it("downstream brief with deps on a duplicate-agentId still resolves correctly", () => {
      // Alex depends on "maya" — the dep should be satisfied as soon as ANY
      // brief with agentId=maya completes (which happens at end of wave 0).
      const briefs = [
        makeBrief("maya"),
        makeBrief("maya"),
        makeBrief("maya"),
        makeBrief("alex", ["maya"]),
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.cycle).toBe(false);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0]).toHaveLength(3); // all three Mayas
      expect(plan.waves[1].map((b) => b.agentId)).toEqual(["alex"]);
    });
  });

  describe("defensive parser-shape filters", () => {
    // The parser (`parseTeamLeadDecision`) drops self-refs + non-strings
    // before the planner sees them. These pins guarantee the planner is
    // robust to a caller that bypasses the parser (a future programmatic
    // API or test fixture).

    it("ignores a self-reference (defensive — parser already drops these)", () => {
      const briefs = [makeBrief("a", ["a"])];
      const plan = planDispatchWaves(briefs);
      expect(plan.waves).toHaveLength(1);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a"]);
      expect(plan.cycle).toBe(false);
      // Self-ref is dropped silently — not recorded as a missingDep (the
      // agentId IS in the dispatch, after all).
      expect(plan.droppedDependencies).toEqual([]);
    });

    it("ignores non-string entries in dependsOn (defensive)", () => {
      const briefs = [
        makeBrief("a"),
        // Forced through `as any` — the parser strips non-strings, but the
        // planner has its own filter as a backstop.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        { ...makeBrief("b"), dependsOn: ["a", 42 as any, null as any] },
      ];
      const plan = planDispatchWaves(briefs);
      expect(plan.waves).toHaveLength(2);
      expect(plan.waves[0].map((b) => b.agentId)).toEqual(["a"]);
      expect(plan.waves[1].map((b) => b.agentId)).toEqual(["b"]);
    });
  });
});
