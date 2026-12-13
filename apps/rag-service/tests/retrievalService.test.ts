import { expect, test } from "bun:test";
import { defaultRagConfig } from "../src/config.ts";
import { LocalVectorIndex } from "../src/infra/index/localVectorIndex.ts";
import type { IndexedChunk } from "../src/domain/chunk.ts";
import { createRetrievalService } from "../src/services/retrievalService.ts";

const courseId = "11111111-1111-4111-8111-111111111111";
const learnerId = "22222222-2222-4222-8222-222222222222";

function chunk(id: string, text: string, embedding: number[]): IndexedChunk {
  return {
    id,
    materialId: id,
    courseId,
    chapterId: id,
    lessonId: id,
    fileName: null,
    materialTitle: id,
    versionKey: "v1",
    ordinal: 0,
    headingPath: "",
    startOffset: 0,
    endOffset: text.length,
    text,
    embedding,
  };
}

test("code identifiers recover a matching chunk below the dense threshold", async () => {
  const target = chunk(
    "33333333-3333-4333-8333-333333333333",
    "def turn_around():\n    for i in range(2):\n        hubo.turn_left()",
    [0, 1],
  );
  const distractor = chunk(
    "44444444-4444-4444-8444-444444444444",
    "def turn_right():\n    for i in range(3):\n        hubo.turn_left()",
    [1, 0],
  );
  const service = createRetrievalService(
    {
      access: { canAskCourse: async () => true },
      embeddings: { embed: async () => [[1, 0]] },
      vectors: new LocalVectorIndex([target, distractor], 2),
    },
    { ...defaultRagConfig(), embeddingDim: 2 },
  );

  const result = await service.retrieve({
    courseId,
    learnerId,
    question:
      "Mỗi lần turn_around chạy thì nó gọi hubo.turn_left() bao nhiêu lần?",
  });

  expect(result.hits[0]?.id).toBe("33333333-3333-4333-8333-333333333333");
});

test("ordinary questions still obey the configured dense similarity threshold", async () => {
  const source = chunk(
    "55555555-5555-4555-8555-555555555555",
    "A loop repeats a block of instructions.",
    [0, 1],
  );
  const service = createRetrievalService(
    {
      access: { canAskCourse: async () => true },
      embeddings: { embed: async () => [[1, 0]] },
      vectors: new LocalVectorIndex([source], 2),
    },
    { ...defaultRagConfig(), embeddingDim: 2 },
  );

  const result = await service.retrieve({
    courseId,
    learnerId,
    question: "How does iteration work?",
  });

  expect(result.hits).toEqual([]);
});

test("an unmatched code identifier does not admit a low-similarity chunk", async () => {
  const source = chunk(
    "66666666-6666-4666-8666-666666666666",
    "def turn_right():\n    hubo.turn_left()",
    [0, 1],
  );
  const service = createRetrievalService(
    {
      access: { canAskCourse: async () => true },
      embeddings: { embed: async () => [[1, 0]] },
      vectors: new LocalVectorIndex([source], 2),
    },
    { ...defaultRagConfig(), embeddingDim: 2 },
  );

  const result = await service.retrieve({
    courseId,
    learnerId,
    question: "What does turn_around() do?",
  });

  expect(result.hits).toEqual([]);
});
