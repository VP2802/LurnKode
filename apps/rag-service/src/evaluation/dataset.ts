import type { EvaluationDataset, EvaluationCase } from "./types.ts";
import { validateExternalId } from "../services/validation.ts";

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
export function parseDataset(value: unknown): EvaluationDataset {
  if (
    !record(value) ||
    !nonempty(value.id) ||
    !["authored", "learner", "mixed"].includes(String(value.provenance)) ||
    !Array.isArray(value.cases) ||
    !value.cases.length
  )
    throw new Error("Invalid evaluation dataset");
  const ids = new Set<string>(),
    questions = new Set<string>();
  const groups = new Map<string, string>();
  const cases: EvaluationCase[] = value.cases.map((item) => {
    if (
      !record(item) ||
      !nonempty(item.id) ||
      !nonempty(item.group) ||
      !nonempty(item.question) ||
      !nonempty(item.referenceAnswer) ||
      !["calibration", "test"].includes(String(item.split)) ||
      !["answered", "out_of_scope"].includes(String(item.expectedStatus)) ||
      !Array.isArray(item.evidence)
    ) {
      throw new Error("Invalid evaluation case");
    }
    const courseId = validateExternalId(item.courseId as string);
    const question = item.question.trim();
    const questionKey = `${courseId}:${question.normalize("NFKC").toLowerCase().replace(/\s+/g, " ")}`;
    if (ids.has(item.id) || questions.has(questionKey))
      throw new Error("Duplicate evaluation ID or question");
    if (question.length > 4000)
      throw new Error("Evaluation question exceeds limit");
    ids.add(item.id);
    questions.add(questionKey);
    if (groups.has(item.group) && groups.get(item.group) !== item.split)
      throw new Error("Question family crosses calibration/test split");
    groups.set(item.group, item.split as string);
    const evidence = item.evidence.map((span) => {
      if (!record(span) || !nonempty(span.quote))
        throw new Error("Missing gold evidence quote");
      return {
        quote: span.quote,
        ...(span.materialId === undefined
          ? {}
          : { materialId: validateExternalId(span.materialId as string) }),
      };
    });
    if ((item.expectedStatus === "answered") !== evidence.length > 0)
      throw new Error(
        "Supported cases need evidence; unsupported cases must not claim evidence",
      );
    return {
      id: item.id,
      group: item.group,
      split: item.split as EvaluationCase["split"],
      courseId,
      question,
      expectedStatus: item.expectedStatus as EvaluationCase["expectedStatus"],
      referenceAnswer: item.referenceAnswer,
      evidence,
    };
  });
  return {
    id: value.id,
    provenance: value.provenance as EvaluationDataset["provenance"],
    cases,
  };
}
