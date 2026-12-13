import type { IndexedChunk } from "./chunk.ts";

export interface SearchHit extends IndexedChunk {
  score: number;
  lexicalMatchCount?: number;
}
export interface RetrievalQuery {
  courseId: string;
  materialId?: string;
  vector: readonly number[];
  topK: number;
  minScore: number;
}

export interface RetrievalInput {
  signal?: AbortSignal;
  learnerId: string;
  courseId: string;
  question: string;
  /** Semantic search text, optionally enriched with the previous turn. */
  retrievalQuestion?: string;
}

export type RetrievedChunk = Omit<SearchHit, "embedding">;
export interface RetrievalResult {
  retrievalMode?: "overview" | "material";
  courseId: string;
  question: string;
  hits: RetrievedChunk[];
}
