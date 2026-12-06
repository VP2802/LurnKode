import type { IndexedChunk } from "../../domain/chunk.ts";
import type { RetrievalQuery, SearchHit } from "../../domain/retrieval.ts";
import {
  validateAndSnapshotChunks,
  validateSearchQuery,
} from "../../services/validation.ts";

/** Exact cosine search for a small local corpus; no database connection. */
export class LocalVectorIndex {
  private readonly chunks: IndexedChunk[];
  constructor(
    chunks: readonly IndexedChunk[],
    private readonly dimension: number,
  ) {
    const groups = new Map<string, IndexedChunk[]>();
    for (const chunk of chunks) {
      const key = JSON.stringify([chunk.materialId, chunk.versionKey]);
      groups.set(key, [...(groups.get(key) ?? []), chunk]);
    }
    this.chunks = [...groups.values()].flatMap((group) =>
      validateAndSnapshotChunks(
        group[0].materialId,
        group[0].versionKey,
        group,
        dimension,
      ),
    );
  }
  async getChunkById(id: string): Promise<IndexedChunk | null> {
    const chunk = this.chunks.find((chunk) => chunk.id === id);
    return chunk ? structuredClone(chunk) : null;
  }
  async courseOverview(courseId: string, limit: number) {
    return this.chunks.filter(chunk => chunk.courseId === courseId)
      .sort((a, b) => a.ordinal - b.ordinal || a.materialId.localeCompare(b.materialId))
      .slice(0, limit).map(chunk => structuredClone(chunk));
  }
  async search(query: RetrievalQuery): Promise<SearchHit[]> {
    const { courseId, vector, topK, minScore } = validateSearchQuery(
      query,
      this.dimension,
    );
    const norm = Math.hypot(...vector);
    return this.chunks
      .filter((chunk) => chunk.courseId === courseId)
      .map((chunk) => {
        const dot = chunk.embedding.reduce(
          (sum, value, i) => sum + value * vector[i],
          0,
        );
        const score = Math.max(
          -1,
          Math.min(1, dot / (norm * Math.hypot(...chunk.embedding))),
        );
        return { ...structuredClone(chunk), score };
      })
      .filter((hit) => hit.score >= minScore)
      .sort(
        (a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      )
      .slice(0, topK);
  }
}
