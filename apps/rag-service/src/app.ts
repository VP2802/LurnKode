import { Elysia, t } from "elysia";
import type { RagConfig } from "./config";
import type { IngestionService, ChatService } from "./services/ports/serviceContracts";
import type { IdentityVerifier } from "./services/ports/lmsClient";
import { AccessDenied, MissingResource, Unauthenticated } from "./domain/errors";
import { createChatRoutes } from "./integrations/lms/http/chatRoutes";
import { toHttpFailure } from "./http/errors";

export function createRagApp(
  services: { ingestion: IngestionService; chat: ChatService | ((token: string) => ChatService) },
  identity: IdentityVerifier,
  _config: RagConfig,
  internalKey: string,
) {
  if (!internalKey.trim()) throw new Error("Missing internal service key");
  return new Elysia({ normalize: false })
    .onError(({ error, code, set }) => {
      const failure = toHttpFailure(error instanceof MissingResource ? new AccessDenied() : error, code);
      set.status = failure.status;
      return { success: false, error: { code: failure.code, message: failure.message } };
    })
    .get("/health", () => ({ success: true }))
    .use(createChatRoutes(async token => {
      const learner = await identity.verifyBearer(token);
      if (!learner) throw new Unauthenticated();
      return { ...learner, chat: typeof services.chat === "function" ? services.chat(token) : services.chat };
    }, ""))
    .post("/internal/rag/reindex", async ({ headers, body }) => {
      if (headers["x-internal-service-key"] !== internalKey) throw new Unauthenticated();
      return { success: true, data: await services.ingestion.ingestDocument(body.materialId) };
    }, { body: t.Object({ materialId: t.String({ format: "uuid" }) }, { additionalProperties: false }) });
}
