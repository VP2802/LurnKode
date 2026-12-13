import { PostgresConversationRepository } from "./integrations/lms/conversations/postgresConversationRepository.ts";
import { createChatService } from "./services/chatService.ts";
import { embeddingConfig, ragConfigFromEnv } from "./config.ts";
import { LmsMaterialClient } from "./integrations/lms/clients/lmsMaterialClient.ts";
import { DocumentChunker } from "./infra/chunkers/documentChunker.ts";
import { createChunkerRegistry } from "./infra/chunkers/chunkerRegistry.ts";
import { createParserRegistry } from "./infra/parsers/parserRegistry.ts";
import { createEmbeddingAdapter } from "./infra/embeddings/embeddingAdapter.ts";
import { createLlmAdapter } from "./infra/llm/llmAdapter.ts";
import { connectPgvectorStore } from "./integrations/lms/vector/connection.ts";
import { createIngestionService } from "./services/ingestionService.ts";
import { createRemoteJWKSet } from "jose";
import { createM1Verifier } from "./integrations/lms/clients/m1Identity";
import { LmsCourseAccessClient } from "./integrations/lms/clients/lmsCourseAccessClient";
import { createRagApp } from "./app";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const baseUrl = required("M2_BASE_URL");
const internalKey = required("INTERNAL_SERVICE_KEY");
const verifier = createM1Verifier(
  createRemoteJWKSet(new URL(required("M1_JWKS_URL"))),
  required("JWT_ISSUER"), required("JWT_AUDIENCE"),
);
const config = ragConfigFromEnv();
const materials = new LmsMaterialClient({ baseUrl, internalKey });
const embeddings = createEmbeddingAdapter(required("GEMINI_API_KEY"));
const generator = createLlmAdapter();
const connection = connectPgvectorStore(required("M4_DATABASE_URL"), embeddingConfig);
try {
  const sql = connection.client;
  await sql.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('m4_rag_migrations'))`;
    const [row] = await tx`SELECT to_regnamespace('m4_rag') IS NOT NULL AS initialized`;
    if (!row.initialized) {
      await tx.file(new URL("./integrations/lms/vector/schema.local.sql", import.meta.url).pathname);
    }
    await tx.file(new URL("./integrations/lms/conversations/migrations/0001_conversations.sql", import.meta.url).pathname);
  });
  const conversations = new PostgresConversationRepository(sql);
  const ingestion = createIngestionService({
    materials, embeddings, vectors: connection.store, parsers: createParserRegistry(),
    chunker: new DocumentChunker(createChunkerRegistry(), config.processing.chunk),
  }, config);
  const app = createRagApp({
    ingestion,
    chat: token => createChatService({
      access: new LmsCourseAccessClient({ baseUrl, bearerToken: token }),
      embeddings, vectors: connection.store, generator, conversations,
    }, config),
  }, verifier, config, internalKey).listen({ port: Number(process.env.PORT ?? process.env.M4_PORT ?? 4004), hostname: "0.0.0.0", maxRequestBodySize: 16384 });
  async function shutdown() {
    await app.stop();
    await connection.close();
  }
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch (error) {
  await connection.close();
  throw error;
}
