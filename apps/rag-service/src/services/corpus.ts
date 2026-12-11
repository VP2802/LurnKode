import { validateExternalId, validateText } from "./validation.ts";

export interface CorpusDocument {
  materialId: string;
  courseId: string;
  title: string;
  textContent: string;
}
export function parseCorpus(value: unknown): CorpusDocument[] {
  if (!Array.isArray(value) || !value.length)
    throw new Error("Corpus must be a nonempty document array");
  const seen = new Set<string>();
  return value.map((row) => {
    if (!row || typeof row !== "object")
      throw new Error("Invalid corpus document");
    const materialId = validateExternalId(row.materialId);
    if (seen.has(materialId)) throw new Error("Duplicate corpus material ID");
    seen.add(materialId);
    return {
      materialId,
      courseId: validateExternalId(row.courseId),
      title: validateText(row.title, "corpus title"),
      textContent: validateText(row.textContent, "corpus content"),
    };
  });
}
