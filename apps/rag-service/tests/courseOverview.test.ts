import { expect, test } from "bun:test";
import { defaultRagConfig } from "../src/config";
import { createRetrievalService } from "../src/services/retrievalService";
import { LocalVectorIndex } from "../src/infra/index/localVectorIndex";
import { AccessDenied } from "../src/domain/errors";

const courseId = crypto.randomUUID();
const learnerId = crypto.randomUUID();
function chunk(course: string, materialId = crypto.randomUUID(), ordinal = 0) {
  return { courseId: course, materialId, ordinal, id: crypto.randomUUID(), chapterId: course, lessonId: course,
    text: "A Python loop repeats a block.", embedding: [1, 0], versionKey: "v1", headingPath: "",
    materialTitle: "Loops", fileName: null, startOffset: 0, endOffset: 30 };
}
const first = chunk(courseId);
const second = chunk(courseId);
const index = new LocalVectorIndex([first, chunk(courseId, first.materialId, 1), second, chunk(crypto.randomUUID())], 2);
function retrieval(allowed = true) {
  return createRetrievalService({
    vectors: index, access: { canAskCourse: async () => allowed },
    embeddings: { embed: async () => [[0, 1]] },
  }, { ...defaultRagConfig(), embeddingDim: 2 });
}
test("a learner asking for course topics gets evidence from different materials without naming a snippet", async () => {
  for (const question of ["Tổng hợp kiến thức môn học", "Môn này học những gì?", "Tóm tắt khóa học này giúp mình"]) {
    const result = await retrieval().retrieve({ courseId, learnerId, question });
    expect(new Set(result.hits.map(h => h.materialId))).toEqual(new Set([first.materialId, second.materialId]));
    expect(new Set(result.hits.slice(0,2).map(h=>h.materialId)).size).toBe(2);
  }
});
test("overview respects enrollment and unrelated questions retain the similarity threshold", async () => {
  await expect(retrieval(false).retrieve({ courseId, learnerId, question: "Tổng hợp kiến thức môn học" })).rejects.toBeInstanceOf(AccessDenied);
  expect((await retrieval().retrieve({ courseId, learnerId, question: "Tóm tắt lịch sử nước Pháp" })).hits).toEqual([]);
});

test("evaluation supplies every overview chunk to generation in the same order as learner chat", async () => {
  const { answerContext } = await import("../src/services/ranking");
  const question = "Tổng hợp kiến thức môn học";
  const request = {courseId, learnerId, question};
  const web = await retrieval().retrieve(request);
  const evaluator = createRetrievalService({
    vectors:index, access:{canAskCourse:async () => true},
    embeddings:{embed:async () => {throw Error("Overview must not embed the question");}},
  }, {...defaultRagConfig(), embeddingDim:2, minScore:-1});
  const raw = await evaluator.retrieve(request);
  expect(raw.retrievalMode).toBe("overview");
  expect(raw.hits.length).toBeGreaterThan(1);
  expect(answerContext(raw, 1, 0.55)).toEqual(web.hits);
});

test("English course summaries use representative materials, specific questions use similarity", async () => {
  for (const question of [
    "What does this course cover?",
    "What will I learn in this course?",
    "Could you summarize the course?",
    "Give me an overview of this class.",
    "What topics are covered in this course?",
  ]) {
    const result = await retrieval().retrieve({ courseId, learnerId, question });
    expect(result.retrievalMode).toBe("overview");
  }
  for (const question of [
    "What does a Python class do?",
    "What does recursion mean in this course?",
    "Summarize binary search from this course.",
    "How do I implement a class named Summary?",
  ]) {
    const result = await retrieval().retrieve({ courseId, learnerId, question });
    expect(result.retrievalMode).toBeUndefined();
    expect(result.hits).toEqual([]);
  }
});
