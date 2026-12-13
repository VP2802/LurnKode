import type {
  Rating,
  StoredConversation,
  StoredMessage,
  TutorReply,
  AnswerStatus,
} from "../../domain/conversation.ts";
import type { Citation } from "../../domain/citation.ts";

export interface PageOptions {
  limit?: number;
  offset?: number;
}

export interface SaveExchangeInput {
  conversationId: string;
  question: string;
  answer: string;
  status: AnswerStatus;
  citations: Citation[];
}

export interface ConversationRepository {
  create(
    learnerId: string,
    courseId: string,
    title: string | null,
  ): Promise<StoredConversation>;
  list(
    learnerId: string,
    courseId?: string,
    page?: PageOptions,
  ): Promise<StoredConversation[]>;
  get(id: string): Promise<StoredConversation | null>;
  archive(id: string): Promise<void>;
  listMessages(
    conversationId: string,
    page?: PageOptions,
  ): Promise<StoredMessage[]>;
  recentMessages(
    conversationId: string,
    limit: number,
  ): Promise<StoredMessage[]>;
  getMessage(messageId: string): Promise<StoredMessage | null>;
  saveExchange(input: SaveExchangeInput): Promise<TutorReply>;
  setRating(messageId: string, rating: Rating): Promise<void>;
}
