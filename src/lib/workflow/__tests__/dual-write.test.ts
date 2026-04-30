import { describe, it, expect } from "vitest";
import { createWorkflowModule } from "../index";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { SpecialistOutput } from "../types";

/**
 * Normalized specialist-write behavior tests.
 *
 * Specialist writes (appendSpecialistOutput / updateSpecialistContent /
 * addToolActivity / addSourceUrl / markSpecialistDone) land exclusively in
 * the normalized tables: workflow_specialist_outputs, workflow_tool_activities,
 * and workflow_source_urls. The legacy JSONB `workflow_runs.specialist_outputs`
 * column was retired in Stage 4 (Chunk 3), so these tests verify only that
 * the normalized rows take the expected shape.
 *
 * Historical context (preserved here for cross-reference): the file was
 * originally named for the Stage 1–3 "dual-write" parity tests that compared
 * JSONB against normalized. Stage 3.5 dropped the JSONB writes (broadcast
 * reduction); Stage 4 dropped the column. The filename stayed as-is.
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
  });

  describe("end-to-end: full run populates the normalized tables", () => {
    it("2-specialist run lands every write in the normalized tables with correct FK linkage", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, normalized } = createMockWorkflowDb([initial]);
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
