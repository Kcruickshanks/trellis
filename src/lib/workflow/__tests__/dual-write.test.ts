import { describe, it, expect } from "vitest";
import { createWorkflowModule } from "../index";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { SpecialistOutput } from "../types";

/**
 * Stage 1 parity tests — every JSONB-mutation method must also write equivalent
 * rows to the normalized tables introduced in migration 202604200000001.
 * When Stage 2 flips the UI reads to normalized tables and Stage 3 ships the
 * WDK orchestrator, this parity is what guarantees no rehydration gaps.
 *
 * These tests deliberately exercise the existing JSONB interface (unchanged);
 * the dual-write behavior is an invisible side-effect we assert on.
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

describe("workflow module dual-write — JSONB parity with normalized tables", () => {
  describe("appendSpecialistOutput", () => {
    it("creates a matching workflow_specialist_outputs row", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({
        runId,
        output: baseOutput({ agentName: "Maya", role: "Researcher", archetype: "researcher" }),
      });

      // JSONB: existing behavior preserved
      expect(rows[0].specialist_outputs).toHaveLength(1);
      expect((rows[0].specialist_outputs[0] as { agentId: string }).agentId).toBe(agentId);

      // Normalized: Stage 1 dual-write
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

    it("de-dupes duplicate URLs (matches JSONB dedup behavior)", async () => {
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

  describe("end-to-end parity", () => {
    it("full 2-specialist run: every JSONB field mirrored in normalized rows", async () => {
      const initial = makeWorkflowRunRow({ id: runId });
      const { db, rows, normalized } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      // Two specialists, three tool calls each, two sources each, both complete.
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

      // JSONB stays intact
      const jsonbOutputs = rows[0].specialist_outputs as Array<{
        agentId: string;
        content: string;
        status: string;
        toolActivities: unknown[];
        sourceUrls: unknown[];
      }>;
      expect(jsonbOutputs).toHaveLength(2);

      // Normalized parity
      expect(normalized.specialistOutputs).toHaveLength(2);
      expect(normalized.toolActivities).toHaveLength(3); // 2 + 1
      expect(normalized.sourceUrls).toHaveLength(3); // 2 + 1

      // Per-agent parity
      for (const jsonb of jsonbOutputs) {
        const wso = normalized.specialistOutputs.find((r) => r.agent_id === jsonb.agentId);
        expect(wso, `normalized row for ${jsonb.agentId}`).toBeDefined();
        expect(wso!.content).toBe(jsonb.content);
        expect(wso!.status).toBe(jsonb.status);
        expect(
          normalized.toolActivities.filter((r) => r.specialist_output_id === wso!.id),
        ).toHaveLength(jsonb.toolActivities.length);
        expect(
          normalized.sourceUrls.filter((r) => r.specialist_output_id === wso!.id),
        ).toHaveLength(jsonb.sourceUrls.length);
      }
    });
  });
});
