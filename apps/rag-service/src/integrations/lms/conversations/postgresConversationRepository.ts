import { pageOptions } from "../../../services/pagination.ts";
import type {
  PageOptions,
  SaveExchangeInput,
} from "../../../services/ports/conversationRepository.ts";
import type { Sql } from "postgres";
import { randomUUID } from "node:crypto";
import type { ConversationRepository } from "../../../services/ports/conversationRepository.ts";
import type {
  StoredConversation,
  StoredMessage,
  Rating,
} from "../../../domain/conversation.ts";
import type { Citation } from "../../../domain/citation.ts";
import { MissingResource } from "../../../domain/errors.ts";

type ConversationRow = {
  id: string;
  learner_id: string;
  course_id: string;
  title: string | null;
  archived: boolean;
  created_at: Date | string;
  updated_at: Date | string;
};
type MessageRow = {
  id: string;
  conversation_id: string;
  role: StoredMessage["role"];
  content: string;
  status: StoredMessage["status"];
  citations: Citation[] | string;
  rating: Rating | null;
  created_at: Date | string;
};
const toStoredConversation = (row: ConversationRow): StoredConversation => ({
  id: row.id,
  learnerId: row.learner_id,
  courseId: row.course_id,
  title: row.title,
  archived: row.archived,
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
});
const toStoredMessage = (row: MessageRow): StoredMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  role: row.role,
  content: row.content,
  status: row.status,
  citations: typeof row.citations === "string" ? JSON.parse(row.citations) : row.citations,
  rating: row.rating,
  createdAt: new Date(row.created_at).toISOString(),
});

export class PostgresConversationRepository implements ConversationRepository {
  constructor(private readonly sql: Sql) {}
  async create(learnerId: string, courseId: string, title: string | null) {
    const [row] = await this.sql<
      ConversationRow[]
    >`insert into m4_rag.ai_conversations (id, learner_id, course_id, title)
      values (${randomUUID()}, ${learnerId}, ${courseId}, ${title}) returning *`;
    return toStoredConversation(row);
  }
  async list(learnerId: string, courseId?: string, page?: PageOptions) {
    const { limit, offset } = pageOptions(page);
    const rows = await this.sql<
      ConversationRow[]
    >`select * from m4_rag.ai_conversations
      where learner_id = ${learnerId} and not archived ${courseId ? this.sql`and course_id = ${courseId}` : this.sql``}
      order by updated_at desc, id limit ${limit} offset ${offset}`;
    return rows.map(toStoredConversation);
  }
  async get(id: string) {
    const [row] = await this.sql<
      ConversationRow[]
    >`select * from m4_rag.ai_conversations where id = ${id}`;
    return row ? toStoredConversation(row) : null;
  }
  async archive(id: string) {
    await this
      .sql`update m4_rag.ai_conversations set archived = true, updated_at = clock_timestamp() where id = ${id}`;
  }
  async listMessages(conversationId: string, page?: PageOptions) {
    const { limit, offset } = pageOptions(page);
    const rows = await this.sql<MessageRow[]>`select * from m4_rag.ai_messages
      where conversation_id = ${conversationId}
      order by sequence
      limit ${limit} offset ${offset}`;
    return rows.map(toStoredMessage);
  }
  async recentMessages(conversationId: string, limit: number) {
    pageOptions({ limit });
    const rows = await this.sql<
      MessageRow[]
    >`select * from m4_rag.ai_messages where conversation_id=${conversationId} order by sequence desc limit ${limit}`;
    return rows.reverse().map(toStoredMessage);
  }
  async getMessage(id: string) {
    const [row] = await this.sql<
      MessageRow[]
    >`select * from m4_rag.ai_messages where id = ${id}`;
    return row ? toStoredMessage(row) : null;
  }
  async saveExchange(input: SaveExchangeInput) {
    // Lock the parent before inserting either message: concurrent exchanges remain
    // adjacent and an archive cannot race a partially persisted exchange.
    const saved = await this.sql.begin(async (tx) => {
      const lockedConversations =
        await tx`select id from m4_rag.ai_conversations where id = ${input.conversationId} and not archived for update`;
      if (!lockedConversations.length) throw new MissingResource();
      await tx`insert into m4_rag.ai_messages (id, conversation_id, role, content)
        values (${randomUUID()}, ${input.conversationId}, 'user', ${input.question})`;
      const [row] = await tx<
        MessageRow[]
      >`insert into m4_rag.ai_messages (id, conversation_id, role, content, status, citations)
        values (${randomUUID()}, ${input.conversationId}, 'assistant', ${input.answer}, ${input.status}, ${JSON.stringify(input.citations)}::text::jsonb) returning *`;
      await tx`update m4_rag.ai_conversations set updated_at = clock_timestamp() where id = ${input.conversationId}`;
      return toStoredMessage(row);
    });
    return { message: saved, citations: saved.citations };
  }
  async setRating(messageId: string, rating: Rating) {
    await this.sql.begin(async (tx) => {
      const lockedConversations =
        await tx`select c.id from m4_rag.ai_conversations c join m4_rag.ai_messages m on m.conversation_id = c.id
        where m.id = ${messageId} and m.role = 'assistant' and not c.archived for update of c`;
      if (!lockedConversations.length) throw new MissingResource();
      await tx`update m4_rag.ai_messages set rating = ${rating} where id = ${messageId} and role = 'assistant'`;
    });
  }
}
