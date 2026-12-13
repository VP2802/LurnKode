/** Shared deterministic thresholding, ranking and deduplication. */
export function rankedHits<
  T extends { id: string; score: number; lexicalMatchCount?: number },
>(
  hits: readonly T[],
  topK: number,
  threshold = -1,
): T[] {
  const seen = new Set<string>();
  return [...hits]
    .filter((hit) => hit.score >= threshold || (hit.lexicalMatchCount ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.lexicalMatchCount ?? 0) - (a.lexicalMatchCount ?? 0) ||
        b.score - a.score ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .filter((hit) => {
      if (seen.has(hit.id)) return false;
      seen.add(hit.id);
      return true;
    })
    .slice(0, topK);
}

/** Overview sources arrive in material order and have no similarity score. */
export function answerContext<T extends { id: string; score: number }>(
  result: { hits: T[]; retrievalMode?: "overview" | "material" },
  topK: number,
  threshold = -1,
): T[] {
  return (result.retrievalMode === "overview" || result.retrievalMode === "material") ? result.hits : rankedHits(result.hits, topK, threshold);
}
