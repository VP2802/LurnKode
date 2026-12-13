import { afterAll, expect, test } from "bun:test";
import postgres from "postgres";
import type { StoredMessage } from "../src/domain/conversation.ts";
import { randomUUID } from "node:crypto";
import { PostgresConversationRepository } from "../src/integrations/lms/conversations/postgresConversationRepository.ts";

// Opt in only to a disposable database, never use M4_DATABASE_URL implicitly.
const url = process.env.RAG_TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (
    !["127.0.0.1", "localhost"].includes(target.hostname) ||
    target.port !== "55435" ||
    target.pathname !== "/m4_rag_demo"
  ) {
    throw new Error(
      "Repository tests require dedicated local m4_rag_demo database on port 55435",
    );
  }
}
const sql = url ? postgres(url, { max: 3 }) : null;
const repo = sql ? new PostgresConversationRepository(sql) : null;
const learner = randomUUID(),
  course = randomUUID();
afterAll(async () => {
  if (sql) {
    await sql`delete from m4_rag.ai_conversations where learner_id = ${learner}`;
    await sql.end();
  }
});

test.skipIf(!url)(
  "exchanges, citation snapshots and changed feedback survive a new repository instance",
  async () => {
    const c = await repo!.create(learner, course, "Variables");
    const citation = {
      chunkId: "historical-chunk",
      materialId: randomUUID(),
      courseId: course,
      chapterId: randomUUID(),
      lessonId: randomUUID(),
      versionKey: "v1",
      fileName: null,
      headingPath: "Variables",
      snippet: "A name refers to an object.",
      materialTitle: "Python",
    };
    const reply = await repo!.saveExchange({
      conversationId: c.id,
      question: "What is a variable?",
      answer: "A name refers to an object.",
      status: "answered",
      citations: [citation],
    });
    const fresh = new PostgresConversationRepository(sql!);
    expect((await fresh.listMessages(c.id)).map((m) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect((await fresh.getMessage(reply.message.id))?.citations).toEqual([
      citation,
    ]);
    await fresh.setRating(reply.message.id, "helpful");
    expect((await repo!.getMessage(reply.message.id))?.rating).toBe("helpful");
    await repo!.setRating(reply.message.id, "unhelpful");
    expect((await fresh.getMessage(reply.message.id))?.rating).toBe(
      "unhelpful",
    );
    expect(await fresh.list(randomUUID())).toEqual([]);
  },
);

test.skipIf(!url)(
  "failed exchanges are atomic and cannot leave a dangling user message",
  async () => {
    const c = await repo!.create(learner, course, null);
    await expect(
      repo!.saveExchange({
        conversationId: c.id,
        question: "Question",
        answer: "",
        status: "answered",
        citations: [],
      }),
    ).rejects.toThrow();
    expect(await repo!.listMessages(c.id)).toEqual([]);
  },
);

test.skipIf(!url)(
  "concurrent exchanges retain adjacent question/answer pairs and refusals are saved",
  async () => {
    const c = await repo!.create(learner, course, null);
    await Promise.all(
      ["one", "two"].map((question) =>
        repo!.saveExchange({
          conversationId: c.id,
          question,
          answer: question,
          status: "out_of_scope",
          citations: [],
        }),
      ),
    );
    const rows = await repo!.listMessages(c.id);
    expect(rows.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(rows[0].content).toBe(rows[1].content);
    expect(rows[2].content).toBe(rows[3].content);
    expect(rows[1].status).toBe("out_of_scope");
    await expect(repo!.setRating(rows[0].id, "helpful")).rejects.toThrow();
    await repo!.archive(c.id);
    await expect(
      repo!.saveExchange({
        conversationId: c.id,
        question: "late",
        answer: "late",
        status: "out_of_scope",
        citations: [],
      }),
    ).rejects.toThrow();
    expect((await repo!.list(learner)).some((row) => row.id === c.id)).toBe(
      false,
    );
    await expect(repo!.setRating(rows[1].id, "helpful")).rejects.toThrow();
  },
);

test.skipIf(!url)(
  "HTTP create, answer, history and feedback persist with ownership and course checks",
  async () => {
    const { createIntegrationApp } =
      await import("../src/integrations/lms/http/app.ts");
    const { createChatService } =
      await import("../src/services/chatService.ts");
    const { defaultRagConfig } = await import("../src/config.ts");
    const { Unauthenticated } = await import("../src/domain/errors.ts");
    const other = randomUUID();
    let entitled = true;
    const config = defaultRagConfig();
    const text = "A name refers to an object.";
    const hit = {
      id: "source-1",
      materialId: randomUUID(),
      courseId: course,
      chapterId: randomUUID(),
      lessonId: randomUUID(),
      versionKey: "v1",
      text,
      ordinal: 0,
      headingPath: "Variables",
      startOffset: 0,
      endOffset: text.length,
      fileName: null,
      materialTitle: "Python",
      score: 0.9,
      embedding: Array.from({ length: 768 }, () => 1),
    };
    const ports = {
      access: { canAskCourse: async () => entitled },
      embeddings: { embed: async () => [Array.from({ length: 768 }, () => 1)] },
      vectors: {
        search: async () => [hit],
        getSourceState: async () => ({ activeVersion: null, generation: 0 }),
        getActiveVersion: async () => null,
        getChunkById: async () => null,
        activateVersion: async () => {},
        deactivateMaterial: async () => {},
      },
      generator: {
        generate: async () => ({
          status: "answered" as const,
          answer: text,
          citedChunkIds: [hit.id],
          evidence: [{ chunkId: hit.id, quote: text }],
        }),
      },
      conversations: repo!,
    };
    const app = createIntegrationApp({
      internalKey: "index-secret",
      ingest: async () => null,
      answer: async () => null,
      chatSession: async (token) => {
        if (!["owner", "other"].includes(token)) throw new Unauthenticated();
        return {
          learnerId: token === "owner" ? learner : other,
          chat: createChatService(ports, config),
        };
      },
    });
    async function request(
      path: string,
      method = "GET",
      body?: unknown,
      token = "owner",
    ) {
      return app.handle(
        new Request("http://localhost/api/v1/rag/" + path, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
    }
    const created = await request("conversations", "POST", {
      courseId: course,
      title: "Variables",
    });
    expect(created.status).toBe(201);
    const conversationId = (await created.json()).data.id;
    const reply = await request(
      `conversations/${conversationId}/messages`,
      "POST",
      { question: "What is a variable?" },
    );
    expect(reply.status).toBe(200);
    const messageId = (await reply.json()).data.message.id;
    const history = await request(`conversations/${conversationId}/messages`);
    expect(history.status).toBe(200);
    const rows = (await history.json()).data;
    expect(rows.map((m: StoredMessage) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(rows[1].citations[0].snippet).toBe(text);
    expect(
      (
        await request(`messages/${messageId}/feedback`, "PUT", {
          rating: "helpful",
        })
      ).status,
    ).toBe(200);
    const page = await request(
      `conversations/${conversationId}/messages?limit=1&offset=1`,
    );
    expect(page.status).toBe(200);
    expect((await page.json()).data.map((m: StoredMessage) => m.id)).toEqual([
      messageId,
    ]);
    expect((await repo!.getMessage(messageId))?.rating).toBe("helpful");
    expect(
      (
        await request(
          `conversations/${conversationId}/messages`,
          "GET",
          undefined,
          "other",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await request(
          `messages/${messageId}/feedback`,
          "PUT",
          { rating: "unhelpful" },
          "other",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await request(`messages/${rows[0].id}/feedback`, "PUT", {
          rating: "helpful",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request("conversations", "POST", {
          courseId: course,
          learnerId: other,
        })
      ).status,
    ).toBe(422);
    entitled = false;
    expect(
      (await request(`conversations/${conversationId}/messages`)).status,
    ).toBe(403);
    expect(
      (
        await request(`messages/${messageId}/feedback`, "PUT", {
          rating: "unhelpful",
        })
      ).status,
    ).toBe(403);
    entitled = true;
    expect(
      (await request(`conversations/${conversationId}`, "DELETE")).status,
    ).toBe(200);
    expect(
      (await request(`conversations/${conversationId}/messages`)).status,
    ).toBe(404);
  },
);
