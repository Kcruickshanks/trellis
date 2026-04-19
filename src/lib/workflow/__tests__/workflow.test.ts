import { describe, it, expect, vi } from "vitest";
import { createWorkflowModule } from "../index";
import { createNormalizedWrites } from "../normalized";
import { createMockWorkflowDb, makeWorkflowRunRow } from "./helpers";
import type { TaskBrief } from "../../orchestrator/types";

const userId = "user-1";

describe("createWorkflowModule", () => {
  describe("createRun", () => {
    it("creates a row with default trigger_source='chat' and returns a WorkflowRun", async () => {
      const { db, rows } = createMockWorkflowDb();
      const mod = createWorkflowModule(db);
      const run = await mod.createRun({
        userId,
        projectId: "proj-1",
        conversationId: "conv-1",
        sessionId: "sess-1",
        messageId: "msg-1",
        userMessage: "Research squirrels",
        executionMode: "interactive",
      });

      expect(run.userId).toBe(userId);
      expect(run.conversationId).toBe("conv-1");
      expect(run.userMessage).toBe("Research squirrels");
      expect(run.triggerSource).toBe("chat");
      expect(run.templateId).toBeNull();
      expect(rows).toHaveLength(1);
      expect(rows[0].user_message).toBe("Research squirrels");
      expect(rows[0].trigger_source).toBe("chat");
    });

    it("accepts non-chat trigger sources for forward compatibility", async () => {
      const { db, rows } = createMockWorkflowDb();
      const mod = createWorkflowModule(db);
      await mod.createRun({
        userId,
        projectId: null,
        conversationId: null, // scheduled runs have no conversation
        sessionId: null,
        messageId: null,
        userMessage: "Daily summary",
        executionMode: "auto",
        triggerSource: "schedule",
        triggerMetadata: { cron: "0 9 * * *" },
        templateId: "tmpl-123",
      });
      expect(rows[0].trigger_source).toBe("schedule");
      expect(rows[0].trigger_metadata).toEqual({ cron: "0 9 * * *" });
      expect(rows[0].template_id).toBe("tmpl-123");
      expect(rows[0].conversation_id).toBeNull();
    });
  });

  describe("setBriefs", () => {
    it("writes briefs and initializes task_statuses to 'pending' for each agent", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      const briefs: TaskBrief[] = [
        { agentId: "a1", agentName: "Maya", task: "Research", focus: "F", avoidance: "A" },
        { agentId: "a2", agentName: "Sam", task: "Write", focus: "F2", avoidance: "A2" },
      ];
      await mod.setBriefs({ runId: "run-test", briefs, kickoffMessage: "let's go" });

      const row = rows.find((r) => r.id === "run-test")!;
      expect(row.briefs).toHaveLength(2);
      expect(row.kickoff_message).toBe("let's go");
      expect(row.task_statuses).toEqual({ a1: "pending", a2: "pending" });
    });
  });

  describe("setTaskStatus", () => {
    it("updates a single agent's status without disturbing others", async () => {
      const initial = makeWorkflowRunRow({
        id: "run-test",
        task_statuses: { a1: "pending", a2: "pending" },
      });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.setTaskStatus({ runId: "run-test", agentId: "a1", status: "running" });
      const row = rows.find((r) => r.id === "run-test")!;
      expect(row.task_statuses).toEqual({ a1: "running", a2: "pending" });
    });
  });

  describe("appendSpecialistOutput", () => {
    it("appends a new output record to specialist_outputs", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.appendSpecialistOutput({
        runId: "run-test",
        output: {
          agentId: "a1",
          agentName: "Maya",
          role: "Researcher",
          archetype: "researcher",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [],
          status: "running",
          startedAt: new Date().toISOString(),
        },
      });

      const row = rows.find((r) => r.id === "run-test")!;
      expect(row.specialist_outputs).toHaveLength(1);
      expect((row.specialist_outputs[0] as { agentName: string }).agentName).toBe("Maya");
    });
  });

  describe("updateSpecialistContent", () => {
    it("patches the matching specialist's content without touching others", async () => {
      const initial = makeWorkflowRunRow({
        id: "run-test",
        specialist_outputs: [
          { agentId: "a1", agentName: "Maya", content: "old", toolActivities: [], sourceUrls: [], status: "running", role: "Researcher", type: "text", startedAt: "x" },
          { agentId: "a2", agentName: "Sam", content: "untouched", toolActivities: [], sourceUrls: [], status: "running", role: "Writer", type: "text", startedAt: "x" },
        ],
      });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.updateSpecialistContent({ runId: "run-test", agentId: "a1", content: "new" });
      const row = rows.find((r) => r.id === "run-test")!;
      const a1 = row.specialist_outputs.find((o) => (o as { agentId: string }).agentId === "a1") as { content: string };
      const a2 = row.specialist_outputs.find((o) => (o as { agentId: string }).agentId === "a2") as { content: string };
      expect(a1.content).toBe("new");
      expect(a2.content).toBe("untouched");
    });
  });

  describe("addSourceUrl", () => {
    it("appends a source URL", async () => {
      const initial = makeWorkflowRunRow({
        id: "run-test",
        specialist_outputs: [
          { agentId: "a1", agentName: "Maya", content: "", toolActivities: [], sourceUrls: [], status: "running", role: "Researcher", type: "text", startedAt: "x" },
        ],
      });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.addSourceUrl({ runId: "run-test", agentId: "a1", source: { url: "https://x.com", title: "X" } });
      const row = rows.find((r) => r.id === "run-test")!;
      const a1 = row.specialist_outputs[0] as { sourceUrls: Array<{ url: string }> };
      expect(a1.sourceUrls).toHaveLength(1);
      expect(a1.sourceUrls[0].url).toBe("https://x.com");
    });

    it("de-dupes by URL", async () => {
      const initial = makeWorkflowRunRow({
        id: "run-test",
        specialist_outputs: [
          { agentId: "a1", agentName: "Maya", content: "", toolActivities: [], sourceUrls: [{ url: "https://x.com" }], status: "running", role: "Researcher", type: "text", startedAt: "x" },
        ],
      });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.addSourceUrl({ runId: "run-test", agentId: "a1", source: { url: "https://x.com" } });
      const row = rows.find((r) => r.id === "run-test")!;
      const a1 = row.specialist_outputs[0] as { sourceUrls: Array<{ url: string }> };
      expect(a1.sourceUrls).toHaveLength(1);
    });
  });

  describe("setReview + finalize", () => {
    it("setReview writes verdict and feedback", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.setReview({ runId: "run-test", verdict: "approve", feedback: "looks good" });
      const row = rows.find((r) => r.id === "run-test")!;
      expect(row.review_verdict).toBe("approve");
      expect(row.review_feedback).toBe("looks good");
    });

    it("finalize sets status and ended_at", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test", status: "running", ended_at: null });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.finalize({ runId: "run-test", status: "done" });
      const row = rows.find((r) => r.id === "run-test")!;
      expect(row.status).toBe("done");
      expect(row.ended_at).not.toBeNull();
    });
  });

  describe("setTitle", () => {
    it("writes a trimmed title to the row", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db, rows } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await mod.setTitle({ runId: "run-test", title: "  Llama market research  " });
      const row = rows.find((r) => r.id === "run-test")!;
      expect((row as { title?: string }).title).toBe("Llama market research");
    });

    it("rejects empty / whitespace-only titles", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      await expect(mod.setTitle({ runId: "run-test", title: "" })).rejects.toThrow("empty");
      await expect(mod.setTitle({ runId: "run-test", title: "   " })).rejects.toThrow("empty");
    });

    it("rejects titles longer than 120 characters", async () => {
      const initial = makeWorkflowRunRow({ id: "run-test" });
      const { db } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);

      const tooLong = "x".repeat(121);
      await expect(mod.setTitle({ runId: "run-test", title: tooLong })).rejects.toThrow("120");
    });
  });

  describe("getRunsByConversation", () => {
    it("returns all runs for a conversation, scoped by user", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({ id: "r1", user_id: userId, conversation_id: "conv-1", started_at: "2026-04-13T10:00:00Z" }),
        makeWorkflowRunRow({ id: "r2", user_id: userId, conversation_id: "conv-1", started_at: "2026-04-13T11:00:00Z" }),
        makeWorkflowRunRow({ id: "r3", user_id: "other-user", conversation_id: "conv-1", started_at: "2026-04-13T12:00:00Z" }),
        makeWorkflowRunRow({ id: "r4", user_id: userId, conversation_id: "conv-2", started_at: "2026-04-13T13:00:00Z" }),
      ]);
      const mod = createWorkflowModule(db);

      const runs = await mod.getRunsByConversation({ userId, conversationId: "conv-1" });
      // Should return r1 and r2 only (not r3 owned by other user, not r4 in different conv)
      // Order is started_at DESC: r2, r1
      expect(runs).toHaveLength(2);
      expect(runs.map((r) => r.id)).toEqual(["r2", "r1"]);
    });

    it("returns an empty array when no runs match", async () => {
      const { db } = createMockWorkflowDb([]);
      const mod = createWorkflowModule(db);
      const runs = await mod.getRunsByConversation({ userId, conversationId: "conv-1" });
      expect(runs).toEqual([]);
    });
  });

  describe("getRunById", () => {
    it("returns the run when owned by the user", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({ id: "r1", user_id: userId }),
      ]);
      const mod = createWorkflowModule(db);
      const run = await mod.getRunById({ userId, runId: "r1" });
      expect(run?.id).toBe("r1");
    });

    it("returns null when the run belongs to a different user", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({ id: "r1", user_id: "other" }),
      ]);
      const mod = createWorkflowModule(db);
      const run = await mod.getRunById({ userId, runId: "r1" });
      expect(run).toBeNull();
    });
  });

  describe("getMostRecentDoneRun", () => {
    it("returns the most recent done run in the conversation", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "older-done",
          user_id: userId,
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T10:00:00Z",
        }),
        makeWorkflowRunRow({
          id: "newer-done",
          user_id: userId,
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T12:00:00Z",
        }),
      ]);
      const mod = createWorkflowModule(db);
      const run = await mod.getMostRecentDoneRun({ userId, conversationId: "conv-1" });
      expect(run?.id).toBe("newer-done");
    });

    it("respects the before cutoff so a gap-resume finds only runs prior to the awaiting_gap row", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "pre-gap",
          user_id: userId,
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T10:00:00Z",
        }),
        makeWorkflowRunRow({
          id: "post-gap",
          user_id: userId,
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T14:00:00Z",
        }),
      ]);
      const mod = createWorkflowModule(db);
      const cutoff = new Date("2026-04-20T12:00:00Z");
      const run = await mod.getMostRecentDoneRun({
        userId,
        conversationId: "conv-1",
        before: cutoff,
      });
      expect(run?.id).toBe("pre-gap");
    });

    it("returns null when no done runs exist in the conversation", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "still-running",
          user_id: userId,
          conversation_id: "conv-1",
          status: "running",
          started_at: "2026-04-20T10:00:00Z",
        }),
        makeWorkflowRunRow({
          id: "awaiting",
          user_id: userId,
          conversation_id: "conv-1",
          status: "awaiting_gap",
          started_at: "2026-04-20T11:00:00Z",
        }),
      ]);
      const mod = createWorkflowModule(db);
      const run = await mod.getMostRecentDoneRun({ userId, conversationId: "conv-1" });
      expect(run).toBeNull();
    });

    it("scopes by user — other users' done runs are invisible", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "mine",
          user_id: userId,
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T10:00:00Z",
        }),
        makeWorkflowRunRow({
          id: "theirs",
          user_id: "other-user",
          conversation_id: "conv-1",
          status: "done",
          started_at: "2026-04-20T12:00:00Z",
        }),
      ]);
      const mod = createWorkflowModule(db);
      const run = await mod.getMostRecentDoneRun({ userId, conversationId: "conv-1" });
      expect(run?.id).toBe("mine");
    });
  });

  describe("abandonStaleRunning", () => {
    it("marks running runs older than threshold as abandoned", async () => {
      const oldTime = new Date(Date.now() - 20 * 60 * 1000).toISOString(); // 20 min ago
      const recentTime = new Date(Date.now() - 5 * 60 * 1000).toISOString(); // 5 min ago
      const { db, rows } = createMockWorkflowDb([
        makeWorkflowRunRow({ id: "stale", status: "running", updated_at: oldTime }),
        makeWorkflowRunRow({ id: "fresh", status: "running", updated_at: recentTime }),
        makeWorkflowRunRow({ id: "done", status: "done", updated_at: oldTime }),
      ]);
      const mod = createWorkflowModule(db);

      const count = await mod.abandonStaleRunning({ olderThanMinutes: 10 });
      expect(count).toBe(1);
      expect(rows.find((r) => r.id === "stale")?.status).toBe("abandoned");
      expect(rows.find((r) => r.id === "fresh")?.status).toBe("running");
      expect(rows.find((r) => r.id === "done")?.status).toBe("done");
    });
  });

  // ── Stage 2: read path sources specialistOutputs from normalized tables ───
  //
  // The UI contract is unchanged (WorkflowRun.specialistOutputs is a nested
  // SpecialistOutput[]), but the backend plumbing now reads rows from
  // workflow_specialist_outputs + friends instead of parsing the legacy JSONB.
  // Fallback: if the normalized tables return empty for a run that still has
  // rows in the JSONB column (e.g. Stage 1 dual-write dropped the shadow
  // write under a transient error), fall back to JSONB and warn so operators
  // can spot the divergence.
  describe("Stage 2: normalized read path", () => {
    it("getRunById returns specialistOutputs sourced from normalized tables when present", async () => {
      // Row has stale (empty) JSONB but normalized tables are populated — this
      // is the post-Stage-3 world where the WDK orchestrator stops writing JSONB.
      const initial = makeWorkflowRunRow({ id: "r-norm", user_id: "user-1", specialist_outputs: [] });
      const { db } = createMockWorkflowDb([initial]);
      const n = createNormalizedWrites(db);
      await n.createSpecialistOutput({
        runId: "r-norm",
        agentId: "a1",
        agentName: "Maya",
        role: "Researcher",
        archetype: "researcher",
      });
      await n.appendToolActivity({ runId: "r-norm", agentId: "a1", toolName: "web_search" });
      await n.appendSourceUrl({ runId: "r-norm", agentId: "a1", url: "https://normalized.com" });
      await n.updateSpecialistContent({ runId: "r-norm", agentId: "a1", content: "from normalized" });
      await n.markSpecialistDone({ runId: "r-norm", agentId: "a1" });

      const mod = createWorkflowModule(db);
      const run = await mod.getRunById({ userId: "user-1", runId: "r-norm" });

      expect(run?.specialistOutputs).toHaveLength(1);
      expect(run?.specialistOutputs[0].agentName).toBe("Maya");
      expect(run?.specialistOutputs[0].content).toBe("from normalized");
      expect(run?.specialistOutputs[0].status).toBe("done");
      expect(run?.specialistOutputs[0].toolActivities).toEqual([{ toolName: "web_search" }]);
      expect(run?.specialistOutputs[0].sourceUrls).toEqual([{ url: "https://normalized.com" }]);
    });

    it("getRunById falls back to JSONB and warns when normalized is empty but JSONB has rows", async () => {
      // Simulates a Stage 1 dual-write that dropped its shadow copy: the JSONB
      // column has the primary write; the normalized tables do not.
      const initial = makeWorkflowRunRow({
        id: "r-legacy",
        user_id: "user-1",
        specialist_outputs: [
          {
            agentId: "a1",
            agentName: "LegacyMaya",
            role: "Researcher",
            archetype: "researcher",
            type: "text",
            content: "from jsonb",
            toolActivities: [{ toolName: "web_fetch" }],
            sourceUrls: [{ url: "https://legacy.com" }],
            status: "done",
            startedAt: "2026-04-19T00:00:00.000Z",
          },
        ],
      });
      const { db } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const run = await mod.getRunById({ userId: "user-1", runId: "r-legacy" });

        expect(run?.specialistOutputs).toHaveLength(1);
        expect(run?.specialistOutputs[0].agentName).toBe("LegacyMaya");
        expect(run?.specialistOutputs[0].content).toBe("from jsonb");
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("[workflow.readFallback]"),
        );
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("run=r-legacy"));
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("getRunById returns empty specialistOutputs without warning when both sources are empty", async () => {
      const initial = makeWorkflowRunRow({
        id: "r-empty",
        user_id: "user-1",
        specialist_outputs: [],
      });
      const { db } = createMockWorkflowDb([initial]);
      const mod = createWorkflowModule(db);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const run = await mod.getRunById({ userId: "user-1", runId: "r-empty" });

        expect(run?.specialistOutputs).toEqual([]);
        expect(warnSpy).not.toHaveBeenCalled();
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("getRunsByConversation hydrates specialistOutputs per run from normalized tables", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "r1",
          user_id: "user-1",
          conversation_id: "c1",
          specialist_outputs: [],
          started_at: "2026-04-19T10:00:00Z",
        }),
        makeWorkflowRunRow({
          id: "r2",
          user_id: "user-1",
          conversation_id: "c1",
          specialist_outputs: [],
          started_at: "2026-04-19T11:00:00Z",
        }),
      ]);
      const n = createNormalizedWrites(db);
      await n.createSpecialistOutput({ runId: "r1", agentId: "a1", agentName: "R1-Maya", role: "Researcher" });
      await n.createSpecialistOutput({ runId: "r2", agentId: "a2", agentName: "R2-Sam", role: "Writer" });

      const mod = createWorkflowModule(db);
      const runs = await mod.getRunsByConversation({ userId: "user-1", conversationId: "c1" });
      // Newest-first: r2, r1
      expect(runs.map((r) => r.id)).toEqual(["r2", "r1"]);
      expect(runs[0].specialistOutputs[0].agentName).toBe("R2-Sam");
      expect(runs[1].specialistOutputs[0].agentName).toBe("R1-Maya");
    });

    it("prefers normalized over JSONB duplicates (revision path doesn't trigger false fallback)", async () => {
      // rerunSpecialist (HITL revise) calls appendSpecialistOutput a SECOND
      // time for the same agent, which appends a duplicate JSONB entry. The
      // normalized table keeps one row per (run, agent, revision). A naive
      // "lengths differ" fallback would mis-fire here; the unique-agent check
      // correctly recognizes both stores describe the same one agent.
      const duplicatedEntry = {
        agentId: "a1",
        agentName: "Maya",
        role: "Researcher",
        archetype: "researcher",
        type: "text" as const,
        content: "revised",
        toolActivities: [],
        sourceUrls: [],
        status: "done" as const,
        startedAt: "2026-04-19T00:00:00.000Z",
      };
      const initial = makeWorkflowRunRow({
        id: "r-rev",
        user_id: "user-1",
        specialist_outputs: [duplicatedEntry, duplicatedEntry],
      });
      const { db } = createMockWorkflowDb([initial]);
      const n = createNormalizedWrites(db);
      await n.createSpecialistOutput({
        runId: "r-rev",
        agentId: "a1",
        agentName: "Maya",
        role: "Researcher",
        archetype: "researcher",
      });
      await n.updateSpecialistContent({ runId: "r-rev", agentId: "a1", content: "revised" });
      await n.markSpecialistDone({ runId: "r-rev", agentId: "a1" });

      const mod = createWorkflowModule(db);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const run = await mod.getRunById({ userId: "user-1", runId: "r-rev" });
        // Uses normalized (single entry), not JSONB (two duplicate entries).
        expect(run?.specialistOutputs).toHaveLength(1);
        expect(run?.specialistOutputs[0].content).toBe("revised");
        // And critically, no false fallback warning was logged.
        const readFallbackCalls = warnSpy.mock.calls.filter((args) =>
          typeof args[0] === "string" && args[0].includes("[workflow.readFallback]"),
        );
        expect(readFallbackCalls).toEqual([]);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("falls back when normalized is missing one agent that JSONB saw (partial dual-write drift)", async () => {
      // Stage 1 dual-write uses .catch(warn) on the shadow write, so a
      // transient error could leave one specialist's normalized row missing
      // while the JSONB side is complete. Fallback guard triggers on unique-
      // agent shortfall (not raw length) so this scenario is caught.
      const initial = makeWorkflowRunRow({
        id: "r-partial",
        user_id: "user-1",
        specialist_outputs: [
          {
            agentId: "a1",
            agentName: "Maya",
            role: "Researcher",
            type: "text",
            content: "research",
            toolActivities: [],
            sourceUrls: [],
            status: "done",
            startedAt: "2026-04-19T00:00:00.000Z",
          },
          {
            agentId: "a2",
            agentName: "Sam",
            role: "Writer",
            type: "text",
            content: "copy",
            toolActivities: [],
            sourceUrls: [],
            status: "done",
            startedAt: "2026-04-19T00:01:00.000Z",
          },
        ],
      });
      const { db } = createMockWorkflowDb([initial]);
      const n = createNormalizedWrites(db);
      // Only Maya's shadow write made it; Sam's was dropped.
      await n.createSpecialistOutput({
        runId: "r-partial",
        agentId: "a1",
        agentName: "Maya",
        role: "Researcher",
      });

      const mod = createWorkflowModule(db);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const run = await mod.getRunById({ userId: "user-1", runId: "r-partial" });
        // JSONB path selected — both specialists visible.
        expect(run?.specialistOutputs.map((o) => o.agentName).sort()).toEqual(["Maya", "Sam"]);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("[workflow.readFallback]"),
        );
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("run=r-partial"));
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("getLatestForConversation sources specialistOutputs from normalized tables", async () => {
      const { db } = createMockWorkflowDb([
        makeWorkflowRunRow({
          id: "r-latest",
          user_id: "user-1",
          conversation_id: "c1",
          specialist_outputs: [],
        }),
      ]);
      const n = createNormalizedWrites(db);
      await n.createSpecialistOutput({
        runId: "r-latest",
        agentId: "a1",
        agentName: "Latest",
        role: "Researcher",
      });

      const mod = createWorkflowModule(db);
      const run = await mod.getLatestForConversation({ userId: "user-1", conversationId: "c1" });
      expect(run?.specialistOutputs).toHaveLength(1);
      expect(run?.specialistOutputs[0].agentName).toBe("Latest");
    });
  });
});
