import type { EmbeddingModule } from "./types";

const VOYAGE_API_URL = "https://api.voyageai.com/v1/embeddings";
const VOYAGE_MODEL = "voyage-3-large";
const BATCH_SIZE = 128; // Voyage API limit

interface VoyageResponse {
  data: Array<{ embedding: number[] }>;
}

export function createEmbeddingModule(): EmbeddingModule {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) {
    throw new Error("VOYAGE_API_KEY environment variable is required");
  }

  async function callVoyage(texts: string[]): Promise<number[][]> {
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
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "(unreadable)");
      throw new Error(`Voyage AI API error ${response.status}: ${body}`);
    }

    const json = (await response.json()) as VoyageResponse;
    return json.data.map((item) => item.embedding);
  }

  async function embed(text: string): Promise<number[]> {
    const results = await callVoyage([text]);
    const vector = results[0];
    if (!vector) throw new Error("Voyage AI returned no embedding for the provided text");
    return vector;
  }

  async function embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const batchResults = await callVoyage(batch);
      results.push(...batchResults);
    }
    return results;
  }

  return { embed, embedBatch };
}
