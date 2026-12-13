import { LmsMaterialClient } from "./clients/lmsMaterialClient.ts";
import type { EvaluationDataset } from "../../evaluation/types.ts";
import type { CourseAccessClient } from "../../services/ports/lmsClient.ts";

// This identity exists only inside the local evaluation CLI, never learner HTTP routes.
const EVALUATION_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
interface Options {
  dataset: EvaluationDataset;
  baseUrl: string;
  internalKey: string;
  nodeEnv?: string;
}
export async function createM2EvaluationSession(
  options: Options,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  if (options.nodeEnv === "production")
    throw new Error("M2-only evaluation is disabled in production");
  const exported = await new LmsMaterialClient(
    options,
    request,
  ).listMaterials();
  const courses = new Set(options.dataset.cases.map((c) => c.courseId));
  for (const courseId of courses) {
    if (!exported.some((m) => m.courseId === courseId && m.textContent?.trim()))
      throw new Error(
        `No published Markdown exported by M2 for course ${courseId}`,
      );
  }
  const selected = new Map<string, (typeof exported)[number]>();
  for (const item of options.dataset.cases)
    for (const span of item.evidence) {
      const material = exported.find(
        (m) =>
          m.courseId === item.courseId &&
          (!span.materialId || m.id === span.materialId) &&
          m.textContent?.includes(span.quote),
      );
      if (!material)
        throw new Error(
          `M2 does not export expected evidence for ${item.id}; check course/material mapping`,
        );
      selected.set(material.id, material);
    }
  const access: CourseAccessClient = {
    canAskCourse: async (learnerId, courseId) =>
      learnerId === EVALUATION_ID && courses.has(courseId),
  };
  return {
    learnerId: EVALUATION_ID,
    access,
    materials: [...selected.values()],
  };
}
