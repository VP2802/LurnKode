import type { CourseAccessClient } from "../../src/services/ports/lmsClient.ts";
import { createM2EvaluationSession } from "../../src/integrations/lms/evaluationSession.ts";
import { createIngestionService } from "../../src/services/ingestionService.ts";
import { DocumentChunker } from "../../src/infra/chunkers/documentChunker.ts";
import { createChunkerRegistry } from "../../src/infra/chunkers/chunkerRegistry.ts";
import { createParserRegistry } from "../../src/infra/parsers/parserRegistry.ts";
import { cachedEmbeddings } from "../../src/infra/embeddings/fileCache.ts";
import { validateCorpus } from "../../src/evaluation/corpus.ts";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { parseDataset } from "../../src/evaluation/dataset.ts";
import { buildReport, digest } from "../../src/evaluation/report.ts";
import { answerContext } from "../../src/services/ranking.ts";
import type {
  EvaluationRun,
  HumanReview,
  Observation,
} from "../../src/evaluation/types.ts";
import { pythonFundamentals } from "../../datasets/pythonFundamentals.ts";
import {
  ragConfigFromEnv,
  embeddingConfig,
  generationConfig,
} from "../../src/config.ts";
import { createEmbeddingAdapter } from "../../src/infra/embeddings/embeddingAdapter.ts";
import { createLlmAdapter } from "../../src/infra/llm/llmAdapter.ts";
import { LmsCourseAccessClient } from "../../src/integrations/lms/clients/lmsCourseAccessClient.ts";
import { connectPgvectorStore } from "../../src/integrations/lms/vector/connection.ts";
import { createRetrievalService } from "../../src/services/retrievalService.ts";
import { answerCourseQuestion } from "../../src/services/answerService.ts";
import { ProviderFailure, InvalidOutput } from "../../src/domain/errors.ts";
import { validateExternalId } from "../../src/services/validation.ts";

async function main() {
  const { values } = parseArgs({
    options: {
      dataset: { type: "string" },
      corpus: { type: "string" },
      "embedding-cache": { type: "string" },
      "material-map": { type: "string" },
      live: { type: "boolean" },
      "m2-only": { type: "boolean" },
      check: { type: "boolean" },
      replay: { type: "string" },
      reviews: { type: "string" },
      out: { type: "string" },
      "course-id": { type: "string" },
      thresholds: { type: "string" },
    },
    strict: true,
  });
  if (
    Number(!!values.live) + Number(!!values.replay) + Number(!!values.check) !==
    1
  )
    throw new Error(
      "Choose exactly one mode: --check, --live, or --replay <traces.json>",
    );
  if (values["m2-only"] && !values.live)
    throw new Error("--m2-only requires --live");
  if (process.env.NODE_ENV === "production" && values.live)
    throw new Error("Live evaluation is for local/staging only");
  const datasetPath = values.dataset
    ? resolve(values.dataset)
    : new URL("../../datasets/python-baseline.json", import.meta.url);
  const dataset = parseDataset(JSON.parse(await readFile(datasetPath, "utf8")));
  if (values["course-id"]) {
    const courseId = validateExternalId(values["course-id"]);
    dataset.cases = dataset.cases.map((c) => ({ ...c, courseId }));
  }
  let materialMap: Record<string, string> = {};
  if (values["material-map"]) {
    const mapping = JSON.parse(await readFile(values["material-map"], "utf8"));
    if (!mapping || typeof mapping !== "object" || Array.isArray(mapping))
      throw new Error("Invalid material map");
    for (const [from, to] of Object.entries(mapping))
      materialMap[validateExternalId(from)] = validateExternalId(to as string);
    dataset.cases = dataset.cases.map((item) => ({
      ...item,
      evidence: item.evidence.map((span) => ({
        ...span,
        ...(span.materialId
          ? { materialId: materialMap[span.materialId] ?? span.materialId }
          : {}),
      })),
    }));
  }
  let corpusDocuments: number | null = null;
  if (values.corpus) {
    const raw = JSON.parse(await readFile(values.corpus, "utf8"));
    if (!Array.isArray(raw)) throw new Error("Invalid corpus");
    const mapped = raw.map((row) => ({
      ...row,
      ...(values["course-id"] ? { courseId: values["course-id"] } : {}),
      materialId: materialMap[row.materialId] ?? row.materialId,
    }));
    corpusDocuments = validateCorpus(dataset, mapped).length;
  }
  const thresholds = (values.thresholds ?? "0.25,0.35,0.45,0.55,0.65,0.75,0.85")
    .split(",")
    .map(Number);
  if (thresholds.some((t) => !Number.isFinite(t) || t < -1 || t > 1))
    throw new Error("Thresholds must be numbers in [-1,1]");
  const prefix = resolve(
    values.out ??
      `evaluation-results/${new Date().toISOString().replace(/[:.]/g, "-")}`,
  );
  await mkdir(dirname(prefix), { recursive: true });
  const check = {
    datasetId: dataset.id,
    provenance: dataset.provenance,
    cases: dataset.cases.length,
    calibration: dataset.cases.filter((c) => c.split === "calibration").length,
    test: dataset.cases.filter((c) => c.split === "test").length,
    supported: dataset.cases.filter((c) => c.expectedStatus === "answered")
      .length,
    unsupported: dataset.cases.filter(
      (c) => c.expectedStatus === "out_of_scope",
    ).length,
    measuredQuality: false,
    corpusDocuments,
  };
  if (values.check) {
    if (!values.dataset) {
      for (const item of dataset.cases)
        for (const span of item.evidence) {
          if (!pythonFundamentals.textContent.includes(span.quote))
            throw new Error(
              `Gold evidence missing in sample corpus: ${item.id}`,
            );
        }
    }
    await writeFile(
      `${prefix}.dataset-check.json`,
      JSON.stringify(check, null, 2) + "\n",
    );
    console.log(JSON.stringify(check, null, 2));
    return;
  }
  let run: EvaluationRun;
  if (values.replay) run = JSON.parse(await readFile(values.replay, "utf8"));
  else {
    const required = (name: string) => {
      const v = process.env[name];
      if (!v?.trim()) throw new Error(`Missing ${name}`);
      return v;
    };
    const apiKey = required("GEMINI_API_KEY");
    const m2Session = values["m2-only"]
      ? await createM2EvaluationSession({
          dataset,
          baseUrl: required("M2_BASE_URL"),
          internalKey: required("M2_INTERNAL_SERVICE_KEY"),
          nodeEnv: process.env.NODE_ENV,
        })
      : null;
    let session: { learnerId: string; access: CourseAccessClient };
    if (m2Session) session = m2Session;
    else {
      const client = new LmsCourseAccessClient({
        baseUrl: required("M2_BASE_URL"),
        bearerToken: required("M1_ACCESS_TOKEN"),
      });
      session = { learnerId: await client.getLearnerId(), access: client };
    }
    const { access, learnerId } = session;
    const config = ragConfigFromEnv();
    const embeddings = await cachedEmbeddings(
      createEmbeddingAdapter(apiKey),
      resolve(
        values["embedding-cache"] ?? "evaluation-results/query-embeddings.json",
      ),
      embeddingConfig,
    );
    const generator = createLlmAdapter(apiKey);
    const connection = connectPgvectorStore(
      required("M4_DATABASE_URL"),
      embeddingConfig,
    );
    const observations: Observation[] = [];
    try {
      if (m2Session) {
        const sources = new Map(m2Session.materials.map((m) => [m.id, m]));
        const ingestion = createIngestionService(
          {
            materials: { getMaterial: async (id) => sources.get(id) ?? null },
            embeddings,
            vectors: connection.store,
            parsers: createParserRegistry(),
            chunker: new DocumentChunker(
              createChunkerRegistry(),
              config.processing.chunk,
            ),
          },
          config,
        );
        for (const material of m2Session.materials) {
          const indexed = await ingestion.ingestDocument(material.id);
          console.log(`M2 material ${material.id}: ${indexed.status}`);
        }
      }
      const retrieval = createRetrievalService(
        { access, embeddings, vectors: connection.store },
        { ...config, minScore: -1 },
      );
      const interval = Number(process.env.RAG_EVAL_INTERVAL_MS ?? 0);
      if (!Number.isSafeInteger(interval) || interval < 0)
        throw new Error("Invalid RAG_EVAL_INTERVAL_MS");
      for (const item of dataset.cases) {
        if (observations.length && interval) await Bun.sleep(interval);
        const start = performance.now();
        let hits: Observation["hits"] = [];
        let retrievalMode: Observation["retrievalMode"];
        let diagnostic: Observation["diagnostic"];
        let retrievalCompleted = false;
        try {
          const result = await retrieval.retrieve({
            learnerId,
            courseId: item.courseId,
            question: item.question,
          });
          hits = result.hits;
          retrievalMode = result.retrievalMode;
          retrievalCompleted = true;
          const selected = answerContext(result, config.topK, config.minScore);
          const answer = await answerCourseQuestion(
            { learnerId, courseId: item.courseId, question: item.question, onDiagnostic: event => { diagnostic = event; } },
            {
              retrieval: {
                retrieve: async () => ({ ...result, hits: selected }),
              },
              generator,
            },
          );
          observations.push({
            caseId: item.id,
            retrievalMode, retrievalCompleted, diagnostic,
            generationCompleted: diagnostic?.candidate !== undefined,
            hits,
            answer,
            durationMs: performance.now() - start,
          });
          console.log(`${item.id}: ${answer.status}`);
        } catch (error) {
          // Never serialize transport errors: provider responses may contain sensitive details.
          observations.push({
            caseId: item.id,
            retrievalMode, retrievalCompleted, diagnostic,
            generationCompleted: diagnostic?.candidate !== undefined,
            hits,
            error:
              "Dependency or pipeline failure; not an out_of_scope prediction",
            durationMs: performance.now() - start,
          });
          const reason = error instanceof ProviderFailure ? error.kind : error instanceof InvalidOutput ? "invalid_output" : "pipeline_error";
          console.log(`${item.id}: ERROR (${reason})`);
        }
      }
      run = {
        datasetId: dataset.id,
        datasetHash: digest(dataset),
        mode: "live",
        createdAt: new Date().toISOString(),
        topK: config.topK,
        answerThreshold: config.minScore,
        config: {
          ...config,
          accessMode: m2Session ? "local-m2-internal" : "m1-learner",
          m2MaterialIds: m2Session?.materials.map((m) => m.id),
          generationModel:
            process.env.GEMINI_LLM_MODEL ?? generationConfig.model,
        },
        observations,
      };
    } finally {
      await connection.close();
    }
    await writeFile(
      `${prefix}.traces.json`,
      JSON.stringify(run, null, 2) + "\n",
    );
  }
  let reviews: HumanReview[] = [];
  if (values.reviews) {
    const file = JSON.parse(await readFile(values.reviews, "utf8"));
    if (file.runHash !== digest(run) || !Array.isArray(file.reviews))
      throw new Error("Reviews do not match this run");
    reviews = file.reviews;
  }
  const report = buildReport(dataset, run, thresholds, reviews);
  await writeFile(
    `${prefix}.report.json`,
    JSON.stringify(report, null, 2) + "\n",
  );
  await writeFile(
    `${prefix}.review-template.json`,
    JSON.stringify(
      {
        runHash: digest(run),
        reviews: dataset.cases.map((c) => ({
          caseId: c.id,
          question: c.question,
          referenceAnswer: c.referenceAnswer,
          expectedStatus: c.expectedStatus,
          evidence: c.evidence,
          answer:
            run.observations.find((o) => o.caseId === c.id)?.answer ?? null,
          correctness: null,
          faithfulness: null,
          relevance: null,
          notes: "",
        })),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`Report: ${prefix}.report.json`);
  console.log(
    `Candidate retrieval gate threshold: ${report.calibration.threshold ?? "unavailable"}`,
  );
  if (run.observations.some((o) => o.error)) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Evaluation failed");
  process.exitCode = 1;
});
