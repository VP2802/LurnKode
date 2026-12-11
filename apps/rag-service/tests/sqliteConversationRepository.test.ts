import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { SqliteConversationRepository } from "../src/infra/conversations/sqliteConversationRepository.ts";

const user = randomUUID(),
  collection = randomUUID();
test("context uses the latest messages even beyond the first history page", async () => {
  const repo = new SqliteConversationRepository(":memory:");
  try {
    const c = await repo.create(user, collection, null);
    for (let i = 0; i < 30; i++) {
      await repo.saveExchange({
        conversationId: c.id,
        question: `Q${i}`,
        answer: `A${i}`,
        status: "out_of_scope",
        citations: [],
      });
    }
    const recent = await repo.recentMessages(c.id, 8);
    expect(recent.map((m) => m.content)).toEqual([
      "Q26",
      "A26",
      "Q27",
      "A27",
      "Q28",
      "A28",
      "Q29",
      "A29",
    ]);
  } finally {
    repo.close();
  }
});
test("SQLite persists exchanges, citation snapshots and feedback across reopen", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-chat-"));
  const path = join(dir, "chat.sqlite");
  let repo = new SqliteConversationRepository(path);
  try {
    const conversation = await repo.create(user, collection, "Test");
    const citation = {
      chunkId: "historical-id",
      courseId: collection,
      chapterId: collection,
      lessonId: collection,
      materialId: collection,
      versionKey: "old",
      fileName: null,
      headingPath: "Variables",
      snippet: "Evidence",
      materialTitle: "Example",
    };
    const reply = await repo.saveExchange({
      conversationId: conversation.id,
      question: "Question",
      answer: "Answer",
      status: "answered",
      citations: [citation],
    });
    await repo.setRating(reply.message.id, "helpful");
    repo.close();
    repo = new SqliteConversationRepository(path);
    const history = await repo.listMessages(conversation.id);
    expect(history.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(history[1].rating).toBe("helpful");
    expect(history[1].citations).toEqual([citation]);
    await repo.setRating(reply.message.id, "unhelpful");
    expect((await repo.getMessage(reply.message.id))?.rating).toBe("unhelpful");
    expect(await repo.list(randomUUID())).toEqual([]);
    expect(
      (await repo.listMessages(conversation.id, { limit: 1, offset: 1 }))[0].id,
    ).toBe(reply.message.id);
  } finally {
    repo.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("SQLite rolls back failed exchanges, orders concurrent pairs and rejects archived feedback", async () => {
  const repo = new SqliteConversationRepository(":memory:");
  try {
    const c = await repo.create(user, collection, null);
    await expect(
      repo.saveExchange({
        conversationId: c.id,
        question: "Question",
        answer: "",
        status: "answered",
        citations: [],
      }),
    ).rejects.toThrow();
    expect(await repo.listMessages(c.id)).toEqual([]);
    await Promise.all(
      ["one", "two"].map((question) =>
        repo.saveExchange({
          conversationId: c.id,
          question,
          answer: question,
          status: "out_of_scope",
          citations: [],
        }),
      ),
    );
    const rows = await repo.listMessages(c.id);
    expect(rows.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(rows[0].content).toBe(rows[1].content);
    expect(rows[2].content).toBe(rows[3].content);
    await expect(repo.setRating(rows[0].id, "helpful")).rejects.toThrow();
    await repo.archive(c.id);
    await expect(repo.setRating(rows[1].id, "helpful")).rejects.toThrow();
    await expect(
      repo.saveExchange({
        conversationId: c.id,
        question: "late",
        answer: "late",
        status: "out_of_scope",
        citations: [],
      }),
    ).rejects.toThrow();
    expect(await repo.list(user)).toEqual([]);
  } finally {
    repo.close();
  }
});
