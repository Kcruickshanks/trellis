import { describe, it, expect } from "vitest";
import { messageIdFor, MESSAGES_NAMESPACE_UUID, uuid } from "../uuid";

/**
 * `messageIdFor` must be deterministic for the same inputs — that's the
 * load-bearing property behind:
 *   - addMessage's PK-collision retry safety (same inputs → same DB id),
 *   - SSE messageId ↔ DB id convergence (server emits the same id that
 *     the DB row stores, so client-side mount-hydrate + SSE replay
 *     deduplicate against a single identifier).
 *
 * Changing the namespace or the logicalKey format would silently break
 * both properties against rows already in the DB, so these pins also
 * guard against accidental namespace drift.
 */
describe("messageIdFor — deterministic UUIDv5 derivation", () => {
  it("returns the same UUID for the same (kind, runId) pair", () => {
    const a = messageIdFor("kickoff", "run-abc");
    const b = messageIdFor("kickoff", "run-abc");
    expect(a).toBe(b);
    // Shape: v5 UUID (hex + hyphens)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("returns different UUIDs for different kinds with the same runId", () => {
    const kickoff = messageIdFor("kickoff", "run-abc");
    const synthesis = messageIdFor("synthesis", "run-abc");
    const direct = messageIdFor("direct", "run-abc");
    const failure = messageIdFor("failure", "run-abc");
    const gap = messageIdFor("gap", "run-abc");
    // All distinct — kickoff and synthesis can legitimately coexist in
    // the same run (pre-Chunk-05 messages_wdk_dedup migration would have
    // collapsed them; UUIDv5 keyed on kind prevents that class of bug
    // structurally).
    const set = new Set([kickoff, synthesis, direct, failure, gap]);
    expect(set.size).toBe(5);
  });

  it("returns different UUIDs for different runIds with the same kind", () => {
    const a = messageIdFor("synthesis", "run-a");
    const b = messageIdFor("synthesis", "run-b");
    expect(a).not.toBe(b);
  });

  it("dispatch: returns the same UUID for the same (runId, agentId, revision) triple", () => {
    const a = messageIdFor("dispatch", "run-abc", "agent-x", 0);
    const b = messageIdFor("dispatch", "run-abc", "agent-x", 0);
    expect(a).toBe(b);
  });

  it("dispatch: different revisions of the same agent in the same run produce different UUIDs", () => {
    const original = messageIdFor("dispatch", "run-abc", "agent-x", 0);
    const rev1 = messageIdFor("dispatch", "run-abc", "agent-x", 1);
    const rev2 = messageIdFor("dispatch", "run-abc", "agent-x", 2);
    expect(original).not.toBe(rev1);
    expect(rev1).not.toBe(rev2);
    expect(original).not.toBe(rev2);
  });

  it("dispatch: different agents in the same run produce different UUIDs (even at revision 0)", () => {
    const alice = messageIdFor("dispatch", "run-abc", "agent-alice", 0);
    const bob = messageIdFor("dispatch", "run-abc", "agent-bob", 0);
    expect(alice).not.toBe(bob);
  });

  it("namespace UUID is frozen — namespace drift would silently break all existing rows", () => {
    // Guards against accidental namespace change. If this pin ever needs
    // to change, you must also plan a migration for all existing WDK-era
    // messages.id rows — do NOT silently update the namespace.
    expect(MESSAGES_NAMESPACE_UUID).toBe("8837db79-f11e-4852-bd6b-8d52cc350309");
  });
});

describe("uuid (non-deterministic random)", () => {
  it("returns a distinct UUID on each call", () => {
    const a = uuid();
    const b = uuid();
    expect(a).not.toBe(b);
    // Standard UUID v4-ish shape check
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});
