/**
 * Regression pins for the 2026-04-21 workflow audit sprint.
 *
 * Three of the five fix commits ship at the workflow-module DB layer and
 * are therefore directly testable here:
 *   - Commit 2 (tool_activity lifecycle): addToolActivity returns the new
 *     row id; markToolActivityDone / markToolActivityFailed stamp status +
 *     completed_at + reason/preview.
 *   - Commit 4 (downstream reset on retry): a second createSpecialistOutput
 *     UPSERT onto the same (run, agent, revision) clears attached
 *     workflow_tool_activities and workflow_source_urls rows so retries
 *     and revisions start with a clean slate.
 *
 * The other two fixes (Commit 1 single-agent kickoff; Commit 3 silent-catch
 * tightening; Commit 5 checkpoint 409 split) exercise workflow.ts /
 * workflow-steps.ts logic that requires a full "use step" harness — those
 * land in the Stage 3.5 @workflow/vitest integration tests.
 */

import { describe, it, expect } from "vitest";
import { createWorkflowModule } from "../index";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { SpecialistOutput } from "../types";

const runId = "run-audit";
const agentId = "00000000-0000-0000-0000-000000000001";

function baseOutput(overrides: Partial<SpecialistOutput> = {}): SpecialistOutput {
  return {
    agentId,
    agentName: "Maya",
    role: "Researcher",
    archetype: "researcher",
    type: "text",
    content: "",
    toolActivities: [],
    sourceUrls: [],
    status: "running",
    startedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("audit regression — Commit 2: tool_activity lifecycle", () => {
  it("addToolActivity returns the newly created row's id", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    const activityId = await mod.addToolActivity({
      runId,
      agentId,
      activity: { toolName: "web_search", detail: "searching..." },
    });

    expect(typeof activityId).toBe("string");
    expect(activityId).toBeTruthy();
    // The returned id must match the row that was actually inserted — the
    // step uses this id to later stamp it done/failed. A mismatch would
    // silently leak status='running' rows forever.
    const inserted = normalized.toolActivities.find((t) => t.id === activityId);
    expect(inserted).toBeDefined();
    expect(inserted?.tool_name).toBe("web_search");
    expect(inserted?.status).toBe("running");
  });

  it("markToolActivityDone flips status and sets completed_at", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    const id = await mod.addToolActivity({
      runId,
      agentId,
      activity: { toolName: "web_search" },
    });

    expect(normalized.toolActivities[0].status).toBe("running");
    expect(normalized.toolActivities[0].completed_at).toBeNull();

    await mod.markToolActivityDone({
      toolActivityId: id,
      resultPreview: "Found 8 relevant sources about SMB CRM options.",
    });

    const row = normalized.toolActivities.find((t) => t.id === id);
    expect(row?.status).toBe("done");
    expect(row?.completed_at).not.toBeNull();
    expect(row?.result_preview).toBe("Found 8 relevant sources about SMB CRM options.");
  });

  it("markToolActivityFailed flips status and captures the reason", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    const id = await mod.addToolActivity({
      runId,
      agentId,
      activity: { toolName: "exa_search" },
    });

    await mod.markToolActivityFailed({
      toolActivityId: id,
      reason: "Exa API timeout after 30s",
    });

    const row = normalized.toolActivities.find((t) => t.id === id);
    expect(row?.status).toBe("failed");
    expect(row?.completed_at).not.toBeNull();
    // markToolActivityFailed reuses the result_preview column for the reason
    // — same schema, different semantic. Keeps the migration minimal.
    expect(row?.result_preview).toBe("Exa API timeout after 30s");
  });

  it("independent tool calls receive independent ids", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    const id1 = await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
    const id2 = await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_fetch" } });
    const id3 = await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });

    expect(id1).not.toBe(id2);
    expect(id2).not.toBe(id3);
    expect(id1).not.toBe(id3);
  });
});

describe("audit regression — Commit 4: downstream reset on specialist UPSERT", () => {
  it("re-running a specialist clears its prior tool_activities", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    // First dispatch attempt persists a specialist row + 3 tool calls.
    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
    await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_fetch" } });
    await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
    expect(normalized.toolActivities).toHaveLength(3);

    // Second attempt (WDK retry OR user-initiated revision) upserts onto
    // the same (run, agent, revision=0). Prior attempt's tool activities
    // must be cleared so the new attempt's rows don't mingle with the
    // first attempt's — otherwise Execution Theater would show 6 tool
    // calls when only 3 actually happened user-visibly.
    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    expect(normalized.toolActivities).toHaveLength(0);

    // The retry now logs its own 2 tool calls — reset was per-specialist
    // so these land on a clean slate.
    await mod.addToolActivity({ runId, agentId, activity: { toolName: "exa_search" } });
    await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
    expect(normalized.toolActivities).toHaveLength(2);
    expect(normalized.toolActivities.map((t) => t.tool_name)).toEqual(["exa_search", "web_search"]);
  });

  it("re-running a specialist clears its prior source_urls", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    await mod.addSourceUrl({ runId, agentId, source: { url: "https://a.com" } });
    await mod.addSourceUrl({ runId, agentId, source: { url: "https://b.com" } });
    expect(normalized.sourceUrls).toHaveLength(2);

    await mod.appendSpecialistOutput({ runId, output: baseOutput() });
    expect(normalized.sourceUrls).toHaveLength(0);

    await mod.addSourceUrl({ runId, agentId, source: { url: "https://c.com" } });
    expect(normalized.sourceUrls).toHaveLength(1);
    expect(normalized.sourceUrls[0].url).toBe("https://c.com");
  });

  it("only resets the specialist whose UPSERT fired — other specialists stay intact", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    const agentA = "00000000-0000-0000-0000-00000000000A";
    const agentB = "00000000-0000-0000-0000-00000000000B";

    // Two specialists each with tool activities + source URLs.
    await mod.appendSpecialistOutput({
      runId,
      output: baseOutput({ agentId: agentA, agentName: "Riley", role: "Researcher" }),
    });
    await mod.addToolActivity({ runId, agentId: agentA, activity: { toolName: "web_search" } });
    await mod.addSourceUrl({ runId, agentId: agentA, source: { url: "https://riley.com" } });

    await mod.appendSpecialistOutput({
      runId,
      output: baseOutput({ agentId: agentB, agentName: "Morgan", role: "Writer" }),
    });
    await mod.addToolActivity({ runId, agentId: agentB, activity: { toolName: "web_fetch" } });
    await mod.addSourceUrl({ runId, agentId: agentB, source: { url: "https://morgan.com" } });

    expect(normalized.toolActivities).toHaveLength(2);
    expect(normalized.sourceUrls).toHaveLength(2);

    // Re-dispatch agentA only. agentB's rows must stay untouched — otherwise
    // a mid-pipeline retry of one specialist would wipe out earlier
    // specialists' work.
    await mod.appendSpecialistOutput({
      runId,
      output: baseOutput({ agentId: agentA, agentName: "Riley", role: "Researcher" }),
    });

    expect(normalized.toolActivities).toHaveLength(1);
    expect(normalized.toolActivities[0].tool_name).toBe("web_fetch");
    expect(normalized.sourceUrls).toHaveLength(1);
    expect(normalized.sourceUrls[0].url).toBe("https://morgan.com");
  });

  it("first-time specialist dispatch is a clean no-op (no pre-existing rows to clear)", async () => {
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized } = createMockWorkflowDb([initial]);
    const mod = createWorkflowModule(db);

    // No prior rows. appendSpecialistOutput runs its delete chain against
    // empty tables — still succeeds, still creates a fresh specialist row.
    await mod.appendSpecialistOutput({ runId, output: baseOutput() });

    expect(normalized.specialistOutputs).toHaveLength(1);
    expect(normalized.specialistOutputs[0].status).toBe("running");
    expect(normalized.toolActivities).toHaveLength(0);
    expect(normalized.sourceUrls).toHaveLength(0);
  });
});
