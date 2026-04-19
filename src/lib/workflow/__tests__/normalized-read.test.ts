import { describe, it, expect } from "vitest";
import { createNormalizedWrites } from "../normalized";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { SpecialistOutputRow } from "./helpers";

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

  it("source URLs with null title/toolName emit only the url field (no null leaks)", async () => {
    // The legacy JSONB stored bare URLs as { url: "..." } with no title /
    // toolName key set. Our normalized SourceUrlRow stores them as explicit
    // null, but the SpecialistOutput shape the UI consumes expects
    // `title?: string` and `toolName?: string` — not `title: null`. This pins
    // that the conditional-spread at normalized.ts emits keys only when the
    // column is non-null.
    const { db } = createMockWorkflowDb([makeWorkflowRunRow({ id: runId })]);
    const n = createNormalizedWrites(db);

    await n.createSpecialistOutput({
      runId,
      agentId: agentA,
      agentName: "Maya",
      role: "Researcher",
    });
    await n.appendSourceUrl({ runId, agentId: agentA, url: "https://bare.com" });

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs[0].sourceUrls).toHaveLength(1);
    expect(Object.keys(outputs[0].sourceUrls[0]).sort()).toEqual(["url"]);
  });

  it("picks the highest revision_index per agent (Stage 3+ revision semantics)", async () => {
    // Stage 1 only writes revisionIndex=0, so the dedup is a no-op today. This
    // test seeds two revisions directly into the mock store (bypassing the
    // module's createSpecialistOutput writer, which forces revision 0) to pin
    // the future-looking branch that Stage 3's revise-specialist step depends
    // on. If Stage 3 inadvertently breaks the "latest revision wins" contract,
    // this test fails.
    const initial = makeWorkflowRunRow({ id: runId });
    const { db, normalized: store } = createMockWorkflowDb([initial]);
    const n = createNormalizedWrites(db);

    const baseRow = (rev: number, content: string): SpecialistOutputRow => ({
      id: `wso-manual-${rev}`,
      workflow_run_id: runId,
      agent_id: agentA,
      agent_name: "Maya",
      role: "Researcher",
      archetype: "researcher",
      type: "text",
      content,
      status: "done",
      revision_index: rev,
      // rev 0 started earlier than rev 1 — lets us verify the winner was chosen
      // by revision_index, not by started_at ordering.
      started_at: new Date(Date.now() - 1000).toISOString(),
      ended_at: new Date().toISOString(),
      failure_reason: null,
    });
    // Insert out-of-order to make sure the selection is revision-based, not
    // insertion-based.
    store.specialistOutputs.push(baseRow(1, "revised content"));
    store.specialistOutputs.push(baseRow(0, "original content"));

    const outputs = await n.getSpecialistOutputsForRun(runId);
    expect(outputs).toHaveLength(1);
    expect(outputs[0].content).toBe("revised content");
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
