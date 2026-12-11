import { writeJson } from "../infra/files/jsonFile.ts";
import { buildReport, digest } from "./report.ts";
import type { EvaluationDataset, EvaluationRun, HumanReview } from "./types.ts";

import { DEFAULT_THRESHOLDS } from "./config.ts";
export async function writeEvaluationArtifacts(
  dataset: EvaluationDataset,
  run: EvaluationRun,
  prefix: string,
  options: { thresholds?: number[]; reviews?: HumanReview[] } = {},
) {
  const report = buildReport(
    dataset,
    run,
    options.thresholds ?? DEFAULT_THRESHOLDS,
    options.reviews,
  );
  const observations = new Map(
    run.observations.map((item) => [item.caseId, item]),
  );
  const template = {
    runHash: digest(run),
    reviews: dataset.cases.map((item) => ({
      caseId: item.id,
      question: item.question,
      referenceAnswer: item.referenceAnswer,
      expectedStatus: item.expectedStatus,
      evidence: item.evidence,
      answer: observations.get(item.id)?.answer ?? null,
      correctness: null,
      faithfulness: null,
      relevance: null,
      notes: "",
    })),
  };
  await writeJson(`${prefix}.traces.json`, run, true);
  await writeJson(`${prefix}.report.json`, report, true);
  await writeJson(`${prefix}.review-template.json`, template, true);
  return report;
}
