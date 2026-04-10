import { describe, it, expect, beforeEach } from "vitest";
import { createSessionModule } from "../index";
import { createMockSessionDb, makeSessionRow } from "./helpers";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

describe("createSessionModule", () => {
  describe("getOrCreateSession", () => {
    it("creates a new session when none exists", async () => {
      const { db, sessions } = createMockSessionDb();
      const mod = createSessionModule(db);
      const session = await mod.getOrCreateSession("user-1");
      expect(session.userId).toBe("user-1");
      expect(session.status).toBe("active");
      expect(sessions).toHaveLength(1);
    });

    it("returns the existing active session when within timeout", async () => {
      const existing = makeSessionRow({
        id: "existing-session",
        user_id: "user-1",
        last_activity_at: new Date().toISOString(), // fresh
      });
      const { db, sessions } = createMockSessionDb([existing]);
      const mod = createSessionModule(db);
      const session = await mod.getOrCreateSession("user-1");
      expect(session.id).toBe("existing-session");
      // No new session created
      expect(sessions).toHaveLength(1);
    });

    it("marks expired session completed and creates a new one", async () => {
      const expiredTime = new Date(Date.now() - TWO_HOURS_MS - 1000).toISOString();
      const expired = makeSessionRow({
        id: "old-session",
        user_id: "user-1",
        last_activity_at: expiredTime,
      });
      const { db, sessions } = createMockSessionDb([expired]);
      const mod = createSessionModule(db);
      const session = await mod.getOrCreateSession("user-1");
      // Old session marked completed
      expect(sessions.find((s) => s.id === "old-session")?.status).toBe("completed");
      // New session created
      expect(session.id).not.toBe("old-session");
      expect(session.status).toBe("active");
      expect(sessions).toHaveLength(2);
    });
  });

  describe("touchSession", () => {
    it("updates last_activity_at", async () => {
      const old = makeSessionRow({
        id: "sess-1",
        last_activity_at: new Date(Date.now() - 60000).toISOString(),
      });
      const { db, sessions } = createMockSessionDb([old]);
      const mod = createSessionModule(db);
      const before = sessions[0].last_activity_at;
      await mod.touchSession("sess-1");
      expect(sessions[0].last_activity_at).not.toBe(before);
    });
  });

  describe("logTokens", () => {
    it("calls rpc with correct params", async () => {
      const { db, rpcCalls } = createMockSessionDb();
      const mod = createSessionModule(db);
      await mod.logTokens("sess-1", 100, 50);
      expect(rpcCalls).toHaveLength(1);
      expect(rpcCalls[0].fn).toBe("increment_session_tokens");
      expect(rpcCalls[0].args).toMatchObject({
        p_session_id: "sess-1",
        p_input: 100,
        p_output: 50,
      });
    });

    it("atomically increments token counts", async () => {
      const row = makeSessionRow({ id: "sess-1" });
      const { db, sessions } = createMockSessionDb([row]);
      const mod = createSessionModule(db);
      await mod.logTokens("sess-1", 100, 50);
      await mod.logTokens("sess-1", 200, 75);
      expect(sessions[0].token_input).toBe(300);
      expect(sessions[0].token_output).toBe(125);
    });
  });

  describe("endSession", () => {
    it("sets status=completed and ended_at", async () => {
      const row = makeSessionRow({ id: "sess-1", user_id: "user-1" });
      const { db, sessions } = createMockSessionDb([row]);
      const mod = createSessionModule(db);
      await mod.endSession("sess-1", "user-1");
      expect(sessions[0].status).toBe("completed");
      expect(sessions[0].ended_at).not.toBeNull();
    });

    it("stores summary when provided", async () => {
      const row = makeSessionRow({ id: "sess-1", user_id: "user-1" });
      const { db, sessions } = createMockSessionDb([row]);
      const mod = createSessionModule(db);
      await mod.endSession("sess-1", "user-1", "User worked on blog post");
      expect(sessions[0].summary).toBe("User worked on blog post");
    });

    it("does not end a session belonging to a different user", async () => {
      const row = makeSessionRow({ id: "sess-1", user_id: "user-1" });
      const { db, sessions } = createMockSessionDb([row]);
      const mod = createSessionModule(db);
      await mod.endSession("sess-1", "user-other");
      expect(sessions[0].status).toBe("active");
      expect(sessions[0].ended_at).toBeNull();
    });
  });

  describe("getExpiredSessions", () => {
    it("returns only sessions past the timeout", async () => {
      const fresh = makeSessionRow({
        id: "fresh",
        last_activity_at: new Date().toISOString(),
      });
      const expired = makeSessionRow({
        id: "expired",
        last_activity_at: new Date(Date.now() - TWO_HOURS_MS - 5000).toISOString(),
      });
      const { db } = createMockSessionDb([fresh, expired]);
      const mod = createSessionModule(db);
      const result = await mod.getExpiredSessions();
      expect(result.map((s) => s.id)).toContain("expired");
      expect(result.map((s) => s.id)).not.toContain("fresh");
    });

    it("returns empty array when no expired sessions", async () => {
      const { db } = createMockSessionDb();
      const mod = createSessionModule(db);
      const result = await mod.getExpiredSessions();
      expect(result).toEqual([]);
    });
  });

  describe("getSession", () => {
    it("returns null for non-existent ID", async () => {
      const { db } = createMockSessionDb();
      const mod = createSessionModule(db);
      const result = await mod.getSession("does-not-exist");
      expect(result).toBeNull();
    });

    it("returns session by ID", async () => {
      const row = makeSessionRow({ id: "sess-42" });
      const { db } = createMockSessionDb([row]);
      const mod = createSessionModule(db);
      const result = await mod.getSession("sess-42");
      expect(result?.id).toBe("sess-42");
    });
  });
});
