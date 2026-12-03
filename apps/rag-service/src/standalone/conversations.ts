import { throwIfCancelled } from "../services/cancellation.ts";
import type { ChatService } from "../services/ports/serviceContracts.ts";
import { InvalidInput, InvalidOutput } from "../domain/errors.ts";
import { validateText, validateExternalId } from "../services/validation.ts";
import { MAX_QUESTION_CHARACTERS } from "../services/retrievalService.ts";
import { selectCollection } from "./collections.ts";

export interface LocalChatSession {
  learnerId: string;
  chat: ChatService;
}
/** Both CLI and HTTP save the same conversation format before returning. */
export async function askInConversation(
  session: LocalChatSession,
  collections: readonly string[],
  input: {
    question: string;
    collectionId?: string;
    conversationId?: string;
    signal?: AbortSignal;
  },
) {
  throwIfCancelled(input.signal);
  const question = validateText(input.question, "question").trim();
  if (question.length > MAX_QUESTION_CHARACTERS)
    throw new InvalidInput("Question exceeds character limit");
  const { learnerId, chat } = session;
  const conversation = input.conversationId
    ? await chat.ownedConversation(learnerId, input.conversationId)
    : await chat.createConversation(
        learnerId,
        selectCollection(collections, input.collectionId),
        question.slice(0, 80),
      );
  if (
    input.collectionId &&
    validateExternalId(input.collectionId) !== conversation.courseId
  )
    throw new InvalidInput("Conversation belongs to a different collection");
  const reply = await chat.answerQuestion({
    learnerId,
    conversationId: conversation.id,
    question,
    signal: input.signal,
  });
  if (reply.message.status === null)
    throw new InvalidOutput("Assistant response has no status");
  return {
    conversationId: conversation.id,
    messageId: reply.message.id,
    courseId: conversation.courseId,
    question,
    status: reply.message.status,
    answer: reply.message.content,
    citations: reply.citations,
  };
}
