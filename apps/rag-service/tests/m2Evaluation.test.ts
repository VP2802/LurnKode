import { expect, test } from "bun:test";
import { createM2EvaluationSession } from "../src/integrations/lms/evaluationSession.ts";
import type { EvaluationDataset } from "../src/evaluation/types.ts";
const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const dataset: EvaluationDataset = {
  id: "local",
  provenance: "authored",
  cases: [
    {
      id: "one",
      group: "one",
      split: "calibration",
      courseId: id,
      question: "Explain",
      expectedStatus: "answered",
      referenceAnswer: "Evidence",
      evidence: [{ materialId: id, quote: "Evidence" }],
    },
  ],
};
const row = {
  materialId: id,
  courseId: id,
  chapterId: id,
  lessonId: id,
  title: "Source",
  textContent: "Evidence",
};
function request(payload: unknown, status = 200) {
  return async (url: string, init: RequestInit) => {
    expect(url).toBe("http://m2/internal/rag-materials");
    expect(new Headers(init.headers).get("x-internal-service-key")).toBe(
      "local-key",
    );
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    return Response.json(payload, { status });
  };
}
test("local M2 evaluation needs only internal export, never M1 or learner auth", async () => {
  const session = await createM2EvaluationSession(
    {
      dataset,
      baseUrl: "http://m2",
      internalKey: "local-key",
      nodeEnv: "development",
    },
    request({ success: true, data: [row] }),
  );
  expect(session.materials.map((m) => m.id)).toEqual([id]);
  expect(await session.access.canAskCourse(session.learnerId, id)).toBe(true);
  expect(await session.access.canAskCourse(other, id)).toBe(false);
  expect(await session.access.canAskCourse(session.learnerId, other)).toBe(
    false,
  );
});
test("M2 mode rejects production and missing/mismatched evidence before model calls", async () => {
  await expect(
    createM2EvaluationSession(
      {
        dataset,
        baseUrl: "http://m2",
        internalKey: "local-key",
        nodeEnv: "production",
      },
      request(null),
    ),
  ).rejects.toThrow();
  for (const rows of [
    [],
    [{ ...row, textContent: "Wrong source" }],
    [{ ...row, courseId: other }],
  ]) {
    await expect(
      createM2EvaluationSession(
        { dataset, baseUrl: "http://m2", internalKey: "local-key" },
        request({ success: true, data: rows }),
      ),
    ).rejects.toThrow();
  }
  await expect(
    createM2EvaluationSession(
      { dataset, baseUrl: "http://m2", internalKey: "local-key" },
      request({ success: false }, 401),
    ),
  ).rejects.toThrow();
});
