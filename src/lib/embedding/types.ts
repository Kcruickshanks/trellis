/** The embedding module interface — only module touching the Voyage AI API */
export interface EmbeddingModule {
  /** Embed a single text, returns a 1024-dimension vector */
  embed(text: string): Promise<number[]>;
  /** Embed multiple texts in batches of 128 (Voyage API limit) */
  embedBatch(texts: string[]): Promise<number[][]>;
}
