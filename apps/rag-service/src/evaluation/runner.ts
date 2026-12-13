import { performance } from "node:perf_hooks";
import type {
  CourseAnswer,
  AnswerDiagnostic,
} from "../services/answerService.ts";
import type { RetrievalResult } from "../domain/retrieval.ts";
import type { EvaluationDataset, EvaluationRun, Observation } from "./types.ts";
import { buildReport, digest } from "./report.ts";
import {
  InvalidOutput,
  ProviderFailure,
  RequestCancelled,
} from "../domain/errors.ts";
import { throwIfCancelled } from "../services/cancellation.ts";

interface EvaluationEngine {
  retrieve(
    question: string,
    collectionId: string,
    minScore?: number,
    signal?: AbortSignal,
  ): Promise<RetrievalResult>;
  answerRetrieved(
    result: RetrievalResult,
    signal?: AbortSignal,
    onDiagnostic?: (event: AnswerDiagnostic) => void,
  ): Promise<CourseAnswer>;
  config: { topK: number; minScore: number };
}

/** Validate a continuation before loading an index that might require paid embeddings. */
export function validateEvaluationResume(
  dataset: EvaluationDataset,
  previous: EvaluationRun,
  metadata: Record<string, unknown>,
  config: EvaluationEngine["config"],
) {
  if (
    digest(previous.config) !== digest(metadata) ||
    previous.topK !== config.topK ||
    previous.answerThreshold !== config.minScore
  )
    throw new Error(
      "Resume requires the same corpus, models and pipeline configuration",
    );
  buildReport(dataset, previous, [config.minScore]);
}

/** One retrieval and at most one generation per case; fail fast on dependency errors. */
export async function runEvaluation(
  dataset: EvaluationDataset,
  engine: EvaluationEngine,
  metadata: Record<string, unknown>,
  onResult?: (observation: Observation) => void,
  options: {
    signal?: AbortSignal;
    intervalMs?: number;
    previousRun?: EvaluationRun;
  } = {},
): Promise<EvaluationRun> {
  const intervalMs = options.intervalMs ?? 0;
  if (!Number.isFinite(intervalMs) || intervalMs < 0 || intervalMs > 60000)
    throw new Error("Evaluation interval must be between 0 and 60000 ms");
  const observations: Observation[] = [];
  const retained = new Map<string, Observation>();
  if (options.previousRun) {
    const previous = options.previousRun;
    validateEvaluationResume(dataset, previous, metadata, engine.config);
    for (const observation of previous.observations)
      if (observation.answer && !observation.error)
        retained.set(observation.caseId, observation);
  }
  let failed = false;
  for (const item of dataset.cases) {
    const reused = retained.get(item.id);
    if (reused) {
      observations.push(reused);
      onResult?.(reused);
      continue;
    }
    const start = performance.now();
    let observation: Observation;
    if (failed)
      observation = {
        caseId: item.id,
        hits: [],
        error: "Skipped after dependency failure to avoid extra provider calls",
        errorCode: "SKIPPED",
        retrievalCompleted: false,
        generationCompleted: false,
      };
    else {
      let hits: Observation["hits"] = [];
      let retrievalMode: Observation["retrievalMode"];
      let retrievalCompleted = false;
      let diagnostic: AnswerDiagnostic | undefined;
      try {
        throwIfCancelled(options.signal);
        if (observations.length && intervalMs) {
          const { setTimeout } = await import("node:timers/promises");
          await setTimeout(intervalMs, undefined, { signal: options.signal });
        }
        const result = await engine.retrieve(
          item.question,
          item.courseId,
          -1,
          options.signal,
        );
        hits = result.hits;
        retrievalMode = result.retrievalMode;
        retrievalCompleted = true;
        const answer = await engine.answerRetrieved(
          result,
          options.signal,
          (event) => {
            diagnostic = event;
          },
        );
        observation = {
          caseId: item.id,
          hits,
          retrievalMode,
          answer,
          durationMs: performance.now() - start,
          retrievalCompleted,
          generationCompleted:
            diagnostic?.candidate !== undefined || answer.status === "answered",
          diagnostic,
        };
      } catch (error) {
        failed = true;
        observation = {
          caseId: item.id,
          hits,
          retrievalMode,
          error:
            options.signal?.aborted || error instanceof RequestCancelled
              ? "Request cancelled"
              : error instanceof ProviderFailure
                ? `Provider failure: ${error.kind}`
                : "Provider or pipeline failure",
          durationMs: performance.now() - start,
          retrievalCompleted,
          generationCompleted: diagnostic?.candidate !== undefined,
          diagnostic,
          errorCode:
            options.signal?.aborted || error instanceof RequestCancelled
              ? "REQUEST_CANCELLED"
              : error instanceof ProviderFailure
                ? `MODEL_${error.kind.toUpperCase()}`
                : error instanceof InvalidOutput
                  ? "INVALID_OUTPUT"
                  : "PIPELINE_FAILURE",
        };
      }
    }
    observations.push(observation);
    onResult?.(observation);
  }
  return {
    datasetId: dataset.id,
    datasetHash: digest(dataset),
    mode: "live",
    createdAt: new Date().toISOString(),
    topK: engine.config.topK,
    answerThreshold: engine.config.minScore,
    config: metadata,
    observations,
    ...(options.previousRun
      ? {
          continuedFrom: {
            runHash: digest(options.previousRun),
            retainedCaseIds: [...retained.keys()],
          },
        }
      : {}),
  };
}
