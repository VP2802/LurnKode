import type { RequestOptions } from "./requestOptions.ts";
export type EmbeddingPurpose = "document" | "query";

export interface EmbeddingProvider {
  embed(
    texts: readonly string[],
    purpose?: EmbeddingPurpose,
    options?: RequestOptions,
  ): Promise<number[][]>;
}
