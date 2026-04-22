import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createEmbeddingModule } from "../index";

const MOCK_VECTOR = new Array(1024).fill(0.1);

function makeMockFetch(status = 200, vectors?: number[][]) {
  return vi.fn().mockResolvedValue({
    ok: status === 200,
    status,
    json: async () => ({
      data: (vectors ?? [MOCK_VECTOR]).map((embedding) => ({ embedding })),
    }),
    text: async () => "error body",
  });
}

describe("createEmbeddingModule", () => {
  const originalEnv = process.env.VOYAGE_API_KEY;

  beforeEach(() => {
    process.env.VOYAGE_API_KEY = "test-key";
  });

  afterEach(() => {
    process.env.VOYAGE_API_KEY = originalEnv;
    vi.unstubAllGlobals();
  });

  it("throws if VOYAGE_API_KEY is missing", () => {
    delete process.env.VOYAGE_API_KEY;
    expect(() => createEmbeddingModule()).toThrow("VOYAGE_API_KEY");
  });

  it("embed() returns a number[] of length 1024", async () => {
    vi.stubGlobal("fetch", makeMockFetch(200, [MOCK_VECTOR]));
    const mod = createEmbeddingModule();
    const result = await mod.embed("hello world");
    expect(result).toHaveLength(1024);
    expect(result[0]).toBe(0.1);
  });

  it("embed() calls fetch once with correct payload", async () => {
    const mockFetch = makeMockFetch(200, [MOCK_VECTOR]);
    vi.stubGlobal("fetch", mockFetch);
    const mod = createEmbeddingModule();
    await mod.embed("test text");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    const body = JSON.parse(opts.body as string);
    expect(body.model).toBe("voyage-3-large");
    expect(body.input).toEqual(["test text"]);
  });

  it("embedBatch([]) returns []", async () => {
    vi.stubGlobal("fetch", makeMockFetch());
    const mod = createEmbeddingModule();
    const result = await mod.embedBatch([]);
    expect(result).toEqual([]);
  });

  it("embedBatch() with N < 128 makes exactly one fetch call", async () => {
    const texts = ["a", "b", "c"];
    const vectors = texts.map(() => MOCK_VECTOR);
    const mockFetch = makeMockFetch(200, vectors);
    vi.stubGlobal("fetch", mockFetch);
    const mod = createEmbeddingModule();
    const result = await mod.embedBatch(texts);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(3);
  });

  it("embedBatch() with N > 128 chunks into multiple fetch calls", async () => {
    const texts = new Array(130).fill("text");
    // First batch: 128 vectors, second batch: 2 vectors
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: new Array(128).fill({ embedding: MOCK_VECTOR }) }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: new Array(2).fill({ embedding: MOCK_VECTOR }) }),
      });
    vi.stubGlobal("fetch", mockFetch);
    const mod = createEmbeddingModule();
    const result = await mod.embedBatch(texts);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(130);
  });

  it("throws on non-200 API response with descriptive message", async () => {
    vi.stubGlobal("fetch", makeMockFetch(429));
    const mod = createEmbeddingModule();
    await expect(mod.embed("test")).rejects.toThrow("429");
  });

  describe("AbortSignal backstop (MEM-F1 plumb-through)", () => {
    it("forwards a caller signal combined with the 15s timeout into fetch()", async () => {
      // fetch resolves immediately — we're only verifying the signal argument shape.
      const mockFetch = makeMockFetch(200, [MOCK_VECTOR]);
      vi.stubGlobal("fetch", mockFetch);
      const mod = createEmbeddingModule();

      const controller = new AbortController();
      await mod.embed("test", controller.signal);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [, opts] = mockFetch.mock.calls[0] as [unknown, RequestInit];
      // The embedding module always passes a `signal` now — it's either the
      // caller's signal AND'd with the 15s timeout, or the timeout alone.
      expect(opts.signal).toBeInstanceOf(AbortSignal);
    });

    it("rejects when the caller signal aborts before fetch resolves", async () => {
      // Simulate a Voyage hang: fetch returns a promise that NEVER resolves
      // unless the signal aborts first. AbortSignal.any composes caller signal
      // with internal timeout; caller fires first → AbortError propagates.
      const hangingFetch = vi.fn().mockImplementation((_url, opts: RequestInit) => {
        return new Promise((_resolve, reject) => {
          opts.signal?.addEventListener("abort", () => {
            const err = new Error("The operation was aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      });
      vi.stubGlobal("fetch", hangingFetch);
      const mod = createEmbeddingModule();

      const controller = new AbortController();
      const promise = mod.embed("test", controller.signal);
      // Abort after a tick to prove the reject path fires from the signal,
      // not from the 15s timeout backstop.
      setTimeout(() => controller.abort(), 5);

      await expect(promise).rejects.toThrow(/aborted/i);
    });
  });
});
