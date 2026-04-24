import { v5 as uuidV5 } from "uuid";

/** Generate a random UUID, with fallback for non-HTTPS contexts where crypto.randomUUID is unavailable. */
export function uuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Fixed project-wide namespace for deterministic UUIDv5 derivation of the
 * `messages` table's primary key. Generated once (2026-04-23) via
 * `crypto.randomUUID()` and frozen here — changing it would break the
 * contract that replay of a WDK run's SSE events produces the same
 * messageId as the DB row previously persisted by that run.
 *
 * Used by `messageIdFor(kind, runId, agentId?, revision?)` below.
 */
export const MESSAGES_NAMESPACE_UUID = "8837db79-f11e-4852-bd6b-8d52cc350309";

/**
 * Compute a deterministic UUIDv5 for a logical message identity. Used by
 * both the server-side SSE emitters in `orchestrator/workflow-steps.ts`
 * (for the `messageId` field on agent_start/text/agent_done events) AND
 * the server-side `conversationModule.addMessage` calls (for the DB
 * row's `id`). Same inputs produce the same UUID, so:
 *
 *   1. Under WDK step retry, the retry's addMessage INSERT hits the
 *      PRIMARY KEY's unique constraint (23505) on the same id — the
 *      catch-and-re-SELECT in addMessage returns the existing row.
 *
 *   2. Under client-side SSE replay (e.g., CS-F3 mount-reconnect), the
 *      replayed agent_start carries the same messageId that mount-hydrate
 *      loaded from the DB as `messages.id` — sse-processor's messageId
 *      dedup at the setMessages reducer matches and no duplicate bubble
 *      is inserted.
 *
 * Structural form of logicalKey:
 *   - team-lead messages: `${kind}:${runId}`
 *     (kinds: "kickoff" | "synthesis" | "direct" | "gap" | "failure")
 *   - specialist messages: `dispatch:${runId}:${agentId}:${revision}`
 *     (agentId scopes to one specialist; revision distinguishes the
 *     original dispatch from Nth revision within one run)
 */
export function messageIdFor(
  kind: "kickoff" | "synthesis" | "direct" | "gap" | "failure" | "dispatch",
  runId: string,
  agentId?: string,
  revision?: number,
): string {
  const key =
    kind === "dispatch"
      ? `dispatch:${runId}:${agentId ?? ""}:${revision ?? 0}`
      : `${kind}:${runId}`;
  return uuidV5(key, MESSAGES_NAMESPACE_UUID);
}
