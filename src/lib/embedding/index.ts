import type { EmbeddingModule } from "./types";

const VOYAGE_API_URL = "https://api.voyageai.com/v1/embeddings";
const VOYAGE_MODEL = "voyage-3-large";
const BATCH_SIZE = 128; // Voyage API limit

/**
 * Request timeout backstop. Previous version had none — a Voyage hang
 * rode Vercel's ~300s function timeout and blocked the user-facing chat
 * flow (MEM-F1 in the modular audit). 15s is generous relative to the
 * API's steady-state latency (<500ms) so well-behaved calls never trip it.
 */
const VOYAGE_TIMEOUT_MS = 15_000;

interface VoyageResponse {
  data: Array<{ embedding: number[] }>;
}

/**
 * Combine the caller's optional AbortSignal with the internal timeout
 * backstop. On either signal firing, the fetch aborts and `fetch()` rejects
 * with an AbortError.
 */
function buildVoyageSignal(callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(VOYAGE_TIMEOUT_MS);
  return callerSignal
    ? AbortSignal.any([callerSignal, timeoutSignal])
    : timeoutSignal;
}

export function createEmbeddingModule(): EmbeddingModule {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) {
    throw new Error("VOYAGE_API_KEY environment variable is required");
  }

  async function callVoyage(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    const response = await fetch(VOYAGE_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: VOYAGE_MODEL,
        input: texts,
        output_dimension: 1024,
      }),
      signal: buildVoyageSignal(signal),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "(unreadable)");
      throw new Error(`Voyage AI API error ${response.status}: ${body}`);
    }

    const json = (await response.json()) as VoyageResponse;
    return json.data.map((item) => item.embedding);
  }

  async function embed(text: string, signal?: AbortSignal): Promise<number[]> {
    const results = await callVoyage([text], signal);
    const vector = results[0];
    if (!vector) throw new Error("Voyage AI returned no embedding for the provided text");
    return vector;
  }

  async function embedBatch(texts: string[], signal?: AbortSignal): Promise<number[][]> {
    if (texts.length === 0) return [];

    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const batchResults = await callVoyage(batch, signal);
      results.push(...batchResults);
    }
    return results;
  }

  return { embed, embedBatch };
}
