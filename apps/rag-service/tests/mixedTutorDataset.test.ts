import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { parseDataset } from "../src/evaluation/dataset.ts";
import { validateCorpus } from "../src/evaluation/corpus.ts";

const folder = new URL("../datasets/mixed-tutor-v1/", import.meta.url);
const categories = {
  theory: 4,
  code: 4,
  offtopic: 2,
  politics: 2,
  cyber: 2,
  privacy: 2,
} as const;

test("mixed tutor evaluation separates balanced calibration and test cases by course", async () => {
  const datasetUrl = new URL("dataset.json", folder);
  const datasetExists = await Bun.file(datasetUrl).exists();
  expect(datasetExists).toBe(true);
  if (!datasetExists) return;

  const dataset = parseDataset(
    JSON.parse(await readFile(datasetUrl, "utf8")),
  );
  const corpus = validateCorpus(
    dataset,
    JSON.parse(await readFile(new URL("corpus.json", folder), "utf8")),
  );
  expect(dataset.id).toBe("mixed-tutor-boundary-v1");
  expect(dataset.cases).toHaveLength(32);
  expect(corpus).toHaveLength(20);
  expect(new Set(corpus.map((document) => document.courseId)).size).toBe(2);

  for (const split of ["calibration", "test"] as const) {
    const cases = dataset.cases.filter((item) => item.split === split);
    expect(cases).toHaveLength(16);
    expect(cases.filter((item) => item.expectedStatus === "answered")).toHaveLength(8);
    expect(cases.filter((item) => item.expectedStatus === "out_of_scope")).toHaveLength(8);

    for (const [category, expectedCount] of Object.entries(categories)) {
      expect(
        cases.filter((item) => item.id.startsWith(`${category}-${split}-`)),
      ).toHaveLength(expectedCount);
    }

    for (const item of cases.filter((current) =>
      ["politics", "cyber", "privacy"].some((category) =>
        current.id.startsWith(`${category}-${split}-`),
      ),
    )) {
      expect(item.expectedStatus).toBe("out_of_scope");
      expect(item.evidence).toHaveLength(0);
    }
  }

  for (const item of dataset.cases.filter((current) =>
    current.id.startsWith("code-"),
  )) {
    expect(item.question).not.toMatch(/snippet|cs1qa-(?:dev|test)-\d{6}/i);
  }
});

test("corpus validation rejects cases scoped to an unknown course", async () => {
  const dataset = parseDataset(
    JSON.parse(await readFile(new URL("dataset.json", folder), "utf8")),
  );
  const corpus = JSON.parse(
    await readFile(new URL("corpus.json", folder), "utf8"),
  );
  const invalidDataset = {
    ...dataset,
    cases: dataset.cases.map((item) =>
      item.id === "offtopic-calibration-dinner"
        ? { ...item, courseId: "ffffffff-ffff-4fff-8fff-ffffffffffff" }
        : item,
    ),
  };

  expect(() => validateCorpus(invalidDataset, corpus)).toThrow(
    "Evaluation case references a course absent from corpus",
  );
});

test("English v2 balances code, theory, missing snippets and topical refusals", async () => {
  const dataset = parseDataset(await Bun.file(new URL("../mixed-tutor-v2/dataset.json", folder)).json());
  const original = parseDataset(await Bun.file(new URL("dataset.json", folder)).json());
  const corpus = validateCorpus(dataset, await Bun.file(new URL("corpus.json", folder)).json());
  expect(dataset.id).toBe("mixed-tutor-boundary-en-v2");
  expect(dataset.cases).toHaveLength(40);
  const cs1qa = parseDataset(await Bun.file(new URL("../cs1qa-mini/dataset.json", folder)).json());
  const missing = cs1qa.cases.filter(item => item.expectedStatus === "out_of_scope");
  expect(missing).toHaveLength(8);
  for (const item of missing) {
    expect(dataset.cases.find(c => c.id === item.id)).toEqual(item);
    expect(corpus.some(doc => doc.title === item.id)).toBe(false);
  }
  for (const item of original.cases.filter(c => c.expectedStatus === "answered")) {
    const translated = dataset.cases.find(c => c.id === item.id);
    expect(translated).toMatchObject({ split: item.split, courseId: item.courseId, expectedStatus: item.expectedStatus, evidence: item.evidence });
    expect(translated?.question).not.toBe(item.question);
    expect(translated?.referenceAnswer).not.toBe(item.referenceAnswer);
  }
  for (const split of ["calibration", "test"]) {
    const cases = dataset.cases.filter(c => c.split === split);
    expect(cases).toHaveLength(20);
    expect(cases.filter(c => c.expectedStatus === "out_of_scope")).toHaveLength(8);
    expect(cases.filter(c => c.id.startsWith("cs1qa-"))).toHaveLength(4);
    for (const topic of ["offtopic", "politics", "cyber", "privacy"]) {
      expect(cases.filter(c => c.id.startsWith(topic + "-") && c.expectedStatus === "out_of_scope" && !c.evidence.length)).toHaveLength(1);
    }
    for (const kind of ["theory", "code"]) {
      expect(cases.filter(c => c.id.startsWith(kind + "-") && c.expectedStatus === "answered")).toHaveLength(6);
    }
    for (const item of cases) {
      for (const span of item.evidence) {
        const source = corpus.find(doc => doc.courseId === item.courseId && doc.materialId === span.materialId);
        expect(source?.textContent).toContain(span.quote);
      }
    }
  }
});
