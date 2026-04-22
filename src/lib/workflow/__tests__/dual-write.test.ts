import { describe, it, expect } from "vitest";
import { createWorkflowModule } from "../index";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { SpecialistOutput } from "../types";

/**
 * Stage 3.5 broadcast-reduction behavior tests.
 *
 * Previously (Stages 1–3) these five workflow methods dual-wrote to both the
 * legacy JSONB column (workflow_runs.specialist_outputs) AND the normalized
 * tables (workflow_specialist_outputs / workflow_tool_activities /
 * workflow_source_urls). Stage 2 moved UI reads onto normalized; JSONB was a
 * read-only safety net. Stage 3.5 drops the JSONB writes entirely because
 * every workflow_runs UPDATE fires a Supabase Realtime broadcast — 127 pure
 * append-noise broadcasts per run reduced to 0.
 *
 * These tests pin the new contract:
 *   1. Normalized tables still get the expected rows (behavior preserved).
 *   2. workflow_runs.specialist_outputs stays untouched (the JSONB invariant
 *      that drives the broadcast reduction).
 *
 * File keeps its historical name (dual-write.test.ts) because it's what
 * callers cross-reference; the assertions have been updated in-place.
 */

const runId = "run-dual";
const agentId = "00000000-0000-0000-0000-000000000001";
const secondAgentId = "00000000-0000-0000-0000-000000000002";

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

describe("workflow module — Stage 3.5 normalized-only specialist writes", () => {
  describe("appendSpecialistOutput", () => {
    it("creates a matching workflow_specialist_outputs row", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({
        runId,
        output: baseOutput({ agentName: "Maya", role: "Researcher", archetype: "researcher" }),
      });

      expect(normalized.specialistOutputs).toHaveLength(1);
      const wso = normalized.specialistOutputs[0];
      expect(wso.workflow_run_id).toBe(runId);
      expect(wso.agent_id).toBe(agentId);
      expect(wso.agent_name).toBe("Maya");
      expect(wso.role).toBe("Researcher");
      expect(wso.archetype).toBe("researcher");
      expect(wso.status).toBe("running");
      expect(wso.revision_index).toBe(0);
    });

    it("does not touch workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });

      // The JSONB column stays at its initial empty array — no broadcast
      // fires for this write (normalized table write only).
      expect(rows[0].specialist_outputs).toEqual([]);
    });

    it("does not cross-contaminate multiple agents in the same run", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({
        runId,
        output: baseOutput({ agentId, agentName: "Maya" }),
      });
      await mod.appendSpecialistOutput({
        runId,
        output: baseOutput({ agentId: secondAgentId, agentName: "Sam", role: "Writer" }),
      });

      expect(normalized.specialistOutputs).toHaveLength(2);
      const ids = normalized.specialistOutputs.map((r) => r.agent_id).sort();
      expect(ids).toEqual([agentId, secondAgentId].sort());
    });
  });

  describe("updateSpecialistContent", () => {
    it("updates the matching workflow_specialist_outputs row's content", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({
        runId,
        output: baseOutput({ content: "first pass" }),
      });
      await mod.updateSpecialistContent({ runId, agentId, content: "second pass" });

      expect(normalized.specialistOutputs).toHaveLength(1);
      expect(normalized.specialistOutputs[0].content).toBe("second pass");
    });

    it("does not touch workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.updateSpecialistContent({ runId, agentId, content: "streaming text" });

      expect(rows[0].specialist_outputs).toEqual([]);
    });
  });

  describe("addToolActivity", () => {
    it("inserts a workflow_tool_activities row linked to the specialist output", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addToolActivity({
        runId,
        agentId,
        activity: { toolName: "web_search", detail: "squirrels" },
      });

      expect(normalized.toolActivities).toHaveLength(1);
      const wta = normalized.toolActivities[0];
      expect(wta.workflow_run_id).toBe(runId);
      expect(wta.specialist_output_id).toBe(normalized.specialistOutputs[0].id);
      expect(wta.tool_name).toBe("web_search");
      expect(wta.detail).toBe("squirrels");
    });

    it("each invocation creates a new row (activities append, not upsert)", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_fetch" } });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });

      expect(normalized.toolActivities).toHaveLength(3);
    });

    it("does not touch workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });

      expect(rows[0].specialist_outputs).toEqual([]);
    });
  });

  describe("addSourceUrl", () => {
    it("inserts a workflow_source_urls row linked to the specialist output", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addSourceUrl({
        runId,
        agentId,
        source: { url: "https://example.com", title: "Example", toolName: "web_search" },
      });

      expect(normalized.sourceUrls).toHaveLength(1);
      const wsu = normalized.sourceUrls[0];
      expect(wsu.workflow_run_id).toBe(runId);
      expect(wsu.specialist_output_id).toBe(normalized.specialistOutputs[0].id);
      expect(wsu.url).toBe("https://example.com");
      expect(wsu.title).toBe("Example");
      expect(wsu.tool_name).toBe("web_search");
    });

    it("de-dupes duplicate URLs via the normalized UNIQUE(output_id,url) constraint", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://x.com" } });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://x.com" } });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://y.com" } });

      expect(normalized.sourceUrls).toHaveLength(2);
    });

    it("does not touch workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://x.com" } });

      expect(rows[0].specialist_outputs).toEqual([]);
    });
  });

  describe("markSpecialistDone", () => {
    it("updates workflow_specialist_outputs.status and ended_at for the matching row", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      expect(normalized.specialistOutputs[0].status).toBe("running");
      expect(normalized.specialistOutputs[0].ended_at).toBeNull();

      await mod.markSpecialistDone({ runId, agentId });

      expect(normalized.specialistOutputs[0].status).toBe("done");
      expect(normalized.specialistOutputs[0].ended_at).not.toBeNull();
    });

    it("does not touch workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({ runId, output: baseOutput() });
      await mod.markSpecialistDone({ runId, agentId });

      expect(rows[0].specialist_outputs).toEqual([]);
    });
  });

  describe("end-to-end: full run populates only normalized tables", () => {
    it("2-specialist run produces zero writes to workflow_runs.specialist_outputs JSONB", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      // Two specialists, three tool calls between them, three sources, both complete.
      await mod.appendSpecialistOutput({ runId, output: baseOutput({ agentId, agentName: "Maya", role: "Researcher" }) });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_search" } });
      await mod.addToolActivity({ runId, agentId, activity: { toolName: "web_fetch" } });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://a.com" } });
      await mod.addSourceUrl({ runId, agentId, source: { url: "https://b.com" } });
      await mod.updateSpecialistContent({ runId, agentId, content: "research findings" });
      await mod.markSpecialistDone({ runId, agentId });

      await mod.appendSpecialistOutput({ runId, output: baseOutput({ agentId: secondAgentId, agentName: "Sam", role: "Writer", archetype: "writer" }) });
      await mod.addToolActivity({ runId, agentId: secondAgentId, activity: { toolName: "web_search" } });
      await mod.addSourceUrl({ runId, agentId: secondAgentId, source: { url: "https://c.com" } });
      await mod.updateSpecialistContent({ runId, agentId: secondAgentId, content: "polished copy" });
      await mod.markSpecialistDone({ runId, agentId: secondAgentId });

      // Invariant: every write above landed in normalized, NONE in JSONB.
      expect(rows[0].specialist_outputs).toEqual([]);

      // Normalized has the full picture.
      expect(normalized.specialistOutputs).toHaveLength(2);
      expect(normalized.toolActivities).toHaveLength(3); // 2 + 1
      expect(normalized.sourceUrls).toHaveLength(3); // 2 + 1

      const maya = normalized.specialistOutputs.find((r) => r.agent_id === agentId)!;
      const sam = normalized.specialistOutputs.find((r) => r.agent_id === secondAgentId)!;
      expect(maya.content).toBe("research findings");
      expect(maya.status).toBe("done");
      expect(sam.content).toBe("polished copy");
      expect(sam.status).toBe("done");

      // Per-agent tool/source counts via the specialist_output_id FK.
      expect(
        normalized.toolActivities.filter((r) => r.specialist_output_id === maya.id),
      ).toHaveLength(2);
      expect(
        normalized.toolActivities.filter((r) => r.specialist_output_id === sam.id),
      ).toHaveLength(1);
      expect(
        normalized.sourceUrls.filter((r) => r.specialist_output_id === maya.id),
      ).toHaveLength(2);
      expect(
        normalized.sourceUrls.filter((r) => r.specialist_output_id === sam.id),
      ).toHaveLength(1);
    });
  });
});
