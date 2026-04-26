/**
 * Haiku validation corpus for the merged team_lead_decision call (commit 7).
 *
 * Gated behind `ROUTING_CORPUS=true` env var so CI skips it by default.
 * Kyle runs it locally with:
 *
 *   ROUTING_CORPUS=true ANTHROPIC_API_KEY=sk-ant-... \
 *     npm test -- routing-corpus
 *
 * The corpus exercises the merged tool against real Haiku (or whatever
 * TRELLIS_ROUTING_MODEL is set to) using ~10 message shapes that stress
 * the routing logic — including the Riley-vs-Morgan canary at entry #04.
 *
 * Passing bar:
 * - 9 of 10 must pass with default Haiku 4.5 to ship to production
 * - If Haiku scores ≤8, set TRELLIS_ROUTING_MODEL=claude-sonnet-4-20250514
 *   and re-run; should be 10/10
 *
 * Cost: ~$0.005 per full Haiku run, ~$0.05 per Sonnet run. Trivial.
 *
 * The runner does NOT exercise the orchestrator end-to-end — it calls
 * assembleTeamLeadDecision + agentExecution.executeAgent directly and
 * asserts on the parsed result shape. This isolates the merged-call
 * decision from the dispatch/streaming/review machinery, so failures
 * point cleanly at the prompt or model.
 */

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { assembleTeamLeadDecision, parseTeamLeadDecision } from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import { createAgentExecutionModule } from "../../agent-execution";
import type { ChatMessage } from "../../agent-execution/types";

interface CorpusEntry {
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
    /**
     * Regex string. Fails if ANY text field across ALL briefs (task, focus,
     * avoidance, relevantContext, downstreamNote) matches. Used to lock down
     * mirror-framing violations — e.g. date-range invention on "current"
     * queries. Matched case-insensitively.
     */
    briefFieldsMustNotMatch?: string;
    notes: string;
  };
}

// Skip the entire suite unless ROUTING_CORPUS=true is set
const RUN_CORPUS = process.env.ROUTING_CORPUS === "true";
const describeIfCorpus = RUN_CORPUS ? describe : describe.skip;

describeIfCorpus("orchestrator — Haiku validation corpus (commit 7)", () => {
  const agentExecution = createAgentExecutionModule();

  const corpusPath = path.join(__dirname, "routing-corpus.json");
  const corpus: CorpusEntry[] = JSON.parse(fs.readFileSync(corpusPath, "utf-8"));

  const specialists = contentTeam.agents.filter((a) => !a.isTeamLead);
  const validIds = specialists.map((s) => s.id);

  // Track pass/fail counts for the summary at the end
  const results: Array<{ id: string; passed: boolean; reason?: string }> = [];

  for (const entry of corpus) {
    it(`${entry.id}: ${entry.message.slice(0, 50)}${entry.message.length > 50 ? "…" : ""}`, async () => {
      const envelope = assembleTeamLeadDecision(
        directAnswerPrompt,
        entry.message,
        entry.history,
        specialists,
        "", // memoryBlock
        undefined, // contextSections
        entry.activeRunId
          ? `\n\n## Workspace Context (User Is Viewing This Run)\nThe user is viewing a prior run. Reference it when answering "this", "that", "the blog post" etc.`
          : null,
      );

      const result = await agentExecution.executeAgent(
        {
          systemBlocks: envelope.systemBlocks,
          model: process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001",
          maxTokens: 2048,
          tools: [envelope.tool],
          toolChoice: envelope.toolChoice,
        },
        envelope.messages,
      );

      const decision = parseTeamLeadDecision(result.toolCalls?.[0], validIds);
      expect(decision).not.toBeNull();
      if (!decision) {
        results.push({ id: entry.id, passed: false, reason: "decision was null" });
        return;
      }

      // Check route
      try {
        expect(decision.route).toBe(entry.expected.route);

        // Check missingRole if specified
        if (entry.expected.missingRole) {
          const expected = entry.expected.missingRole === "none" ? undefined : entry.expected.missingRole;
          expect(decision.missingRole).toBe(expected);
        } else if (entry.expected.missingRoleAnyOf) {
          const actual = decision.missingRole ?? "none";
          expect(entry.expected.missingRoleAnyOf).toContain(actual);
        }

        // Check brief agentIds
        if (entry.expected.briefIds) {
          const actualIds = decision.briefs.map((b) => b.agentId).sort();
          expect(actualIds).toEqual([...entry.expected.briefIds].sort());
        } else if (entry.expected.briefIdsAnyOf) {
          const actualIds = decision.briefs.map((b) => b.agentId).sort();
          const matched = entry.expected.briefIdsAnyOf.some((accepted) => {
            const sortedAccepted = [...accepted].sort();
            return (
              actualIds.length === sortedAccepted.length &&
              actualIds.every((id, i) => id === sortedAccepted[i])
            );
          });
          expect(matched).toBe(true);
        }

        // Mirror-framing regression lock: scan every text field in every
        // brief against the prohibited-pattern regex. Any match = fail.
        if (entry.expected.briefFieldsMustNotMatch) {
          const pattern = new RegExp(entry.expected.briefFieldsMustNotMatch, "i");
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
                  `brief.${fieldName} for agent ${brief.agentId} contains prohibited pattern ${entry.expected.briefFieldsMustNotMatch}: ${value.slice(0, 200)}`,
                );
              }
            }
          }
        }

        results.push({ id: entry.id, passed: true });
      } catch (err) {
        results.push({
          id: entry.id,
          passed: false,
          reason: `route=${decision.route}, briefs=[${decision.briefs.map((b) => b.agentId).join(",")}], missingRole=${decision.missingRole ?? "none"}`,
        });
        throw err;
      }
    }, 30_000); // 30s timeout per call (Haiku usually responds in <1s, Sonnet 1-2s)
  }

  it("summary: ≥9/10 must pass to ship", () => {
    const passed = results.filter((r) => r.passed).length;
    const failed = results.filter((r) => !r.passed);
    console.log(`\n[corpus] ${passed}/${results.length} passed.`);
    if (failed.length > 0) {
      console.log("[corpus] failures:");
      for (const f of failed) console.log(`  - ${f.id}: ${f.reason}`);
    }
    // Pin the bar at 9/10 — case 5 (confirm pattern) is most model-sensitive
    // and may flake. If passed === 10, great. If passed === 9, accept.
    // If passed ≤ 8 on multiple consecutive runs, swap to Sonnet via env var.
    expect(passed).toBeGreaterThanOrEqual(9);
  });
});
