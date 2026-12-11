/** Retrieval-only audit: no generation, no fabricated final-answer observations. */
import { readFile } from "node:fs/promises";
import {
  createStandaloneRuntime,
  DEFAULT_DATASET,
} from "../src/standalone/runtime.ts";
import { parseDataset } from "../src/evaluation/dataset.ts";
import { validateCorpus } from "../src/evaluation/corpus.ts";
import {
  decisionMetrics,
  retrievalMetrics,
  selectThreshold,
  rankedHits,
} from "../src/evaluation/metrics.ts";
import { DEFAULT_THRESHOLDS } from "../src/evaluation/config.ts";
import { digest } from "../src/evaluation/report.ts";
import { writeJson } from "../src/infra/files/jsonFile.ts";
import type { Observation } from "../src/evaluation/types.ts";
const dataset = parseDataset(
  JSON.parse(await readFile(DEFAULT_DATASET, "utf8")),
);
const runtime = await createStandaloneRuntime({ providerMaxAttempts: 1 });
try {
  validateCorpus(dataset, runtime.corpus);
  const observations: Observation[] = [];
  for (const item of dataset.cases) {
    const result = await runtime.rag.retrieve(item.question, item.courseId, -1);
    observations.push({ caseId: item.id, hits: result.hits });
    console.log(`${item.id}: retrieved`);
  }
  const config = runtime.rag.config;
  const calibration = selectThreshold(
    dataset.cases,
    observations,
    DEFAULT_THRESHOLDS,
    config.topK,
  );
  const splits = (["calibration", "test"] as const).map((split) => {
    const items = dataset.cases.filter((c) => c.split === split);
    const scored = items
      .filter((c) => c.expectedStatus === "answered")
      .map((c) =>
        retrievalMetrics(
          c,
          observations.find((o) => o.caseId === c.id)!.hits,
          config.topK,
        ),
      );
    const mean = (key: keyof (typeof scored)[number]) =>
      scored.reduce((sum, v) => sum + v[key], 0) / scored.length;
    const gate = (threshold: number) =>
      decisionMetrics(
        items.map((c) => ({
          expected: c.expectedStatus,
          actual: rankedHits(
            observations.find((o) => o.caseId === c.id)!.hits,
            config.topK,
            threshold,
          ).length
            ? "answered"
            : "out_of_scope",
        })),
      );
    return [
      split,
      {
        retrieval: {
          evidenceRecallAtK: mean("evidenceRecall"),
          chunkPrecisionAtK: mean("chunkPrecision"),
          mrr: mean("reciprocalRank"),
        },
        currentGate: gate(config.minScore),
        candidateGate:
          calibration.threshold === null ? null : gate(calibration.threshold),
      },
    ];
  });
  await writeJson(
    "evaluation-results/retrieval-only.json",
    {
      mode: "retrieval-only",
      createdAt: new Date().toISOString(),
      datasetHash: digest(dataset),
      config,
      calibration,
      splits: Object.fromEntries(splits),
      observations,
      generationCalls: 0,
      finalAnswerQuality: null,
    },
    true,
  );
  console.log("Saved evaluation-results/retrieval-only.json");
} finally {
  runtime.close();
}
