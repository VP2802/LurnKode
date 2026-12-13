import { expect, test } from "bun:test";
import {
  retrievalMetrics,
  decisionMetrics,
  selectThreshold,
} from "../src/evaluation/metrics.ts";
import { parseDataset } from "../src/evaluation/dataset.ts";
import type { EvaluationCase } from "../src/evaluation/types.ts";
import type { RetrievedChunk } from "../src/domain/retrieval.ts";

const courseId = "22222222-2222-4222-8222-222222222222";
const question: EvaluationCase = {
  id: "one",
  group: "variables",
  split: "calibration",
  courseId,
  question: "Explain assignment",
  expectedStatus: "answered",
  referenceAnswer: "Assignment binds a name.",
  evidence: [{ quote: "Assignment binds a name." }],
};
const hit = (id: string, text: string, score: number): RetrievedChunk => ({
  id,
  text,
  score,
  courseId,
  materialId: courseId,
  chapterId: courseId,
  lessonId: courseId,
  versionKey: "v1",
  ordinal: 0,
  headingPath: "Variables",
  startOffset: 0,
  endOffset: text.length,
  fileName: null,
  materialTitle: "Python",
});

test("retrieval uses gold evidence rather than matching headings or answer text", () => {
  const result = retrievalMetrics(
    question,
    [
      hit("bad", "Unrelated text", 0.9),
      hit("good", "Assignment binds a name.", 0.8),
    ],
    2,
  );
  expect(result).toEqual({
    evidenceRecall: 1,
    chunkPrecision: 0.5,
    reciprocalRank: 0.5,
  });
  expect(retrievalMetrics(question, [], 2)).toEqual({
    evidenceRecall: 0,
    chunkPrecision: 0,
    reciprocalRank: 0,
  });
});
test("multiple required evidence spans must all be recovered", () => {
  const item = {
    ...question,
    evidence: [...question.evidence, { quote: "Another required fact." }],
  };
  expect(
    retrievalMetrics(item, [hit("one", "Assignment binds a name.", 0.8)], 5)
      .evidenceRecall,
  ).toBe(0.5);
});
test("decision metrics separate false acceptance from false refusal and leave empty denominators null", () => {
  const result = decisionMetrics([
    { expected: "answered", actual: "out_of_scope" },
    { expected: "out_of_scope", actual: "answered" },
  ]);
  expect(result.falseRefusalRate).toBe(1);
  expect(result.falseAcceptanceRate).toBe(1);
  expect(decisionMetrics([]).balancedAccuracy).toBeNull();
});
test("threshold selection uses calibration only, even if test favors another threshold", () => {
  const oos = {
    ...question,
    id: "negative",
    group: "outside",
    expectedStatus: "out_of_scope" as const,
    evidence: [],
  };
  const heldout = {
    ...question,
    id: "test",
    group: "heldout",
    split: "test" as const,
  };
  const cases = [question, oos, heldout];
  const observations = [
    { caseId: "one", hits: [hit("p", "Assignment binds a name.", 0.8)] },
    { caseId: "negative", hits: [hit("n", "Noise", 0.4)] },
    { caseId: "test", hits: [hit("t", "Assignment binds a name.", 0.3)] },
  ];
  expect(selectThreshold(cases, observations, [0.2, 0.6], 5).threshold).toBe(
    0.6,
  );
});
test("missing negative examples cannot produce a recommended threshold", () => {
  expect(
    selectThreshold([question], [{ caseId: "one", hits: [] }], [0.5], 5)
      .threshold,
  ).toBeNull();
});
test("dataset validation rejects paraphrase groups crossing calibration/test and duplicate questions", () => {
  expect(() =>
    parseDataset({
      id: "test",
      provenance: "authored",
      cases: [
        question,
        { ...question, id: "two", split: "test", question: "Paraphrase" },
      ],
    }),
  ).toThrow();
  expect(() =>
    parseDataset({
      id: "test",
      provenance: "authored",
      cases: [question, { ...question, id: "two" }],
    }),
  ).toThrow();
  expect(() =>
    parseDataset({
      id: "test",
      provenance: "authored",
      cases: [{ ...question, evidence: [] }],
    }),
  ).toThrow();
});

import { buildReport, digest } from "../src/evaluation/report.ts";
import type {
  EvaluationDataset,
  EvaluationRun,
} from "../src/evaluation/types.ts";

test("a correct citation never becomes an automatic answer-correctness score", () => {
  const dataset: EvaluationDataset = {
    id: "quality",
    provenance: "authored",
    cases: [question],
  };
  const source = hit("good", "Assignment binds a name.", 0.8);
  const run: EvaluationRun = {
    datasetId: dataset.id,
    datasetHash: digest(dataset),
    mode: "live",
    createdAt: "2026-11-21",
    topK: 5,
    answerThreshold: 0.55,
    config: {},
    observations: [
      {
        caseId: question.id,
        hits: [source],
        answer: {
          courseId,
          question: question.question,
          status: "answered",
          answer: "An unrelated false assertion.",
          citations: [
            {
              chunkId: source.id,
              materialId: courseId,
              courseId,
              chapterId: courseId,
              lessonId: courseId,
              versionKey: "v1",
              fileName: null,
              headingPath: "Variables",
              snippet: source.text,
              materialTitle: "Python",
            },
          ],
        },
      },
    ],
  };
  const report = buildReport(dataset, run, [0.55]);
  expect(report.calibrationResults.citationValidity).toBe(1);
  expect(
    report.calibrationResults.humanAnswerQuality.correctness.score,
  ).toBeNull();
  const reviewed = buildReport(
    dataset,
    run,
    [0.55],
    [
      {
        caseId: question.id,
        correctness: 0,
        faithfulness: 0,
        relevance: 0,
        notes: "Unsupported assertion",
      },
    ],
  );
  expect(reviewed.calibrationResults.humanAnswerQuality.correctness.score).toBe(
    0,
  );
  expect(() =>
    buildReport(dataset, { ...run, datasetHash: "other" }, [0.55]),
  ).toThrow();
  expect(() =>
    buildReport(dataset, { ...run, observations: [] }, [0.55]),
  ).toThrow();
  expect(() => buildReport(dataset, run, [2])).toThrow();
});

test("provider failures are reported as errors, never successful refusals", () => {
  const dataset: EvaluationDataset = {
    id: "failure",
    provenance: "authored",
    cases: [question],
  };
  const run: EvaluationRun = {
    datasetId: dataset.id,
    datasetHash: digest(dataset),
    mode: "live",
    createdAt: "2026-11-21",
    topK: 5,
    answerThreshold: 0.55,
    config: {},
    observations: [
      { caseId: question.id, hits: [], error: "provider unavailable" },
    ],
  };
  const report = buildReport(dataset, run, [0.55]);
  expect(report.calibration.threshold).toBeNull();
  expect(report.calibrationResults.errors).toBe(1);
  expect(report.calibrationResults.complete).toBe(false);
  expect(report.calibrationResults.finalDecision.count).toBe(0);
  expect(report.calibrationResults.finalDecision.accuracy).toBeNull();
});

test("traces cannot credit a relevant chunk from a different course", () => {
  const dataset: EvaluationDataset = {
    id: "scope",
    provenance: "authored",
    cases: [question],
  };
  const run: EvaluationRun = {
    datasetId: dataset.id,
    datasetHash: digest(dataset),
    mode: "live",
    createdAt: "2026-11-21",
    topK: 5,
    answerThreshold: 0.55,
    config: {},
    observations: [
      {
        caseId: question.id,
        hits: [
          {
            ...hit("good", "Assignment binds a name.", 0.8),
            courseId: "other",
          },
        ],
      },
    ],
  };
  expect(() => buildReport(dataset, run, [0.55])).toThrow();
});

test("overview traces keep the same evidence window as chat when scored", () => {
  const overviewQuestion = { ...question, question: "Tổng hợp kiến thức môn học" };
  const dataset: EvaluationDataset = {id:"overview", provenance:"authored", cases:[overviewQuestion]};
  const sources = [hit("z","Other source",0),hit("a", question.evidence[0].quote,0)];
  const run: EvaluationRun = {datasetId:dataset.id,datasetHash:digest(dataset),mode:"live",
    createdAt:"2026-12-04",topK:1,answerThreshold:0.55,config:{},
    observations:[{caseId:question.id,hits:sources,retrievalMode:"overview"}]};
  const report = buildReport(dataset, run, [0.55]);
  expect(report.calibrationResults.retrieval.evidenceRecallAtK).toBe(1);
  expect(report.calibrationResults.retrieval.mrr).toBe(0.5);
  expect(report.calibrationResults.currentRetrievalGate.falseRefusals).toBe(0);
});
