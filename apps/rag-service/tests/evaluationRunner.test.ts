import { expect, test } from "bun:test";
import { runEvaluation } from "../src/evaluation/runner.ts";
import type { EvaluationDataset } from "../src/evaluation/types.ts";
const courseId = "11111111-1111-4111-8111-111111111111";
const dataset: EvaluationDataset = {
  id: "runner-test",
  provenance: "authored",
  cases: ["one", "two", "three"].map((id, i) => ({
    id,
    group: id,
    split: i ? "test" : "calibration",
    courseId,
    question: id,
    expectedStatus: "out_of_scope",
    referenceAnswer: "No evidence",
    evidence: [],
  })),
};

test("evaluation uses one retrieval per case and emits a complete replayable run", async () => {
  let retrieves = 0,
    answers = 0;
  const run = await runEvaluation(
    dataset,
    {
      config: { topK: 5, minScore: 0.55 },
      retrieve: async (question) => {
        retrieves++;
        return { courseId, question, hits: [] };
      },
      answerRetrieved: async (result) => {
        answers++;
        return {
          ...result,
          status: "out_of_scope",
          answer: "No evidence",
          citations: [],
        };
      },
    },
    {},
  );
  expect(retrieves).toBe(3);
  expect(answers).toBe(3);
  expect(run.observations).toHaveLength(3);
  expect(
    run.observations.every((o) => o.answer?.status === "out_of_scope"),
  ).toBe(true);
});
test("one provider failure stops remaining paid calls without pretending they were refused", async () => {
  let retrieves = 0,
    answers = 0;
  const run = await runEvaluation(
    dataset,
    {
      config: { topK: 5, minScore: 0.55 },
      retrieve: async () => {
        retrieves++;
        throw new Error("secret provider detail");
      },
      answerRetrieved: async () => {
        answers++;
        throw new Error("not called");
      },
    },
    {},
  );
  expect(retrieves).toBe(1);
  expect(answers).toBe(0);
  expect(run.observations.every((o) => !!o.error && !o.answer)).toBe(true);
  expect(JSON.stringify(run)).not.toContain("secret provider detail");
});

test("cancelling an evaluation keeps completed traces and skips remaining model calls", async () => {
  const controller = new AbortController();
  let requests = 0;
  const run = await runEvaluation(
    dataset,
    {
      config: { topK: 5, minScore: 0.55 },
      retrieve: async (question, _, __, signal) => {
        expect(signal).toBe(controller.signal);
        requests++;
        return { courseId, question, hits: [] };
      },
      answerRetrieved: async (result) => ({
        ...result,
        status: "out_of_scope",
        answer: "No evidence",
        citations: [],
      }),
    },
    {},
    () => controller.abort(),
    { signal: controller.signal, intervalMs: 1 },
  );
  expect(requests).toBe(1);
  expect(run.observations[0].answer?.status).toBe("out_of_scope");
  expect(run.observations[1].error).toBe("Request cancelled");
  expect(run.observations[2].error).toContain("Skipped");
});

test("evaluation captures the model candidate and final decision reason separately", async () => {
  const candidate = {
    status: "out_of_scope" as const,
    answer: "",
    citedChunkIds: [],
    evidence: [],
  };
  const run = await runEvaluation(
    dataset,
    {
      config: { topK: 5, minScore: 0.55 },
      retrieve: async (question) => ({ courseId, question, hits: [] }),
      answerRetrieved: async (result, _signal, onDiagnostic) => {
        onDiagnostic?.({ outcome: "model_refusal", candidate });
        return {
          ...result,
          status: "out_of_scope",
          answer: "No evidence",
          citations: [],
        };
      },
    },
    {},
  );
  expect(run.observations[0]).toMatchObject({
    retrievalCompleted: true,
    generationCompleted: true,
    diagnostic: { outcome: "model_refusal", candidate },
  });
});

test("generation failure retains completed retrieval and reports separate stage coverage", async () => {
  const { ProviderFailure } = await import("../src/domain/errors.ts");
  const { buildReport } = await import("../src/evaluation/report.ts");
  const run = await runEvaluation(
    dataset,
    {
      config: { topK: 5, minScore: 0.55 },
      retrieve: async (question) => ({ courseId, question, hits: [] }),
      answerRetrieved: async () => {
        throw new ProviderFailure("unavailable", 1);
      },
    },
    {},
  );
  expect(run.observations[0]).toMatchObject({
    retrievalCompleted: true,
    generationCompleted: false,
    errorCode: "MODEL_UNAVAILABLE",
  });
  expect(run.observations[1]).toMatchObject({
    retrievalCompleted: false,
    generationCompleted: false,
    errorCode: "SKIPPED",
  });
  const report = buildReport(dataset, run, [0.55]);
  expect(report.calibrationResults.completion).toMatchObject({
    retrieval: 1,
    modelOutputs: 0,
    finalAnswers: 0,
    errors: 1,
  });
  expect(report.calibrationResults.currentRetrievalGate.count).toBe(1);
  expect(report.calibrationResults.finalDecision.count).toBe(0);
  expect(report.calibrationResults.answerCitationValidity).toBeNull();
});

test("resume reuses successful cases and rejects incompatible runs before any provider request", async () => {
  let requests = 0;
  const engine = {
    config: { topK: 5, minScore: 0.55 },
    retrieve: async (question: string) => {
      requests++;
      return { courseId, question, hits: [] };
    },
    answerRetrieved: async (result: {
      courseId: string;
      question: string;
    }) => ({
      ...result,
      status: "out_of_scope" as const,
      answer: "No evidence",
      citations: [],
    }),
  };
  const original = await runEvaluation(dataset, engine, { pipeline: "v1" });
  const partial = {
    ...original,
    observations: original.observations.map((o, i) =>
      i === 1 ? { caseId: o.caseId, hits: [], error: "Temporary failure" } : o,
    ),
  };
  requests = 0;
  const resumed = await runEvaluation(
    dataset,
    engine,
    { pipeline: "v1" },
    undefined,
    { previousRun: partial },
  );
  expect(requests).toBe(1);
  expect(resumed.observations[0]).toEqual(original.observations[0]);
  expect(resumed.continuedFrom?.retainedCaseIds).toEqual(["one", "three"]);
  requests = 0;
  await expect(
    runEvaluation(dataset, engine, { pipeline: "v2" }, undefined, {
      previousRun: partial,
    }),
  ).rejects.toThrow("Resume");
  expect(requests).toBe(0);
});
