import { rankedHits, answerContext } from "../services/ranking.ts";
export { rankedHits };
import type { RetrievedChunk } from "../domain/retrieval.ts";
import type { EvaluationCase, Observation } from "./types.ts";

type Decision = {
  expected: EvaluationCase["expectedStatus"];
  actual: EvaluationCase["expectedStatus"];
};
const ratio = (a: number, b: number) => (b ? a / b : null);
export function decisionMetrics(rows: readonly Decision[]) {
  const positives = rows.filter((r) => r.expected === "answered"),
    negatives = rows.filter((r) => r.expected === "out_of_scope");
  const falseRefusals = positives.filter(
    (r) => r.actual === "out_of_scope",
  ).length;
  const falseAcceptances = negatives.filter(
    (r) => r.actual === "answered",
  ).length;
  const falseRefusalRate = ratio(falseRefusals, positives.length),
    falseAcceptanceRate = ratio(falseAcceptances, negatives.length);
  return {
    count: rows.length,
    supported: positives.length,
    unsupported: negatives.length,
    falseRefusals,
    falseAcceptances,
    falseRefusalRate,
    falseAcceptanceRate,
    accuracy: ratio(
      rows.length - falseRefusals - falseAcceptances,
      rows.length,
    ),
    balancedAccuracy:
      falseRefusalRate === null || falseAcceptanceRate === null
        ? null
        : 1 - (falseRefusalRate + falseAcceptanceRate) / 2,
  };
}
export function retrievalMetrics(
  item: EvaluationCase,
  hits: readonly RetrievedChunk[],
  topK: number,
) {
  return metricsForContext(item, rankedHits(hits, topK));
}

export function metricsForContext(item: EvaluationCase, ranked: readonly RetrievedChunk[]) {
  const matches = (
    hit: RetrievedChunk,
    span: EvaluationCase["evidence"][number],
  ) =>
    hit.courseId === item.courseId &&
    (!span.materialId || span.materialId === hit.materialId) &&
    hit.text.includes(span.quote);
  const relevant = ranked.map((hit) =>
    item.evidence.some((span) => matches(hit, span)),
  );
  const first = relevant.indexOf(true);
  return {
    evidenceRecall: item.evidence.length
      ? item.evidence.filter((span) => ranked.some((hit) => matches(hit, span)))
          .length / item.evidence.length
      : 0,
    chunkPrecision: ranked.length
      ? relevant.filter(Boolean).length / ranked.length
      : 0,
    reciprocalRank: first < 0 ? 0 : 1 / (first + 1),
  };
}
export function selectThreshold(
  cases: readonly EvaluationCase[],
  observations: readonly Observation[],
  thresholds: readonly number[],
  topK: number,
) {
  const calibration = cases.filter((c) => c.split === "calibration");
  const byId = new Map(observations.map((o) => [o.caseId, o]));
  const complete = calibration.every(
    (c) =>
      byId.has(c.id) &&
      (byId.get(c.id)!.retrievalCompleted ?? !byId.get(c.id)!.error),
  );
  const sweep = thresholds.map((threshold) => ({
    threshold,
    ...decisionMetrics(
      calibration.flatMap((item) => {
        const observation = byId.get(item.id);
        if (
          !observation ||
          !(observation.retrievalCompleted ?? !observation.error)
        )
          return [];
        return [
          {
            expected: item.expectedStatus,
            actual: answerContext(observation, topK, threshold).length
              ? ("answered" as const)
              : ("out_of_scope" as const),
          },
        ];
      }),
    ),
  }));
  const best = complete
    ? [...sweep]
        .filter((s) => s.balancedAccuracy !== null)
        .sort(
          (a, b) =>
            b.balancedAccuracy! - a.balancedAccuracy! ||
            a.falseAcceptances - b.falseAcceptances ||
            b.threshold - a.threshold,
        )[0]
    : undefined;
  return { threshold: best?.threshold ?? null, sweep };
}
