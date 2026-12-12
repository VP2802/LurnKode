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

test("a named snippet uses only the authorized material regardless of its similarity", async () => {
  const source = { ...first, materialTitle: "Snippet-018" };
  const foreign = { ...chunk(crypto.randomUUID()), materialTitle: source.materialTitle };
  const service = createRetrievalService({
    vectors: new LocalVectorIndex([source, second, foreign], 2),
    access: { canAskCourse: async () => true },
    embeddings: { embed: async () => { throw Error("Unexpected embedding request"); } },
  }, { ...defaultRagConfig(), embeddingDim: 2 });
  const { answerContext } = await import("../src/services/ranking");
  for (const question of ['Use only snippet Snippet-018; explain line 3.', 'Tóm tắt tài liệu “SNIPPET-018”']) {
    const result = await service.retrieve({courseId, learnerId, question});
    expect(result.retrievalMode).toBe("material");
    expect(answerContext(result, 5, 0.99).map(c => c.id)).toEqual([source.id]);
  }
  const followup = await service.retrieve({courseId, learnerId, question: "Why is that?",
    retrievalQuestion: "Previous user question (topic only): Explain snippet Snippet-018.\nFollow-up: Why is that?"});
  expect(followup.hits.map(c => c.id)).toEqual([source.id]);
  const missing = await service.retrieve({courseId, learnerId, question: "Use only snippet Snippet-0189; explain line 3."});
  expect(missing.hits).toEqual([]);
});

test("a long named material ranks chunks only within that material", async () => {
  const next = { ...chunk(courseId, first.materialId, 1), embedding: [0,1] };
  const distractor = { ...second, materialTitle: "Other", embedding: [0,1] };
  const service = createRetrievalService({
    vectors: new LocalVectorIndex([first, next, distractor], 2),
    access: { canAskCourse: async () => true },
    embeddings: { embed: async () => [[0,1]] },
  }, { ...defaultRagConfig(), embeddingDim: 2, topK: 1 });
  expect((await service.retrieve({courseId, learnerId, question: 'Explain the material "Loops"'})).hits.map(c => c.id)).toEqual([next.id]);
});

test("duplicate titles cannot pick an arbitrary source", async () => {
  const result = await retrieval().retrieve({courseId, learnerId, question: 'Explain material "Loops"'});
  expect(result.retrievalMode).toBe("material");
  expect(result.hits).toEqual([]);
});
