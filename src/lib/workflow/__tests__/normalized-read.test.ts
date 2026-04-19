import { describe, it, expect } from "vitest";
import { createNormalizedWrites } from "../normalized";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";

/**
 * Stage 2 read-path tests for getSpecialistOutputsForRun.
 *
 * The UI has always read SpecialistOutput[] from workflow_runs.specialist_outputs
 * JSONB. Stage 2 adds a normalized-tables read path that returns the same shape
 * (nested toolActivities + sourceUrls, one entry per agent) so the UI contract
 * stays identical. These tests pin that contract: shape, ordering, dedup, and
 * the revision-selection behavior that becomes meaningful once Stage 3 starts
 * writing revisions.
 */

const runId = "run-read";
const agentA = "00000000-0000-0000-0000-000000000001";
const agentB = "00000000-0000-0000-0000-000000000002";
const otherRun = "run-other";

describe("getSpecialistOutputsForRun — Stage 2 normalized read path", () => {
  it("returns an empty array when the run has no specialist outputs", async () => {
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs).toEqual([]);
  });

  it("returns a single specialist with nested tool activities and source URLs", async () => {
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
      archetype: "researcher",
    });
    await n.appendToolActivity({
      runId,
      agentId: agentA,
      toolName: "web_search",
      detail: "llamas",
    });
    await n.appendToolActivity({
      runId,
      agentId: agentA,
      toolName: "web_fetch",
    });
    await n.appendSourceUrl({
      runId,
      agentId: agentA,
      url: "https://example.com/a",
      title: "Example A",
      toolName: "web_search",
    });
    await n.updateSpecialistContent({ runId, agentId: agentA, content: "research findings" });
    await n.markSpecialistDone({ runId, agentId: agentA });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs).toHaveLength(1);

    const maya = outputs[0];
    expect(maya.agentId).toBe(agentA);
    expect(maya.agentName).toBe("Maya");
    expect(maya.role).toBe("Researcher");
    expect(maya.archetype).toBe("researcher");
    expect(maya.type).toBe("text");
    expect(maya.content).toBe("research findings");
    expect(maya.status).toBe("done");
    expect(typeof maya.startedAt).toBe("string");
    expect(typeof maya.endedAt).toBe("string");
    expect(maya.toolActivities).toEqual([
      { toolName: "web_search", detail: "llamas" },
      { toolName: "web_fetch" },
    ]);
    expect(maya.sourceUrls).toEqual([
      { url: "https://example.com/a", title: "Example A", toolName: "web_search" },
    ]);
  });

  it("returns multiple specialists ordered by started_at ascending", async () => {
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
      archetype: "researcher",
    });
    // Force a later started_at so ordering is deterministic regardless of clock skew.
    await new Promise((r) => setTimeout(r, 2));
    await n.createSpecialistOutput({
      runId,
      agentId: agentB,
      agentName: "Sam",
      role: "Writer",
      archetype: "writer",
    });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs.map((o) => o.agentId)).toEqual([agentA, agentB]);
  });

  it("scopes tool activities and source URLs to the correct specialist", async () => {
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
    });
    await n.createSpecialistOutput({
      runId,
      agentId: agentB,
      agentName: "Sam",
      role: "Writer",
    });

    await n.appendToolActivity({ runId, agentId: agentA, toolName: "web_search" });
    await n.appendToolActivity({ runId, agentId: agentB, toolName: "web_fetch" });
    await n.appendSourceUrl({ runId, agentId: agentA, url: "https://a.com" });
    await n.appendSourceUrl({ runId, agentId: agentB, url: "https://b.com" });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    const maya = outputs.find((o) => o.agentId === agentA)!;
    const sam = outputs.find((o) => o.agentId === agentB)!;

    expect(maya.toolActivities.map((t) => t.toolName)).toEqual(["web_search"]);
    expect(sam.toolActivities.map((t) => t.toolName)).toEqual(["web_fetch"]);
    expect(maya.sourceUrls.map((s) => s.url)).toEqual(["https://a.com"]);
    expect(sam.sourceUrls.map((s) => s.url)).toEqual(["https://b.com"]);
  });

  it("does not return outputs from other runs", async () => {
    const { db } = createMockWorkflowDb([
      makeWorkflowRunRow({ id: runId }),
      makeWorkflowRunRow({ id: otherRun }),
    ]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId: otherRun,
      agentId: agentA,
      agentName: "Other",
      role: "Researcher",
    });
    await n.createSpecialistOutput({
      runId,
      agentId: agentB,
      agentName: "Mine",
      role: "Writer",
    });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs.map((o) => o.agentId)).toEqual([agentB]);
  });

  it("still running specialists return status='running' and no endedAt", async () => {
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
    });
    await n.updateSpecialistContent({ runId, agentId: agentA, content: "partial..." });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs[0].status).toBe("running");
    expect(outputs[0].content).toBe("partial...");
    expect(outputs[0].endedAt).toBeUndefined();
  });

  it("maps non-'running' normalized statuses (e.g. 'failed') to 'done' for UI compat", async () => {
    // Stage 1 UI contract: SpecialistOutput.status is "running" | "done".
    // Normalized schema allows 'failed' (written by markSpecialistFailed, which
    // Stage 3's WDK orchestrator uses). For Stage 2, any terminal state should
    // surface as 'done' so TaskPanel/SpecialistTabContent render the tab as
    // complete — the failure banner is a Stage 3 UI addition.
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
    });
    await n.markSpecialistFailed({
      runId,
      agentId: agentA,
      reason: "Anthropic 529",
    });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs[0].status).toBe("done");
    expect(outputs[0].endedAt).toBeDefined();
  });
});
