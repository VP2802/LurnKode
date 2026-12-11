import { PostgresConversationRepository } from "../../src/integrations/lms/conversations/postgresConversationRepository.ts";
import { createChatService } from "../../src/services/chatService.ts";
import { embeddingConfig, ragConfigFromEnv } from "../../src/config.ts";
import { LmsCourseAccessClient } from "../../src/integrations/lms/clients/lmsCourseAccessClient.ts";
import { LmsMaterialClient } from "../../src/integrations/lms/clients/lmsMaterialClient.ts";
import { DocumentChunker } from "../../src/infra/chunkers/documentChunker.ts";
import { createChunkerRegistry } from "../../src/infra/chunkers/chunkerRegistry.ts";
import { createParserRegistry } from "../../src/infra/parsers/parserRegistry.ts";
import { createEmbeddingAdapter } from "../../src/infra/embeddings/embeddingAdapter.ts";
import { createLlmAdapter } from "../../src/infra/llm/llmAdapter.ts";
import { connectPgvectorStore } from "../../src/integrations/lms/vector/connection.ts";
import { createIngestionService } from "../../src/services/ingestionService.ts";
import { createRetrievalService } from "../../src/services/retrievalService.ts";
import { createAnswerService } from "../../src/services/answerService.ts";
import { createIntegrationApp } from "../../src/integrations/lms/http/app.ts";

if (
  process.env.NODE_ENV === "production" ||
  process.env.RAG_ENABLE_LOCAL_INTEGRATION !== "true"
) {
  throw new Error(
    "Local integration requires RAG_ENABLE_LOCAL_INTEGRATION=true and non-production NODE_ENV",
  );
}
function required(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing ${name}`);
  return value;
}
const config = ragConfigFromEnv();
const baseUrl = required("M2_BASE_URL");
const internalKey = required("RAG_INTERNAL_SERVICE_KEY");
const materials = new LmsMaterialClient({
  baseUrl,
  internalKey: required("M2_INTERNAL_SERVICE_KEY"),
});
const embeddings = createEmbeddingAdapter(required("GEMINI_API_KEY"));
const generator = createLlmAdapter();
const port = Number(process.env.RAG_PORT ?? 8004);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid RAG_PORT");
const connection = connectPgvectorStore(
  required("M4_DATABASE_URL"),
  embeddingConfig,
);
const conversations = new PostgresConversationRepository(connection.client);
const ingestion = createIngestionService(
  {
    materials,
    embeddings,
    vectors: connection.store,
    parsers: createParserRegistry(),
    chunker: new DocumentChunker(
      createChunkerRegistry(),
      config.processing.chunk,
    ),
  },
  config,
);
// Access clients are request-scoped so a learner token is never shared.
async function authenticate(token: string) {
  const access = new LmsCourseAccessClient({ baseUrl, bearerToken: token });
  const learnerId = await access.getLearnerId();
  return { access, learnerId };
}

try {
  const app = createIntegrationApp({
    internalKey,
    chatSession: async (token) => {
      const { access, learnerId } = await authenticate(token);
      const chat = createChatService(
        {
          access,
          embeddings,
          vectors: connection.store,
          generator,
          conversations,
        },
        config,
      );
      return { learnerId, chat };
    },
    ingest: (id) => ingestion.ingestDocument(id),
    answer: async (token, input) => {
      const { access, learnerId } = await authenticate(token);
      const retrieval = createRetrievalService(
        { access, embeddings, vectors: connection.store },
        config,
      );
      return createAnswerService({ retrieval, generator }).answer({
        ...input,
        learnerId,
      });
    },
  }).listen({ hostname: "127.0.0.1", port, maxRequestBodySize: 16384 });
  console.log(`RAG local integration listening on http://127.0.0.1:${port}`);
  const shutdown = async () => {
    await app.stop();
    await connection.close();
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  await connection.close();
  throw error;
}
