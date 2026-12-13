import { chmodSync } from "node:fs";
import { Database, type SQLQueryBindings } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import type {
  ConversationRepository,
  PageOptions,
  SaveExchangeInput,
} from "../../services/ports/conversationRepository.ts";
import type {
  Rating,
  StoredConversation,
  StoredMessage,
} from "../../domain/conversation.ts";
import { MissingResource } from "../../domain/errors.ts";
import { pageOptions } from "../../services/pagination.ts";

interface ConversationRow {
  id: string;
  learner_id: string;
  course_id: string;
  title: string | null;
  archived: number;
  created_at: string;
  updated_at: string;
}
interface MessageRow {
  id: string;
  conversation_id: string;
  role: StoredMessage["role"];
  content: string;
  status: StoredMessage["status"];
  citations: string;
  rating: Rating | null;
  created_at: string;
}
const conversation = (row: ConversationRow): StoredConversation => ({
  id: row.id,
  learnerId: row.learner_id,
  courseId: row.course_id,
  title: row.title,
  archived: !!row.archived,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
const message = (row: MessageRow): StoredMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  role: row.role,
  content: row.content,
  status: row.status,
  citations: JSON.parse(row.citations),
  rating: row.rating,
  createdAt: row.created_at,
});

/** Local durable storage using Bun's built-in SQLite; no database server. */
export class SqliteConversationRepository implements ConversationRepository {
  private readonly database: Database;
  constructor(path: string) {
    this.database = new Database(path, { create: true, strict: true });
    if (path !== ":memory:") chmodSync(path, 0o600);
    this.database.exec(
      "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;",
    );
    this.database.exec(`
   CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY, learner_id TEXT NOT NULL, course_id TEXT NOT NULL,
    title TEXT CHECK(title IS NULL OR (length(trim(title)) BETWEEN 1 AND 200)),
    archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS conversation_owner ON conversations(learner_id,updated_at DESC,id);
   CREATE TABLE IF NOT EXISTS messages (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('user','assistant')),
    content TEXT NOT NULL CHECK(length(trim(content))>0),
    status TEXT CHECK(status IN ('answered','out_of_scope')),
    citations TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(citations) AND json_type(citations)='array'),
    rating TEXT CHECK(rating IN ('helpful','unhelpful')), created_at TEXT NOT NULL,
    CHECK((role='user' AND status IS NULL AND rating IS NULL AND citations='[]') OR (role='assistant' AND status IS NOT NULL)),
    CHECK(status IS NOT 'out_of_scope' OR citations='[]')
   );
   CREATE INDEX IF NOT EXISTS message_order ON messages(conversation_id,sequence);
  `);
  }
  private rows<T>(query: string, ...bindings: SQLQueryBindings[]): T[] {
    return this.database.query<T, SQLQueryBindings[]>(query).all(...bindings);
  }
  private execute(query: string, ...bindings: SQLQueryBindings[]) {
    this.database.query(query).run(...bindings);
  }
  close() {
    this.database.close();
  }
  async create(learnerId: string, courseId: string, title: string | null) {
    const id = randomUUID(),
      now = new Date().toISOString();
    this.execute(
      "INSERT INTO conversations (id,learner_id,course_id,title,created_at,updated_at) VALUES (?,?,?,?,?,?)",
      id,
      learnerId,
      courseId,
      title,
      now,
      now,
    );
    return conversation(
      this.rows<ConversationRow>(
        "SELECT * FROM conversations WHERE id=?",
        id,
      )[0],
    );
  }
  async list(learnerId: string, courseId?: string, page?: PageOptions) {
    const { limit, offset } = pageOptions(page);
    const condition = courseId ? " AND course_id=?" : "";
    const parameters: SQLQueryBindings[] = courseId
      ? [learnerId, courseId, limit, offset]
      : [learnerId, limit, offset];
    return this.rows<ConversationRow>(
      `SELECT * FROM conversations WHERE learner_id=? AND archived=0${condition} ORDER BY updated_at DESC,id LIMIT ? OFFSET ?`,
      ...parameters,
    ).map(conversation);
  }
  async get(id: string) {
    const row = this.rows<ConversationRow>(
      "SELECT * FROM conversations WHERE id=?",
      id,
    )[0];
    return row ? conversation(row) : null;
  }
  async archive(id: string) {
    this.execute(
      "UPDATE conversations SET archived=1,updated_at=? WHERE id=?",
      new Date().toISOString(),
      id,
    );
  }
  async listMessages(conversationId: string, page?: PageOptions) {
    const { limit, offset } = pageOptions(page);
    return this.rows<MessageRow>(
      "SELECT * FROM messages WHERE conversation_id=? ORDER BY sequence LIMIT ? OFFSET ?",
      conversationId,
      limit,
      offset,
    ).map(message);
  }
  async recentMessages(conversationId: string, limit: number) {
    pageOptions({ limit });
    return this.rows<MessageRow>(
      "SELECT * FROM messages WHERE conversation_id=? ORDER BY sequence DESC LIMIT ?",
      conversationId,
      limit,
    )
      .reverse()
      .map(message);
  }
  async getMessage(id: string) {
    const row = this.rows<MessageRow>(
      "SELECT * FROM messages WHERE id=?",
      id,
    )[0];
    return row ? message(row) : null;
  }
  async saveExchange(input: SaveExchangeInput) {
    return this.database
      .transaction(() => {
        if (
          !this.rows(
            "SELECT id FROM conversations WHERE id=? AND archived=0",
            input.conversationId,
          ).length
        )
          throw new MissingResource();
        const now = new Date().toISOString();
        this.execute(
          "INSERT INTO messages (id,conversation_id,role,content,created_at) VALUES (?,?,'user',?,?)",
          randomUUID(),
          input.conversationId,
          input.question,
          now,
        );
        const answerId = randomUUID();
        this.execute(
          "INSERT INTO messages (id,conversation_id,role,content,status,citations,created_at) VALUES (?,?,'assistant',?,?,?,?)",
          answerId,
          input.conversationId,
          input.answer,
          input.status,
          JSON.stringify(input.citations),
          now,
        );
        this.execute(
          "UPDATE conversations SET updated_at=? WHERE id=?",
          now,
          input.conversationId,
        );
        const saved = message(
          this.rows<MessageRow>(
            "SELECT * FROM messages WHERE id=?",
            answerId,
          )[0],
        );
        return { message: saved, citations: saved.citations };
      })
      .immediate();
  }
  async setRating(messageId: string, rating: Rating) {
    this.database
      .transaction(() => {
        const eligible = this.rows(
          "SELECT m.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=? AND m.role='assistant' AND c.archived=0",
          messageId,
        );
        if (!eligible.length) throw new MissingResource();
        this.execute(
          "UPDATE messages SET rating=? WHERE id=?",
          rating,
          messageId,
        );
      })
      .immediate();
  }
}
