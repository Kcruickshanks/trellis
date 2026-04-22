/**
 * Unit tests for the WDK cursor store — the per-run `lastWdkIdx` cursor
 * used by reconnect flows to ask WDK to replay from the right position.
 *
 * The store writes to sessionStorage so the cursor survives a hard
 * refresh within the same tab (but not across tab-close, which is the
 * correct lifetime — stale cursors from closed sessions shouldn't leak
 * into new ones). Graceful fallback on storage errors (private mode,
 * quota, missing window).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { saveWdkCursor, restoreWdkCursor, clearWdkCursor } from "../wdk-cursor-store";

function makeMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => Array.from(map.keys())[i] ?? null,
    removeItem: (k) => {
      map.delete(k);
    },
    setItem: (k, v) => {
      map.set(k, v);
    },
  } satisfies Storage;
}

describe("wdk-cursor-store", () => {
  let realSessionStorage: Storage | undefined;

  beforeEach(() => {
    realSessionStorage = globalThis.sessionStorage;
    const mock = makeMockStorage();
    Object.defineProperty(globalThis, "sessionStorage", {
      value: mock,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (realSessionStorage !== undefined) {
      Object.defineProperty(globalThis, "sessionStorage", {
        value: realSessionStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  describe("saveWdkCursor + restoreWdkCursor round-trip", () => {
    it("restores a saved cursor value", () => {
      const ref = new Map<string, number>();
      saveWdkCursor("run-1", 42, ref);
      expect(restoreWdkCursor("run-1", ref)).toBe(42);
    });

    it("returns undefined for a runId that was never saved", () => {
      const ref = new Map<string, number>();
      expect(restoreWdkCursor("run-unknown", ref)).toBeUndefined();
    });

    it("prefers the in-memory ref over sessionStorage (faster, consistent)", () => {
      const ref = new Map<string, number>();
      ref.set("run-1", 100);
      sessionStorage.setItem("trellis:lastWdkIdx:run-1", "50");
      expect(restoreWdkCursor("run-1", ref)).toBe(100);
    });

    it("falls back to sessionStorage when the ref is empty (e.g., after refresh)", () => {
      const ref = new Map<string, number>();
      sessionStorage.setItem("trellis:lastWdkIdx:run-1", "250");
      const got = restoreWdkCursor("run-1", ref);
      expect(got).toBe(250);
      // And seeds the ref so subsequent reads are fast.
      expect(ref.get("run-1")).toBe(250);
    });

    it("ignores non-numeric sessionStorage values", () => {
      const ref = new Map<string, number>();
      sessionStorage.setItem("trellis:lastWdkIdx:run-1", "not-a-number");
      expect(restoreWdkCursor("run-1", ref)).toBeUndefined();
    });
  });

  describe("saveWdkCursor writes to sessionStorage", () => {
    it("writes the cursor to the per-run key", () => {
      const ref = new Map<string, number>();
      saveWdkCursor("run-1", 999, ref);
      expect(sessionStorage.getItem("trellis:lastWdkIdx:run-1")).toBe("999");
    });

    it("updates both the ref and sessionStorage on overwrite", () => {
      const ref = new Map<string, number>();
      saveWdkCursor("run-1", 10, ref);
      saveWdkCursor("run-1", 20, ref);
      expect(ref.get("run-1")).toBe(20);
      expect(sessionStorage.getItem("trellis:lastWdkIdx:run-1")).toBe("20");
    });
  });

  describe("graceful fallback when sessionStorage throws", () => {
    it("still updates the ref when setItem throws", () => {
      const ref = new Map<string, number>();
      const throwing: Storage = {
        ...makeMockStorage(),
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      };
      Object.defineProperty(globalThis, "sessionStorage", {
        value: throwing,
        configurable: true,
        writable: true,
      });

      expect(() => saveWdkCursor("run-1", 5, ref)).not.toThrow();
      expect(ref.get("run-1")).toBe(5);
    });

    it("returns ref value when getItem throws", () => {
      const ref = new Map<string, number>();
      ref.set("run-1", 7);
      const throwing: Storage = {
        ...makeMockStorage(),
        getItem: () => {
          throw new Error("SecurityError");
        },
      };
      Object.defineProperty(globalThis, "sessionStorage", {
        value: throwing,
        configurable: true,
        writable: true,
      });

      expect(restoreWdkCursor("run-1", ref)).toBe(7);
    });
  });

  describe("clearWdkCursor", () => {
    it("removes from both ref and sessionStorage", () => {
      const ref = new Map<string, number>();
      saveWdkCursor("run-1", 33, ref);
      clearWdkCursor("run-1", ref);
      expect(ref.has("run-1")).toBe(false);
      expect(sessionStorage.getItem("trellis:lastWdkIdx:run-1")).toBeNull();
    });

    it("is a no-op if the cursor never existed", () => {
      const ref = new Map<string, number>();
      expect(() => clearWdkCursor("run-unknown", ref)).not.toThrow();
    });
  });
});
