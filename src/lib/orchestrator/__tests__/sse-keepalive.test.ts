import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startSseKeepalive } from "../sse-keepalive";

// Minimal controller + encoder stand-ins (no need for real Web Stream / TextEncoder
// since the helper only calls .enqueue() + .encode()). Recording the arguments
// is what matters.
function makeController() {
  const calls: Uint8Array[] = [];
  return {
    calls,
    enqueue: vi.fn((chunk: Uint8Array) => {
      calls.push(chunk);
    }),
  };
}

function makeEncoder() {
  // Echo back what was encoded as a Uint8Array so callers can assert on the
  // raw bytes (we only care about the string content).
  return {
    encode: vi.fn((s: string) => new TextEncoder().encode(s)),
  };
}

function decodeCall(chunk: Uint8Array): string {
  return new TextDecoder().decode(chunk);
}

describe("startSseKeepalive", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("emits exactly one SSE comment ping after the default 15s interval", () => {
    const controller = makeController();
    const encoder = makeEncoder();

    startSseKeepalive(controller, encoder);

    // Just before the interval fires — no pings yet.
    vi.advanceTimersByTime(14_999);
    expect(controller.enqueue).not.toHaveBeenCalled();

    // Cross the interval boundary.
    vi.advanceTimersByTime(2);
    expect(controller.enqueue).toHaveBeenCalledTimes(1);

    const payload = decodeCall(controller.calls[0]);
    expect(payload.startsWith(":")).toBe(true);
    expect(payload.endsWith("\n\n")).toBe(true);
    expect(payload).toContain("keepalive");
  });

  it("emits pings every interval until stop() is called", () => {
    const controller = makeController();
    const encoder = makeEncoder();

    const { stop } = startSseKeepalive(controller, encoder, { intervalMs: 100 });

    vi.advanceTimersByTime(350);
    expect(controller.enqueue).toHaveBeenCalledTimes(3);

    stop();
    vi.advanceTimersByTime(1000);
    expect(controller.enqueue).toHaveBeenCalledTimes(3);
  });

  it("clears its own interval when the controller throws on enqueue (client disconnected)", () => {
    const encoder = makeEncoder();
    let callIndex = 0;
    const controller = {
      calls: [] as Uint8Array[],
      enqueue: vi.fn((chunk: Uint8Array) => {
        callIndex++;
        controller.calls.push(chunk);
        if (callIndex >= 2) {
          throw new TypeError("Controller is already closed");
        }
      }),
    };

    startSseKeepalive(controller, encoder, { intervalMs: 50 });

    vi.advanceTimersByTime(50);
    expect(controller.enqueue).toHaveBeenCalledTimes(1);

    // Second tick throws — helper should self-heal and stop.
    vi.advanceTimersByTime(50);
    expect(controller.enqueue).toHaveBeenCalledTimes(2);

    // Further advances produce no more calls.
    vi.advanceTimersByTime(500);
    expect(controller.enqueue).toHaveBeenCalledTimes(2);
  });

  it("calling stop() twice is a no-op", () => {
    const controller = makeController();
    const encoder = makeEncoder();

    const { stop } = startSseKeepalive(controller, encoder, { intervalMs: 100 });

    stop();
    expect(() => stop()).not.toThrow();

    vi.advanceTimersByTime(1000);
    expect(controller.enqueue).not.toHaveBeenCalled();
  });
});
