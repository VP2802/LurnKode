import {
  buildConversationContext,
  MAX_HISTORY_MESSAGES,
} from "./conversationContext.ts";
import { throwIfCancelled } from "./cancellation.ts";
import { pageOptions } from "./pagination.ts";
import type { PageOptions } from "./ports/conversationRepository.ts";
import type { RagConfig } from "../config.ts";
import type {
  Rating,
  StoredConversation,
  StoredMessage,
  TutorReply,
} from "../domain/conversation.ts";
import type { CitationSource } from "../domain/citation.ts";
import type {
  ChatDependencies,
  ChatService,
} from "./ports/serviceContracts.ts";
import {
  AccessDenied,
  MissingResource,
  InvalidInput,
} from "../domain/errors.ts";
import { validateExternalId, validateText } from "./validation.ts";
import { answerCourseQuestion } from "./answerService.ts";
import { createRetrievalService } from "./retrievalService.ts";
export { verifiedCitations } from "./answerService.ts";

export function createChatService(
  ports: ChatDependencies,
  config: RagConfig,
): ChatService {
  const snapshot = { ...config };
  return {
    listConversations: (learnerId, page) =>
      listConversations(ports, learnerId, page),
    createConversation: (learnerId, courseId, title) =>
      createConversation(ports, learnerId, courseId, title),
    ownedConversation: (learnerId, conversationId) =>
      ownedConversation(ports, learnerId, conversationId),
    archiveConversation: (learnerId, conversationId) =>
      archiveConversation(ports, learnerId, conversationId),
    listConversationMessages: (learnerId, conversationId, page) =>
      listConversationMessages(ports, learnerId, conversationId, page),
    answerQuestion: (input) => answerQuestion(input, ports, snapshot),
    rateAnswer: (learnerId, messageId, rating) =>
      rateAnswer(ports, learnerId, messageId, rating),
    getCitationSource: (learnerId, messageId, chunkId) =>
      getCitationSource(ports, learnerId, messageId, chunkId),
  };
}
export async function listConversations(
  ports: ChatDependencies,
  learnerId: string,
  page?: PageOptions,
): Promise<StoredConversation[]> {
  const learner = validateExternalId(learnerId);
  const rows = await ports.conversations.list(
    learner,
    undefined,
    pageOptions(page),
  );
  const allowed = new Map<string, boolean>();
  const result: StoredConversation[] = [];
  for (const row of rows) {
    if (row.learnerId !== learner || row.archived) continue;
    if (!allowed.has(row.courseId))
      allowed.set(
        row.courseId,
        await ports.access.canAskCourse(learner, row.courseId),
      );
    if (allowed.get(row.courseId)) result.push(row);
  }
  return result;
}

export async function createConversation(
  ports: ChatDependencies,
  learnerId: string,
  courseId: string,
  title: string | null,
): Promise<StoredConversation> {
  const learner = validateExternalId(learnerId);
  const course = validateExternalId(courseId);
  const normalizedTitle =
    title === null ? null : validateText(title, "conversation title").trim();
  if (normalizedTitle !== null && normalizedTitle.length > 200)
    throw new InvalidInput("Title exceeds 200 characters");
  if (!(await ports.access.canAskCourse(learner, course)))
    throw new AccessDenied();
  return ports.conversations.create(learner, course, normalizedTitle);
}
export async function ownedConversation(
  ports: ChatDependencies,
  learnerId: string,
  conversationId: string,
): Promise<StoredConversation> {
  const learner = validateExternalId(learnerId);
  const id = validateExternalId(conversationId);
  const conversation = await ports.conversations.get(id);
  if (
    !conversation ||
    conversation.id !== id ||
    conversation.archived ||
    conversation.learnerId !== learner
  ) {
    throw new MissingResource();
  }
  if (!(await ports.access.canAskCourse(learner, conversation.courseId)))
    throw new AccessDenied();
  return conversation;
}
export async function archiveConversation(
  ports: ChatDependencies,
  learnerId: string,
  conversationId: string,
): Promise<void> {
  const conversation = await ownedConversation(
    ports,
    learnerId,
    conversationId,
  );
  await ports.conversations.archive(conversation.id);
}
export async function listConversationMessages(
  ports: ChatDependencies,
  learnerId: string,
  conversationId: string,
  page?: PageOptions,
): Promise<StoredMessage[]> {
  const conversation = await ownedConversation(
    ports,
    learnerId,
    conversationId,
  );
  return ports.conversations.listMessages(conversation.id, pageOptions(page));
}

export async function answerQuestion(
  input: {
    learnerId: string;
    conversationId: string;
    question: string;
    signal?: AbortSignal;
  },
  ports: ChatDependencies,
  config: RagConfig,
): Promise<TutorReply> {
  const conversation = await ownedConversation(
    ports,
    input.learnerId,
    input.conversationId,
  );
  throwIfCancelled(input.signal);
  const recent = await ports.conversations.recentMessages(
    conversation.id,
    MAX_HISTORY_MESSAGES,
  );
  const context = buildConversationContext(
    input.question,
    recent,
    conversation.id,
  );
  const result = await answerCourseQuestion(
    {
      learnerId: input.learnerId,
      courseId: conversation.courseId,
      question: input.question,
      ...context,
      signal: input.signal,
    },
    {
      retrieval: createRetrievalService(ports, config),
      generator: ports.generator,
    },
  );
  await ownedConversation(ports, input.learnerId, conversation.id);
  throwIfCancelled(input.signal);
  return ports.conversations.saveExchange({
    conversationId: conversation.id,
    question: result.question,
    answer: result.answer,
    status: result.status,
    citations: result.citations,
  });
}

async function ownedAssistantMessage(
  ports: ChatDependencies,
  learnerId: string,
  messageId: string,
): Promise<StoredMessage> {
  const learner = validateExternalId(learnerId);
  const id = validateExternalId(messageId);
  const message = await ports.conversations.getMessage(id);
  if (!message || message.id !== id || message.role !== "assistant")
    throw new MissingResource();
  await ownedConversation(ports, learner, message.conversationId);
  return message;
}

export async function rateAnswer(
  ports: ChatDependencies,
  learnerId: string,
  messageId: string,
  rating: Rating,
): Promise<void> {
  if (rating !== "helpful" && rating !== "unhelpful")
    throw new InvalidInput("Invalid rating");
  const message = await ownedAssistantMessage(ports, learnerId, messageId);
  await ports.conversations.setRating(message.id, rating);
}

export async function getCitationSource(
  ports: ChatDependencies,
  learnerId: string,
  messageId: string,
  chunkId: string,
): Promise<CitationSource> {
  const message = await ownedAssistantMessage(ports, learnerId, messageId);
  const citation = message.citations.find((c) => c.chunkId === chunkId);
  if (!citation) throw new MissingResource();
  const chunk = await ports.vectors.getChunkById(chunkId);
  const available =
    chunk &&
    chunk.id === citation.chunkId &&
    chunk.courseId === citation.courseId &&
    chunk.materialId === citation.materialId &&
    chunk.versionKey === citation.versionKey;
  return {
    fileName: citation.fileName,
    materialTitle: citation.materialTitle,
    text: available
      ? chunk.text
      : (citation.quotes ?? [citation.snippet]).join("\n…\n"),
    isSnapshot: !available,
    ...(citation.location ? { location: { ...citation.location } } : {}),
  };
}
