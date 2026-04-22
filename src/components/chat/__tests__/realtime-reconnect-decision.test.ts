import { describe, it, expect } from "vitest";
import { isTerminalRunStatus } from "../realtime-reconnect-decision";

describe("isTerminalRunStatus", () => {
  // The four terminal statuses — all four MUST return true. Returning false
  // for any of these reintroduces the chat-input-stuck bug Kyle reported on
  // 2026-04-22 (HAR: brokenChatHar.ha): Realtime delivers a running→done
  // transition after the run finalizes; if the handler treats it as non-
  // terminal, it opens `/api/chat/stream?startIndex=past-terminal` which
  // hangs until `maxDuration=300s` with `isLoading=true` the whole time.
  it.each(["done", "failed", "cancelled", "abandoned"] as const)(
    "returns true for terminal status %s (opens no reconnect)",
    (status) => {
      expect(isTerminalRunStatus(status)).toBe(true);
    },
  );

  // The non-terminal statuses where a reconnect is genuinely needed — the
  // stream may be missing events because of WDK's invocation-scoped reader
  // behavior at step boundaries.
  it.each(["running", "held", "awaiting_gap"] as const)(
    "returns false for mid-run status %s (reconnect opens as before)",
    (status) => {
      expect(isTerminalRunStatus(status)).toBe(false);
    },
  );

  it("returns false for an unknown status string (defensive default)", () => {
    // A status the backend hasn't taught the client about yet: default to
    // non-terminal so we keep the safer "open a reconnect" behavior. The
    // reconnect will either find new events (good) or finish quickly with
    // an empty stream (also fine — openReconnectStream's finally clears
    // isLoading). Defaulting the other way (treating unknowns as terminal)
    // would risk skipping a legitimate mid-run reconnect.
    expect(isTerminalRunStatus("some_future_status")).toBe(false);
    expect(isTerminalRunStatus("")).toBe(false);
  });
});
