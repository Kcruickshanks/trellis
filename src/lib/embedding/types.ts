/** The embedding module interface — only module touching the Voyage AI API */
export interface EmbeddingModule {
  /**
   * Embed a single text, returns a 1024-dimension vector.
   * `signal` is combined with an internal 15s timeout backstop — the
   * request aborts on whichever fires first. Voyage hangs (network
   * blip, provider outage) that previously rode Vercel's 300s function
   * timeout now reject within 15s. See MEM-F1 in modular-audit-findings.md § 2.2.
   */
  embed(text: string, signal?: AbortSignal): Promise<number[]>;
  /** Embed multiple texts in batches of 128 (Voyage API limit). */
  embedBatch(texts: string[], signal?: AbortSignal): Promise<number[][]>;
}
