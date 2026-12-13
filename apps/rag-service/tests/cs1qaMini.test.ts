import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { parseDataset } from "../src/evaluation/dataset.ts";
import { validateCorpus } from "../src/evaluation/corpus.ts";

const folder = new URL("../datasets/cs1qa-mini/", import.meta.url);
test("CS1QA mini has 12 positives, 8 derived negatives and two balanced disjoint splits", async () => {
  const dataset = parseDataset(
    JSON.parse(await readFile(new URL("dataset.json", folder), "utf8")),
  );
  const corpus = JSON.parse(
    await readFile(new URL("corpus.json", folder), "utf8"),
  );
  const provenance = JSON.parse(
    await readFile(new URL("provenance.json", folder), "utf8"),
  );
  expect(dataset.cases).toHaveLength(20);
  expect(dataset.provenance).toBe("mixed");
  expect(validateCorpus(dataset, corpus)).toHaveLength(12);
  for (const split of ["calibration", "test"]) {
    const cases = dataset.cases.filter((c) => c.split === split);
    expect(cases).toHaveLength(10);
    expect(cases.filter((c) => c.expectedStatus === "answered")).toHaveLength(
      6,
    );
    expect(
      cases.filter((c) => c.expectedStatus === "out_of_scope"),
    ).toHaveLength(4);
  }
  for (const item of dataset.cases) {
    const source = provenance.cases.find(
      (s: { caseId: string }) => s.caseId === item.id,
    );
    expect(source).toBeDefined();
    if (item.expectedStatus === "out_of_scope") {
      expect(source.sourceIncluded).toBe(false);
      expect(
        corpus.some((d: { textContent: string }) =>
          d.textContent.includes(item.id),
        ),
      ).toBe(false);
    }
  }
});
test("a missing or wrong-material gold source cannot pass corpus validation", async () => {
  const dataset = parseDataset(
    JSON.parse(await readFile(new URL("dataset.json", folder), "utf8")),
  );
  const corpus = JSON.parse(
    await readFile(new URL("corpus.json", folder), "utf8"),
  );
  expect(() => validateCorpus(dataset, corpus.slice(1))).toThrow();
  expect(() => validateCorpus(dataset, [...corpus, corpus[0]])).toThrow();
});

test("code-reading probes are a balanced ten-case test set with grounded evidence", async () => {
  const dataset = parseDataset(
    JSON.parse(
      await readFile(new URL("code-reading-probes.json", folder), "utf8"),
    ),
  );
  const corpus = JSON.parse(
    await readFile(new URL("corpus.json", folder), "utf8"),
  );
  expect(dataset.cases).toHaveLength(10);
  expect(dataset.cases.every((item) => item.split === "test")).toBe(true);
  expect(
    dataset.cases.filter((item) => item.expectedStatus === "answered"),
  ).toHaveLength(6);
  expect(
    dataset.cases.filter((item) => item.expectedStatus === "out_of_scope"),
  ).toHaveLength(4);
  expect(
    dataset.cases.every(
      (item) => !/cs1qa-(?:dev|test)-\d{6}/i.test(item.question),
    ),
  ).toBe(true);
  expect(() => validateCorpus(dataset, corpus)).not.toThrow();
});

test("the small corpus needs only twelve code chunks and preserves every gold quote", async () => {
  const { chunkMarkdown } =
    await import("../src/infra/chunkers/documentChunker.ts");
  const dataset = parseDataset(
    JSON.parse(await readFile(new URL("dataset.json", folder), "utf8")),
  );
  const corpus = validateCorpus(
    dataset,
    JSON.parse(await readFile(new URL("corpus.json", folder), "utf8")),
  );
  for (const document of corpus) {
    const chunks = chunkMarkdown(document.textContent);
    expect(chunks).toHaveLength(1);
    for (const item of dataset.cases)
      for (const span of item.evidence.filter(
        (e) => e.materialId === document.materialId,
      )) {
        expect(chunks.some((chunk) => chunk.text.includes(span.quote))).toBe(
          true,
        );
      }
  }
});

test("each named CS1QA snippet supplies exactly its gold material or no context", async () => {
  const { defaultRagConfig } = await import("../src/config.ts");
  const { readCorpus } = await import("../src/standalone/runtime.ts");
  const { localChunks } = await import("../src/standalone/indexing.ts");
  const { LocalVectorIndex } = await import("../src/infra/index/localVectorIndex.ts");
  const { createRetrievalService } = await import("../src/services/retrievalService.ts");
  const { answerContext } = await import("../src/services/ranking.ts");
  const dataset = parseDataset(await Bun.file(new URL("dataset.json", folder)).json());
  const config = { ...defaultRagConfig(), embeddingDim: 2, topK: 5, minScore: 0.65 };
  const chunks = localChunks(await readCorpus(new URL("corpus.json", folder)), config);
  const service = createRetrievalService({
    access: { canAskCourse: async () => true },
    vectors: new LocalVectorIndex(chunks.map(c => ({ ...c, embedding: [1, 0] })), 2),
    embeddings: { embed: async () => { throw Error("Explicit snippets need no query embedding"); } },
  }, config);
  for (const item of dataset.cases) {
    const result = await service.retrieve({ courseId: item.courseId, learnerId: item.courseId, question: item.question });
    const hits = answerContext(result, config.topK, config.minScore);
    expect(result.retrievalMode).toBe("material");
    expect(new Set(hits.map(h => h.materialId))).toEqual(new Set(item.evidence.map(e => e.materialId!)));
    for (const span of item.evidence) expect(hits.some(h => h.text.includes(span.quote))).toBe(true);
  }
});
