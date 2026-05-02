/**
 * Stub-mode route classification eval (Tier 0.6).
 *
 * Runs on every commit. Loads each fixture from `routing-corpus.json`, looks
 * up its recorded stub at `routing-stubs/<id>.json`, runs the full
 * `assembleTeamLeadDecision` + `parseTeamLeadDecision` cycle against the
 * stub, and asserts the parsed result matches the fixture's expected shape.
 *
 * Fast (sub-millisecond per fixture), deterministic, $0 — no Haiku call.
 *
 * Catches:
 *   - parser regressions (`parseTeamLeadDecision` breaks on stub shape)
 *   - assembler crashes (input shape changes break `assembleTeamLeadDecision`)
 *   - fixture/expected drift (we change a fixture's expected outcome but
 *     forget to update stubs, or vice versa — surfaces as a clean failure)
 *   - schema slim regressions: when Tier 0.3 trims the tool output schema,
 *     stubs with extra fields must still parse (parser tolerance) and
 *     stubs with the slimmed field-set must still pass assertions
 *
 * Does NOT catch:
 *   - prompt regressions (whether Haiku still classifies correctly when
 *     we change `assembleTeamLeadDecision`'s system prompt) — that's the
 *     job of `routing-corpus.test.ts` (live mode, opt-in via ROUTING_CORPUS=true)
 *   - model drift across Haiku versions — same, live mode covers that
 *
 * Stubs that don't exist yet are surfaced as `it.todo` entries so the gap
 * is visible in test output. Author a stub or run `scripts/record-routing-stub.ts`
 * to add coverage.
 */

import { describe, it, expect } from "vitest";
import {
  assembleTeamLeadDecision,
  parseTeamLeadDecision,
} from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import {
  loadRoutingFixtures,
  loadRoutingStub,
  stubToToolCall,
  assertFixtureMatch,
} from "./route-replay-helpers";

describe("orchestrator — route classification stub-mode replay (Tier 0.6)", () => {
  const fixtures = loadRoutingFixtures();
  const specialists = contentTeam.agents.filter((a) => !a.isTeamLead);
  const validAgentIds = specialists.map((s) => s.id);

  for (const fixture of fixtures) {
    const stub = loadRoutingStub(fixture.id);

    if (!stub) {
      // Surface the gap as a todo so the missing stub is visible. Doesn't
      // fail the suite — encourages stub authoring without blocking commits.
      it.todo(`${fixture.id}: no stub yet — author one in routing-stubs/`);
      continue;
    }

    it(`${fixture.id}: ${fixture.message.slice(0, 60)}${fixture.message.length > 60 ? "…" : ""}`, () => {
      // Step 1 — assembler must build cleanly for this fixture's input shape.
      // Catches regressions where input shape (history, activeRunId, etc.)
      // breaks `assembleTeamLeadDecision`.
      const envelope = assembleTeamLeadDecision(
        directAnswerPrompt,
        fixture.message,
        fixture.history,
        specialists,
        "", // memoryBlock — empty in stub mode (Haiku not called)
        undefined, // contextSections — unset in stub mode
        fixture.activeRunId
          ? `\n\n## Workspace Context (User Is Viewing This Run)\nThe user is viewing a prior run. Reference it when answering "this", "that", "the blog post" etc.`
          : null,
      );
      expect(envelope.tool).toBeDefined();
      expect(envelope.toolChoice).toEqual({ type: "tool", name: "team_lead_decision" });

      // Step 2 — parser must accept the recorded stub shape and produce the
      // structured `TeamLeadDecisionResult`. Catches parser regressions.
      const decision = parseTeamLeadDecision(stubToToolCall(stub), validAgentIds);
      expect(decision).not.toBeNull();
      if (!decision) return;

      // Step 3 — parsed decision must match the fixture's expected shape.
      // Throws with a diagnostic message on mismatch.
      assertFixtureMatch(fixture, decision);
    });
  }
});
