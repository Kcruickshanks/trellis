/**
 * Shared types + assertion helpers for the routing eval framework (Tier 0.6).
 *
 * Two consumers, two seams:
 *
 * 1. `route-classification.test.ts` (stub mode) — runs on every commit. Loads
 *    each fixture, looks up its recorded stub at `routing-stubs/<id>.json`,
 *    runs `assembleTeamLeadDecision` (catches assembler crashes) +
 *    `parseTeamLeadDecision(stub, validAgentIds)` (catches parser regressions),
 *    asserts the parsed result matches the fixture's expected shape. Fast,
 *    deterministic, no Haiku tokens.
 *
 * 2. `routing-corpus.test.ts` (live mode) — opt-in via `ROUTING_CORPUS=true`
 *    env var. Same fixtures, but issues a real Haiku call instead of replaying
 *    a stub. Catches model-drift + prompt-quality regressions. Currently has
 *    its own inline assertion logic that mirrors `assertFixtureMatch` here —
 *    convergence is a future cleanup, not blocking on this commit.
 *
 * Both seams share the same `routing-corpus.json` fixture set as single source
 * of truth. The stub-mode test skips fixtures that don't have a recorded stub
 * yet, surfacing them as `it.todo` entries for later authoring.
 *
 * Why hand-author stubs vs. record from real Haiku: hand-authored stubs are
 * deterministic by definition (no flake), exercise the full schema surface
 * (so Tier 0.3's slim catches drift), and double as documentation of the
 * desired tool-call shape per fixture. Live mode (routing-corpus.test.ts)
 * is the ground-truth check against actual Haiku behavior — the two layers
 * are complementary.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ChatMessage, ToolCall } from "../../agent-execution/types";
import type { TeamLeadDecisionResult } from "../prompt-assembler";

/**
 * One row of the routing eval fixture set. Sourced from `routing-corpus.json`.
 *
 * Assertion shape supports both strict (`briefIds`, `missingRole`) and
 * permissive (`briefIdsAnyOf`, `missingRoleAnyOf`) checks per fixture, because
 * routing on some inputs has multiple valid routes (e.g., a writing task
 * could go to [writer] or [researcher,writer] depending on team-lead taste).
 *
 * `briefFieldsMustNotMatch` is a regex string. When set, any match across
 * any text field of any brief fails the fixture — used to lock down
 * mirror-framing violations (date-range invention, model-name invention)
 * without coupling to specific brief content.
 */
export interface RoutingFixture {
  id: string;
  message: string;
  history: ChatMessage[];
  activeRunId: string | null;
  expected: {
    route: "direct" | "dispatch";
    missingRole?: string;
    missingRoleAnyOf?: string[];
    briefIds?: string[];
    briefIdsAnyOf?: string[][];
    briefFieldsMustNotMatch?: string;
    notes: string;
  };
}

/**
 * A recorded `team_lead_decision` tool call. Hand-authored or captured by
 * `scripts/record-routing-stub.ts`. Replayed in stub mode — fed straight to
 * `parseTeamLeadDecision` to assert parser shape + fixture-expected match.
 */
export interface RoutingStub {
  /** Always "team_lead_decision" — the tool name parser checks for. */
  name: string;
  /** Tool input — the actual `{route, briefs, kickoffMessage, ...}` payload. */
  input: Record<string, unknown>;
  /**
   * Optional metadata for stubs captured from a real Haiku run. Hand-authored
   * stubs leave these undefined.
   */
  recordedAt?: string;
  recordedAgainst?: string;
  /** Optional human note explaining why this stub was authored this way. */
  note?: string;
}

/**
 * Load all fixtures from the corpus JSON. Single source of truth.
 */
export function loadRoutingFixtures(): RoutingFixture[] {
  const corpusPath = path.join(__dirname, "routing-corpus.json");
  return JSON.parse(fs.readFileSync(corpusPath, "utf-8")) as RoutingFixture[];
}

/**
 * Load the stub for a given fixture id. Returns null when the stub file
 * doesn't exist yet — caller skips that fixture in stub mode.
 */
export function loadRoutingStub(fixtureId: string): RoutingStub | null {
  const stubPath = path.join(
    __dirname,
    "routing-stubs",
    `${fixtureId}.json`,
  );
  if (!fs.existsSync(stubPath)) return null;
  return JSON.parse(fs.readFileSync(stubPath, "utf-8")) as RoutingStub;
}

/**
 * Coerce a `RoutingStub` (the on-disk JSON shape) into the `ToolCall` shape
 * `parseTeamLeadDecision` expects. Same fields, different name (the parser
 * threads tool calls from agent-execution which uses `ToolCall`).
 */
export function stubToToolCall(stub: RoutingStub): ToolCall {
  return { name: stub.name, input: stub.input };
}

/**
 * Apply Q4 Option B assertion (route + agentIds + missingRole; brief content
 * drift permitted). Throws on mismatch with a diagnostic message including
 * the fixture id, expected, and actual.
 *
 * Mirrors the inline assertion logic in `routing-corpus.test.ts` so both
 * stub mode and live mode use the same correctness contract. Convergence
 * (refactor live test to call this) is a future cleanup — keeps THIS commit
 * additive-only.
 */
export function assertFixtureMatch(
  fixture: RoutingFixture,
  decision: TeamLeadDecisionResult,
): void {
  // route check (always strict)
  if (decision.route !== fixture.expected.route) {
    throw new Error(
      `[${fixture.id}] route mismatch: expected=${fixture.expected.route} got=${decision.route} ` +
        `(briefs=[${decision.briefs.map((b) => b.agentId).join(",")}], ` +
        `missingRole=${decision.missingRole ?? "none"})`,
    );
  }

  // missingRole check — strict or anyOf
  if (fixture.expected.missingRole) {
    const expected =
      fixture.expected.missingRole === "none" ? undefined : fixture.expected.missingRole;
    if (decision.missingRole !== expected) {
      throw new Error(
        `[${fixture.id}] missingRole mismatch: expected=${expected ?? "none"} got=${decision.missingRole ?? "none"}`,
      );
    }
  } else if (fixture.expected.missingRoleAnyOf) {
    const actual = decision.missingRole ?? "none";
    if (!fixture.expected.missingRoleAnyOf.includes(actual)) {
      throw new Error(
        `[${fixture.id}] missingRole mismatch: expected one of [${fixture.expected.missingRoleAnyOf.join(",")}] got=${actual}`,
      );
    }
  }

  // briefIds check — strict or anyOf
  const actualIds = decision.briefs.map((b) => b.agentId).sort();
  if (fixture.expected.briefIds) {
    const expectedIds = [...fixture.expected.briefIds].sort();
    const eq =
      actualIds.length === expectedIds.length &&
      actualIds.every((id, i) => id === expectedIds[i]);
    if (!eq) {
      throw new Error(
        `[${fixture.id}] briefIds mismatch: expected=[${expectedIds.join(",")}] got=[${actualIds.join(",")}]`,
      );
    }
  } else if (fixture.expected.briefIdsAnyOf) {
    const matched = fixture.expected.briefIdsAnyOf.some((accepted) => {
      const sortedAccepted = [...accepted].sort();
      return (
        actualIds.length === sortedAccepted.length &&
        actualIds.every((id, i) => id === sortedAccepted[i])
      );
    });
    if (!matched) {
      const sets = fixture.expected.briefIdsAnyOf
        .map((s) => `[${s.join(",")}]`)
        .join(", ");
      throw new Error(
        `[${fixture.id}] briefIds mismatch: expected one of ${sets} got=[${actualIds.join(",")}]`,
      );
    }
  }

  // brief field regex check (mirror-framing locks)
  if (fixture.expected.briefFieldsMustNotMatch) {
    const pattern = new RegExp(fixture.expected.briefFieldsMustNotMatch, "i");
    for (const brief of decision.briefs) {
      const fieldsToScan: Array<[string, string | undefined]> = [
        ["task", brief.task],
        ["focus", brief.focus],
        ["avoidance", brief.avoidance],
        ["relevantContext", brief.relevantContext],
        ["downstreamNote", brief.downstreamNote],
      ];
      for (const [fieldName, value] of fieldsToScan) {
        if (value && pattern.test(value)) {
          throw new Error(
            `[${fixture.id}] brief.${fieldName} for agent ${brief.agentId} ` +
              `contains prohibited pattern ${fixture.expected.briefFieldsMustNotMatch}: ` +
              `${value.slice(0, 200)}`,
          );
        }
      }
    }
  }
}
