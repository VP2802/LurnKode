import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { DEFAULT_CORPUS, DEFAULT_DATASET } from "../src/standalone/runtime.ts";
import { parseDataset } from "../src/evaluation/dataset.ts";
import { validateCorpus } from "../src/evaluation/corpus.ts";
import { localChunks } from "../src/standalone/indexing.ts";
import { defaultRagConfig } from "../src/config.ts";

test("default theory dataset has short Vietnamese reading material, natural questions and exact gold evidence", async () => {
  expect(DEFAULT_CORPUS.pathname).toContain("/python-theory-mini/corpus.json");
  expect(DEFAULT_DATASET.pathname).toContain(
    "/python-theory-mini/dataset.json",
  );
  const dataset = parseDataset(
    JSON.parse(await readFile(DEFAULT_DATASET, "utf8")),
  );
  const corpus = validateCorpus(
    dataset,
    JSON.parse(await readFile(DEFAULT_CORPUS, "utf8")),
  );
  expect(dataset.provenance).toBe("authored");
  expect(corpus).toHaveLength(8);
  expect(dataset.cases).toHaveLength(12);
  const chunks = localChunks(corpus, defaultRagConfig());
  expect(chunks).toHaveLength(8);
  for (const doc of corpus) expect(doc.textContent).not.toContain("```");
  for (const item of dataset.cases) {
    expect(item.question).not.toMatch(/snippet|cs1qa|```/i);
    for (const span of item.evidence)
      expect(
        chunks.some(
          (c) =>
            c.materialId === span.materialId && c.text.includes(span.quote),
        ),
      ).toBe(true);
  }
  for (const split of ["calibration", "test"]) {
    const cases = dataset.cases.filter((c) => c.split === split);
    expect(cases).toHaveLength(6);
    expect(cases.filter((c) => c.expectedStatus === "answered")).toHaveLength(
      4,
    );
    expect(
      cases.filter((c) => c.expectedStatus === "out_of_scope"),
    ).toHaveLength(2);
  }
  const provenance = JSON.parse(
    await readFile(
      new URL(
        "../datasets/python-theory-mini/provenance.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  for (const doc of corpus)
    expect(
      provenance.documents.find(
        (source: { materialId: string; url: string }) =>
          source.materialId === doc.materialId,
      )?.url,
    ).toMatch(/^https:\/\/docs.python.org\/3.14\//);
});
