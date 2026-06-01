// @vitest-environment happy-dom

/**
 * React tests for the reconnect state machine (B3).
 *
 * Before this, `openReconnectStream` + `startTrackedReconnect` +
 * `handleRealtimeStateChange` lived inline in the 1,345-line ChatPanel and had
 * ZERO automated coverage — every fix (the 2026-04-22 duplicate-stream HAR, the
 * isLoading cancel-cascade, the terminal-Realtime hang) was verified only by
 * manual preview. Extracting them into `useReconnectManager` makes the
 * orchestration testable. These tests pin the invariants that broke before:
 *
 *   - A terminal Realtime status must NOT open a reconnect (it would hang on
 *     getReadable past the last event) and must clear isLoading.
 *   - At most ONE reconnect is live at a time — a new trigger cancels the prior
 *     one (the duplicate-stream root cause).
 *   - Cancelling aborts the in-flight fetch (so a "cancelled" reconnect stops
 *     delivering events).
 *   - A stream that closes WITHOUT a terminal sentinel chain-reconnects at
 *     cursor+1 (Vercel's ~120s streaming cap mid-run).
 *
 * The SSE event parsing itself is mocked here — it's covered exhaustively by
 * sse-processor.test.ts. This file tests the reconnect loop around it.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Mock } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePanelStore } from "@/stores/panel-store";

// Shared, hoisted state so the vi.mock factory and the tests can both reach the
// scripted per-stream processor behaviour.
const hoisted = vi.hoisted(() => ({
  script: [] as Array<{ sawTerminal: boolean; lastWdkIdx: number | undefined }>,
  callCount: { n: 0 },
  cleanups: [] as Mock[],
}));

vi.mock("../sse-processor", () => ({
  createSseProcessor: vi.fn(() => {
    const behavior = hoisted.script[hoisted.callCount.n] ?? {
      sawTerminal: true,
      lastWdkIdx: 0,
    };
    hoisted.callCount.n++;
    const cleanupAtStreamEnd = vi.fn();
    hoisted.cleanups.push(cleanupAtStreamEnd);
    return {
      processEvent: vi.fn(),
      cleanupAtStreamEnd,
      getLastWdkIdx: () => behavior.lastWdkIdx,
      getCurrentRunId: () => "run-1",
      getSawTerminal: () => behavior.sawTerminal,
    };
  }),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import {
  useReconnectManager,
  type ReconnectManagerDeps,
} from "../use-reconnect-manager";

/** A fetch Response whose body stream closes immediately (server sent nothing
 *  more — models the ~120s cap cutting a chunk, or a clean end). */
function emptyStreamResponse(): Response {
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.close();
    },
  });
  return { ok: true, body } as unknown as Response;
}

/** A fetch Response whose body stays open until its AbortSignal fires, then
 *  errors the stream with an AbortError — models a live reconnect that gets
 *  cancelled. */
function openUntilAbortResponse(signal: AbortSignal): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener("abort", () => {
        controller.error(
          new DOMException("The operation was aborted.", "AbortError"),
        );
      });
    },
  });
  return { ok: true, body } as unknown as Response;
}

let fetchUrls: string[];
let fetchSignals: AbortSignal[];

function makeDeps(
  overrides: Partial<ReconnectManagerDeps> = {},
): ReconnectManagerDeps {
  return {
    setMessages: vi.fn(),
    setHasStartedResponse: vi.fn(),
    setActiveSessionId: vi.fn(),
    setHasWorkflowRuns: vi.fn(),
    setIsLoading: vi.fn(),
    onConversationCreated: vi.fn(),
    justCreatedConvRef: { current: null },
    lastWdkIdxByRunRef: { current: new Map<string, number>() },
    ...overrides,
  };
}

beforeEach(() => {
  hoisted.script.length = 0;
  hoisted.callCount.n = 0;
  hoisted.cleanups.length = 0;
  fetchUrls = [];
  fetchSignals = [];
  try {
    window.sessionStorage.clear();
  } catch {
    /* ignore */
  }
  // Default fetch: record the call, return an immediately-closing stream.
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, opts?: { signal?: AbortSignal }) => {
      fetchUrls.push(url);
      if (opts?.signal) fetchSignals.push(opts.signal);
      return Promise.resolve(emptyStreamResponse());
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useReconnectManager — handleRealtimeStateChange", () => {
  it("does NOT open a reconnect on a terminal status, clears isLoading, and syncs run summary", () => {
    const deps = makeDeps();
    const summarySpy = vi.spyOn(usePanelStore.getState(), "updateRunSummary");
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.handleRealtimeStateChange("run-1", "done");

    expect(fetchUrls).toHaveLength(0);
    expect(deps.setIsLoading).toHaveBeenCalledWith(false);
    expect(summarySpy).toHaveBeenCalledWith("run-1", { status: "done" });
    summarySpy.mockRestore();
  });

  it("opens a reconnect at cursor+1 on a non-terminal status", async () => {
    const deps = makeDeps({
      lastWdkIdxByRunRef: { current: new Map([["run-1", 5]]) },
    });
    hoisted.script.push({ sawTerminal: true, lastWdkIdx: 6 });
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.handleRealtimeStateChange("run-1", "held");

    await vi.waitFor(() => expect(fetchUrls.length).toBeGreaterThan(0));
    expect(fetchUrls[0]).toContain("runId=run-1");
    expect(fetchUrls[0]).toContain("startIndex=6");
  });

  it("opens a reconnect at startIndex=0 when no cursor is known", async () => {
    const deps = makeDeps();
    hoisted.script.push({ sawTerminal: true, lastWdkIdx: 0 });
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.handleRealtimeStateChange("run-1", "running");

    await vi.waitFor(() => expect(fetchUrls.length).toBeGreaterThan(0));
    expect(fetchUrls[0]).toContain("startIndex=0");
  });
});

describe("useReconnectManager — single active reconnect", () => {
  it("cancels the previously-active reconnect when a new one starts", async () => {
    const deps = makeDeps();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, opts?: { signal?: AbortSignal }) => {
        fetchUrls.push(url);
        const signal = opts!.signal!;
        fetchSignals.push(signal);
        return Promise.resolve(openUntilAbortResponse(signal));
      }),
    );
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.startTrackedReconnect("run-1", 0, { label: "first" });
    await vi.waitFor(() => expect(fetchSignals).toHaveLength(1));
    expect(fetchSignals[0].aborted).toBe(false);

    // A second trigger must abort the first before opening its own.
    result.current.startTrackedReconnect("run-1", 0, { label: "second" });
    expect(fetchSignals[0].aborted).toBe(true);
  });

  it("cancelActiveReconnect aborts the in-flight fetch", async () => {
    const deps = makeDeps();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, opts?: { signal?: AbortSignal }) => {
        fetchUrls.push(url);
        const signal = opts!.signal!;
        fetchSignals.push(signal);
        return Promise.resolve(openUntilAbortResponse(signal));
      }),
    );
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.startTrackedReconnect("run-1", 3, {});
    await vi.waitFor(() => expect(fetchSignals).toHaveLength(1));
    expect(fetchSignals[0].aborted).toBe(false);

    result.current.cancelActiveReconnect();
    expect(fetchSignals[0].aborted).toBe(true);
  });

  it("the cleanup function returned by startTrackedReconnect aborts its fetch", async () => {
    const deps = makeDeps();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, opts?: { signal?: AbortSignal }) => {
        fetchUrls.push(url);
        const signal = opts!.signal!;
        fetchSignals.push(signal);
        return Promise.resolve(openUntilAbortResponse(signal));
      }),
    );
    const { result } = renderHook(() => useReconnectManager(deps));

    const cleanup = result.current.startTrackedReconnect("run-1", 0, {});
    await vi.waitFor(() => expect(fetchSignals).toHaveLength(1));

    cleanup();
    expect(fetchSignals[0].aborted).toBe(true);
  });

  it("runs the live processor's cleanupAtStreamEnd when a reconnect is aborted mid-stream", async () => {
    // The leak guard: a cancelled reconnect (the routine single-active
    // rotation) must stop its processor's rAF reveal loop. The finally calls
    // activeProcessor.cleanupAtStreamEnd() even though the abort skips the
    // normal end-of-stream cleanup. Without it, the loop spins forever.
    const deps = makeDeps();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, opts?: { signal?: AbortSignal }) => {
        fetchUrls.push(url);
        const signal = opts!.signal!;
        fetchSignals.push(signal);
        return Promise.resolve(openUntilAbortResponse(signal));
      }),
    );
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.startTrackedReconnect("run-1", 0, {});
    await vi.waitFor(() => expect(hoisted.cleanups).toHaveLength(1));
    expect(hoisted.cleanups[0]).not.toHaveBeenCalled();

    result.current.cancelActiveReconnect();

    await vi.waitFor(() => expect(hoisted.cleanups[0]).toHaveBeenCalled());
  });
});

describe("useReconnectManager — chain reconnect", () => {
  it("reconnects at lastIdx+1 when a stream closes without a terminal sentinel", async () => {
    const deps = makeDeps();
    // First chunk closes without a terminal (sawTerminal=false) at idx 10 →
    // chain at 11. Second chunk sees the terminal and stops.
    hoisted.script.push({ sawTerminal: false, lastWdkIdx: 10 });
    hoisted.script.push({ sawTerminal: true, lastWdkIdx: 20 });
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.startTrackedReconnect("run-1", 0, { label: "continuity" });

    await vi.waitFor(() => expect(fetchUrls.length).toBe(2));
    expect(fetchUrls[0]).toContain("startIndex=0");
    expect(fetchUrls[1]).toContain("startIndex=11");
  });

  it("clears isLoading after a terminal sentinel is observed", async () => {
    const deps = makeDeps();
    hoisted.script.push({ sawTerminal: true, lastWdkIdx: 4 });
    const { result } = renderHook(() => useReconnectManager(deps));

    result.current.startTrackedReconnect("run-1", 0, {});

    await vi.waitFor(() =>
      expect(deps.setIsLoading).toHaveBeenCalledWith(false),
    );
  });
});
