import { parseCorpus, type CorpusDocument } from "../services/corpus.ts";
import type { EvaluationDataset } from "./types.ts";
export type { CorpusDocument } from "../services/corpus.ts";

export function validateCorpus(
  dataset: EvaluationDataset,
  value: unknown,
): CorpusDocument[] {
  const documents = parseCorpus(value);
  const courseIds = new Set(documents.map((document) => document.courseId));
  for (const item of dataset.cases) {
    if (!courseIds.has(item.courseId))
      throw new Error(
        `Evaluation case references a course absent from corpus: ${item.id}`,
      );
    for (const span of item.evidence) {
      if (
        !documents.some(
          (d) =>
            d.courseId === item.courseId &&
            (!span.materialId || d.materialId === span.materialId) &&
            d.textContent.includes(span.quote),
        )
      ) {
        throw new Error(
          `Gold evidence missing from its course/material: ${item.id}`,
        );
      }
    }
  }
  return documents;
}
