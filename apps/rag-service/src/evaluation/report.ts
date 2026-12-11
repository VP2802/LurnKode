import { createHash } from "node:crypto";
import { answerContext } from "../services/ranking.ts";
import { verifyCitations } from "./citations.ts";
import {
  decisionMetrics,
  metricsForContext,
  selectThreshold,
} from "./metrics.ts";
import type { EvaluationDataset, EvaluationRun, HumanReview } from "./types.ts";

export const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const average = (values: number[]) =>
  values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : null;

export function buildReport(
  dataset: EvaluationDataset,
  run: EvaluationRun,
  thresholds: number[],
  reviews: HumanReview[] = [],
) {
  if (
    run.datasetId !== dataset.id ||
    run.datasetHash !== digest(dataset) ||
    run.mode !== "live"
  )
    throw new Error("Trace dataset/hash/mode mismatch");
  if (
    !Number.isSafeInteger(run.topK) ||
    run.topK < 1 ||
    run.topK > 100 ||
    !Number.isFinite(run.answerThreshold) ||
    run.answerThreshold < -1 ||
    run.answerThreshold > 1
  )
    throw new Error("Invalid trace retrieval config");
  if (
    !thresholds.length ||
    thresholds.some((t) => !Number.isFinite(t) || t < -1 || t > 1)
  )
    throw new Error("Invalid sweep thresholds");
  const byId = new Map(run.observations.map((o) => [o.caseId, o]));
  if (
    byId.size !== run.observations.length ||
    byId.size !== dataset.cases.length
  )
    throw new Error("Trace must include exactly one observation per case");
  const reviewById = new Map(reviews.map((r) => [r.caseId, r]));
  if (reviewById.size !== reviews.length)
    throw new Error("Duplicate human review");
  for (const review of reviews) {
    if (
      !byId.has(review.caseId) ||
      ![review.correctness, review.faithfulness, review.relevance].every(
        (v) => v === null || v === 0 || v === 1,
      )
    )
      throw new Error("Invalid human review");
  }
  for (const item of dataset.cases) {
    const o = byId.get(item.id);
    if (!o || !Array.isArray(o.hits)) throw new Error("Missing case trace");
    for (const h of o.hits) {
      if (
        !h ||
        typeof h.id !== "string" ||
        typeof h.text !== "string" ||
        h.courseId !== item.courseId ||
        !Number.isFinite(h.score) ||
        h.score < -1 ||
        h.score > 1
      )
        throw new Error("Invalid retrieval trace or cross-course hit");
    }
    if (
      o.answer &&
      (o.answer.courseId !== item.courseId ||
        o.answer.question !== item.question ||
        !["answered", "out_of_scope"].includes(o.answer.status) ||
        typeof o.answer.answer !== "string" ||
        !Array.isArray(o.answer.citations))
    )
      throw new Error("Invalid answer trace");
  }
  const calibration = selectThreshold(
    dataset.cases,
    run.observations,
    thresholds,
    run.topK,
  );
  const splitReport = (split: "calibration" | "test") => {
    const items = dataset.cases.filter((c) => c.split === split);
    const valid = items.filter((c) => !byId.get(c.id)!.error);
    const answered = valid.filter(
      (c) => byId.get(c.id)!.answer?.status === "answered",
    );
    const retrieved = items.filter(
      (c) => byId.get(c.id)!.retrievalCompleted ?? !byId.get(c.id)!.error,
    );
    const scored = retrieved
      .filter((c) => c.expectedStatus === "answered")
      .map((c) =>
        metricsForContext(
          c,
          answerContext(byId.get(c.id)!, run.topK, run.answerThreshold),
        ),
      );
    const raw = retrieved
      .filter((c) => c.expectedStatus === "answered")
      .map((c) => metricsForContext(c, answerContext(byId.get(c.id)!, run.topK)));
    const generated = valid.filter((c) => byId.get(c.id)!.answer);
    const gate = (threshold: number) =>
      decisionMetrics(
        retrieved.map((c) => ({
          expected: c.expectedStatus,
          actual: answerContext(byId.get(c.id)!, run.topK, threshold).length
            ? "answered"
            : "out_of_scope",
        })),
      );
    const quality = (key: "correctness" | "faithfulness" | "relevance") => {
      const values = answered
        .map((c) => reviewById.get(c.id)?.[key])
        .filter((v): v is 0 | 1 => v === 0 || v === 1);
      return {
        score: average(values),
        reviewed: values.length,
        totalAnswered: answered.length,
      };
    };
    return {
      cases: items.length,
      errors: items.length - valid.length,
      generated: generated.length,
      complete:
        valid.length === items.length && generated.length === items.length,
      completion: {
        retrieval: retrieved.length,
        modelOutputs: items.filter(
          (c) => byId.get(c.id)!.generationCompleted === true,
        ).length,
        modelOutputTracking: items.filter(
          (c) => byId.get(c.id)!.generationCompleted !== undefined,
        ).length,
        finalAnswers: generated.length,
        errors: items.length - valid.length,
        skipped: items.filter(
          (c) =>
            byId.get(c.id)!.errorCode === "SKIPPED" ||
            byId.get(c.id)!.error?.startsWith("Skipped"),
        ).length,
      },
      decisionReasons: generated.reduce<Record<string, number>>((counts, c) => {
        const reason = byId.get(c.id)!.diagnostic?.outcome ?? "unknown";
        counts[reason] = (counts[reason] ?? 0) + 1;
        return counts;
      }, {}),
      retrieval: {
        supportedCases: scored.length,
        rawEvidenceRecallAtK: average(raw.map((s) => s.evidenceRecall)),
        evidenceRecallAtK: average(scored.map((s) => s.evidenceRecall)),
        chunkPrecisionAtK: average(scored.map((s) => s.chunkPrecision)),
        mrr: average(scored.map((s) => s.reciprocalRank)),
      },
      currentRetrievalGate: gate(run.answerThreshold),
      candidateRetrievalGate:
        calibration.threshold === null ? null : gate(calibration.threshold),
      finalDecision: decisionMetrics(
        generated.map((c) => ({
          expected: c.expectedStatus,
          actual: byId.get(c.id)!.answer!.status,
        })),
      ),
      citationValidity: average(
        generated.map((c) =>
          Number(
            verifyCitations(
              byId.get(c.id)!.answer!,
              answerContext(byId.get(c.id)!, run.topK, run.answerThreshold),
            ),
          ),
        ),
      ),
      answerCitationValidity: average(
        answered.map((c) =>
          Number(
            verifyCitations(
              byId.get(c.id)!.answer!,
              answerContext(byId.get(c.id)!, run.topK, run.answerThreshold),
            ),
          ),
        ),
      ),
      humanAnswerQuality: {
        correctness: quality("correctness"),
        faithfulness: quality("faithfulness"),
        relevance: quality("relevance"),
      },
    };
  };
  return {
    datasetId: dataset.id,
    provenance: dataset.provenance,
    runHash: digest(run),
    config: run.config,
    currentThreshold: run.answerThreshold,
    topK: run.topK,
    calibration,
    warning:
      "Candidate threshold calibrates retrieval gating only, not final LLM refusals. Human quality scores require review; citation validity does not establish correctness.",
    calibrationResults: splitReport("calibration"),
    testResults: splitReport("test"),
  };
}
