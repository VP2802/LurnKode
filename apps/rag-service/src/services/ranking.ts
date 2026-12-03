/** Shared deterministic thresholding, ranking and deduplication. */
export function rankedHits<T extends { id: string; score: number }>(
  hits: readonly T[],
  topK: number,
  threshold = -1,
): T[] {
  const seen = new Set<string>();
  return [...hits]
    .filter((hit) => hit.score >= threshold)
    .sort(
      (a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .filter((hit) => {
      if (seen.has(hit.id)) return false;
      seen.add(hit.id);
      return true;
    })
    .slice(0, topK);
}
