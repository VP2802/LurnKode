import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { createChatService } from "../src/services/chatService.ts";
import { defaultRagConfig } from "../src/config.ts";
import {
  AccessDenied,
  InvalidInput,
  MissingResource,
} from "../src/domain/errors.ts";
import type { ChatDependencies } from "../src/services/ports/serviceContracts.ts";
import type {
  StoredConversation,
  StoredMessage,
} from "../src/domain/conversation.ts";

function setup() {
  const learner = randomUUID(),
    course = randomUUID(),
    other = randomUUID();
  const conversation: StoredConversation = {
    id: randomUUID(),
    learnerId: learner,
    courseId: course,
    title: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    archived: false,
  };
  const assistant: StoredMessage = {
    id: randomUUID(),
    conversationId: conversation.id,
    role: "assistant",
    content: "Insufficient evidence",
    status: "out_of_scope",
    citations: [],
    rating: null,
    createdAt: new Date().toISOString(),
  };
  let allowed = true;
  let writes = 0;
  const ports: ChatDependencies = {
    access: { canAskCourse: async () => allowed },
    embeddings: { embed: async () => [Array.from({ length: 768 }, () => 1)] },
    generator: {
      generate: async () => {
        throw new Error("No sources: must not call generator");
      },
    },
    vectors: {
      search: async () => [],
      getChunkById: async () => null,
    },
    conversations: {
      create: async (learnerId, courseId, title) => {
        writes++;
        return { ...conversation, learnerId, courseId, title };
      },
      list: async () => [
        conversation,
        { ...conversation, id: randomUUID(), learnerId: other },
      ],
      get: async (id) => (id === conversation.id ? conversation : null),
      archive: async () => {
        writes++;
        conversation.archived = true;
      },
      listMessages: async () => [assistant],
      recentMessages: async () => [],
      getMessage: async (id) => (id === assistant.id ? assistant : null),
      saveExchange: async (input) => {
        writes++;
        return {
          message: {
            ...assistant,
            content: input.answer,
            status: input.status,
            citations: input.citations,
          },
          citations: input.citations,
        };
      },
      setRating: async (_id, rating) => {
        writes++;
        assistant.rating = rating;
      },
    },
  };
  return {
    chat: createChatService(ports, defaultRagConfig()),
    ports,
    learner,
    course,
    other,
    conversation,
    assistant,
    deny: () => {
      allowed = false;
    },
    writes: () => writes,
  };
}

test("creation checks course entitlement before writing", async () => {
  const s = setup();
  s.deny();
  await expect(
    s.chat.createConversation(s.learner, s.course, null),
  ).rejects.toBeInstanceOf(AccessDenied);
  expect(s.writes()).toBe(0);
});
test("creation validates and trims the optional title", async () => {
  const s = setup();
  expect(
    (await s.chat.createConversation(s.learner, s.course, "  Variables  "))
      .title,
  ).toBe("Variables");
  await expect(
    s.chat.createConversation(s.learner, s.course, "x".repeat(201)),
  ).rejects.toBeInstanceOf(InvalidInput);
});
test("conversation listing excludes foreign ownership even if repository returns it", async () => {
  const s = setup();
  expect((await s.chat.listConversations(s.learner)).map((c) => c.id)).toEqual([
    s.conversation.id,
  ]);
  s.deny();
  expect(await s.chat.listConversations(s.learner)).toEqual([]);
});
test("foreign learners cannot read history or rate another learner's reply", async () => {
  const s = setup();
  await expect(
    s.chat.listConversationMessages(s.other, s.conversation.id),
  ).rejects.toBeInstanceOf(MissingResource);
  await expect(
    s.chat.rateAnswer(s.other, s.assistant.id, "helpful"),
  ).rejects.toBeInstanceOf(MissingResource);
  expect(s.writes()).toBe(0);
});
test("history and feedback require current course access", async () => {
  const s = setup();
  s.deny();
  await expect(
    s.chat.listConversationMessages(s.learner, s.conversation.id),
  ).rejects.toBeInstanceOf(AccessDenied);
  await expect(
    s.chat.rateAnswer(s.learner, s.assistant.id, "helpful"),
  ).rejects.toBeInstanceOf(AccessDenied);
  expect(s.writes()).toBe(0);
});
test("feedback can be changed and is returned with message history", async () => {
  const s = setup();
  await s.chat.rateAnswer(s.learner, s.assistant.id, "helpful");
  expect(
    (await s.chat.listConversationMessages(s.learner, s.conversation.id))[0]
      .rating,
  ).toBe("helpful");
  await s.chat.rateAnswer(s.learner, s.assistant.id, "unhelpful");
  expect(
    (await s.chat.listConversationMessages(s.learner, s.conversation.id))[0]
      .rating,
  ).toBe("unhelpful");
});
test("feedback rejects user messages, invalid values, and unknown IDs", async () => {
  const s = setup();
  await expect(
    s.chat.rateAnswer(s.learner, s.assistant.id, "bad" as any),
  ).rejects.toBeInstanceOf(InvalidInput);
  s.assistant.role = "user";
  await expect(
    s.chat.rateAnswer(s.learner, s.assistant.id, "helpful"),
  ).rejects.toBeInstanceOf(MissingResource);
  await expect(
    s.chat.rateAnswer(s.learner, randomUUID(), "helpful"),
  ).rejects.toBeInstanceOf(MissingResource);
  expect(s.writes()).toBe(0);
});
test("a refusal is persisted just like an answered exchange", async () => {
  const s = setup();
  const reply = await s.chat.answerQuestion({
    learnerId: s.learner,
    conversationId: s.conversation.id,
    question: "Unsupported topic",
  });
  expect(reply.message.status).toBe("out_of_scope");
  expect(reply.citations).toEqual([]);
  expect(s.writes()).toBe(1);
});
test("archive prevents subsequent reads and feedback", async () => {
  const s = setup();
  await s.chat.archiveConversation(s.learner, s.conversation.id);
  await expect(
    s.chat.listConversationMessages(s.learner, s.conversation.id),
  ).rejects.toBeInstanceOf(MissingResource);
  await expect(
    s.chat.rateAnswer(s.learner, s.assistant.id, "helpful"),
  ).rejects.toBeInstanceOf(MissingResource);
});

test("history rejects unbounded or invalid pagination", async () => {
  const s = setup();
  for (const page of [
    { limit: 0 },
    { limit: 101 },
    { offset: -1 },
    { limit: 1.5 },
  ]) {
    await expect(
      s.chat.listConversationMessages(s.learner, s.conversation.id, page),
    ).rejects.toBeInstanceOf(InvalidInput);
    await expect(
      s.chat.listConversations(s.learner, page),
    ).rejects.toBeInstanceOf(InvalidInput);
  }
});

test("saved source quotes survive corpus replacement and cannot be accessed by another owner", async () => {
  const s = setup();
  s.assistant.citations = [
    {
      chunkId: "old-chunk",
      courseId: s.course,
      chapterId: s.course,
      lessonId: s.course,
      materialId: s.course,
      versionKey: "old",
      fileName: null,
      headingPath: "Variables",
      snippet: "Saved evidence",
      materialTitle: "Old source",
    },
  ];
  const source = await s.chat.getCitationSource(
    s.learner,
    s.assistant.id,
    "old-chunk",
  );
  expect(source).toMatchObject({
    text: "Saved evidence",
    materialTitle: "Old source",
    isSnapshot: true,
  });
  await expect(
    s.chat.getCitationSource(s.other, s.assistant.id, "old-chunk"),
  ).rejects.toBeInstanceOf(MissingResource);
  await expect(
    s.chat.getCitationSource(s.learner, s.assistant.id, "forged"),
  ).rejects.toBeInstanceOf(MissingResource);
});

test("specific follow-up after an overview embeds the conversation topic", async () => {
  const s = setup();
  const prior = "Give me an overview of this class.";
  const question = "What does this Python loop return?";
  s.ports.conversations.recentMessages = async () => [
    { ...s.assistant, role: "user", content: prior },
  ];
  s.ports.vectors.courseOverview = async () => {
    throw new Error("A specific question should use similarity search");
  };
  const embedded: string[] = [];
  s.ports.embeddings.embed = async (texts) => {
    embedded.push(...texts);
    return [Array.from({ length: 768 }, () => 1)];
  };

  await s.chat.answerQuestion({
    learnerId: s.learner,
    conversationId: s.conversation.id,
    question,
  });
  expect(embedded).toHaveLength(1);
  expect(embedded[0]).toContain(prior);
  expect(embedded[0]).toContain(question);
});
