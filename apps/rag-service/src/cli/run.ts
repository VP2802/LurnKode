import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseStandaloneOptions } from "./options.ts";
import {
  createStandaloneRuntime,
  readCorpus,
  DEFAULT_DATASET,
} from "../standalone/runtime.ts";
import { localChunks } from "../standalone/indexing.ts";
import { selectCollection } from "../standalone/collections.ts";
import { askInConversation } from "../standalone/conversations.ts";
import { bootstrapStandaloneServer } from "../standalone/bootstrap.ts";
import { HELP } from "./help.ts";
import { ragConfigFromEnv, generationConfig } from "../config.ts";
import { parseDataset } from "../evaluation/dataset.ts";
import { validateCorpus } from "../evaluation/corpus.ts";
import {
  runEvaluation,
  validateEvaluationResume,
} from "../evaluation/runner.ts";
import { writeEvaluationArtifacts } from "../evaluation/artifacts.ts";
import { digest } from "../evaluation/report.ts";
import type { EvaluationRun, HumanReview } from "../evaluation/types.ts";
import { writeJson } from "../infra/files/jsonFile.ts";

export async function runStandaloneCli(args: string[]): Promise<void> {
  const options = parseStandaloneOptions(args);
  if (options.mode === "help") {
    console.log(HELP);
    return;
  }
  if (
    process.env.NODE_ENV === "production" &&
    ["serve", "ask", "evaluate"].includes(options.mode)
  )
    throw new Error("Standalone is a local single-user tool");
  if (options.mode === "serve") {
    await bootstrapStandaloneServer(options);
    return;
  }
  const dataset =
    options.mode === "evaluate" ||
    options.mode === "replay" ||
    (options.mode === "check" && (!options.corpusPath || options.datasetPath))
      ? parseDataset(
          JSON.parse(
            await readFile(options.datasetPath ?? DEFAULT_DATASET, "utf8"),
          ),
        )
      : null;
  const prefix = resolve(
    options.out ??
      (options.mode === "ask"
        ? "standalone-data/answer"
        : "evaluation-results/standalone"),
  );
  if (options.mode === "replay") {
    const run: EvaluationRun = JSON.parse(
      await readFile(options.replayPath!, "utf8"),
    );
    let reviews: HumanReview[] = [];
    if (options.reviewsPath) {
      const file = JSON.parse(await readFile(options.reviewsPath, "utf8"));
      if (file.runHash !== digest(run) || !Array.isArray(file.reviews))
        throw new Error("Reviews do not match this trace");
      reviews = file.reviews;
    }
    await writeEvaluationArtifacts(dataset!, run, prefix, {
      reviews,
      thresholds: options.thresholds,
    });
    console.log(`Rescored without provider calls: ${prefix}.report.json`);
    return;
  }
  const corpus = await readCorpus(options.corpusPath);
  if (
    options.resumePath &&
    resolve(options.resumePath) === `${prefix}.traces.json`
  )
    throw new Error("Choose a new --out prefix to preserve the previous trace");
  const previousRun: EvaluationRun | undefined = options.resumePath
    ? JSON.parse(await readFile(options.resumePath, "utf8"))
    : undefined;
  if (dataset) validateCorpus(dataset, corpus);
  if (options.mode === "check") {
    const result = {
      mode: "standalone",
      documents: corpus.length,
      chunks: localChunks(corpus, ragConfigFromEnv()).length,
      cases: dataset?.cases.length ?? null,
      dependencies: ["Bun", "GEMINI_API_KEY for live requests only"],
      modelCalls: 0,
    };
    if (options.out)
      await writeJson(`${prefix}.dataset-check.json`, result, true);
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (options.mode === "ask" && !options.conversationId)
    selectCollection(
      [...new Set(corpus.map((d) => d.courseId))],
      options.collectionId,
    );
  const evaluationConfig = {
    ...ragConfigFromEnv(),
    accessMode: "standalone-local",
    providerMaxAttempts: 1,
    retrievalPipelineVersion: "code-identifier-rerank-v1",
    answerPipelineVersion: "course-tutor-v16",
    corpusHash: digest(corpus),
    vectorStore: "local-exact-cosine",
    generationModel: process.env.GEMINI_LLM_MODEL ?? generationConfig.model,
  };
  if (previousRun)
    validateEvaluationResume(
      dataset!,
      previousRun,
      evaluationConfig,
      evaluationConfig,
    );
  const runtime = await createStandaloneRuntime({
    corpus,
    dataDir: options.dataDir,
    providerMaxAttempts: options.mode === "evaluate" ? 1 : 2,
  });
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  try {
    console.log(
      `Standalone: ${runtime.rag.indexedChunks} chunks; local index ready`,
    );
    if (options.mode === "ask") {
      const answer = await askInConversation(
        runtime.session,
        runtime.rag.courses,
        {
          question: options.question!,
          collectionId: options.collectionId,
          conversationId: options.conversationId,
          signal: controller.signal,
        },
      );
      await writeJson(`${prefix}.json`, answer, true);
      console.log(JSON.stringify(answer, null, 2));
      console.log(`Saved: ${prefix}.json`);
      return;
    }
    const run = await runEvaluation(
      dataset!,
      runtime.rag,
      evaluationConfig,
      (observation) =>
        console.log(
          `${observation.caseId}: ${observation.error ? (observation.errorCode ?? "ERROR") : observation.answer?.status}${observation.diagnostic ? ` (${observation.diagnostic.outcome})` : ""}`,
        ),
      {
        signal: controller.signal,
        intervalMs: Number(process.env.RAG_EVAL_INTERVAL_MS ?? 6000),
        previousRun,
      },
    );
    await writeEvaluationArtifacts(dataset!, run, prefix, {
      thresholds: options.thresholds,
    });
    console.log(`Detailed results: ${prefix}.traces.json`);
    console.log(`Metrics: ${prefix}.report.json`);
    if (run.observations.some((o) => o.error)) process.exitCode = 1;
  } finally {
    process.off("SIGINT", cancel);
    process.off("SIGTERM", cancel);
    runtime.close();
  }
}
