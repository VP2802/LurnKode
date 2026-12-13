import { requireBearerToken } from "./authentication.ts";
import { toHttpFailure } from "../../../http/errors.ts";
import { courseQuestionSchema } from "./schemas.ts";
import { createChatRoutes, type ChatSessionFactory } from "./chatRoutes.ts";
import { Elysia } from "elysia";
import { InvalidInput, Unauthenticated } from "../../../domain/errors.ts";
import { validateExternalId } from "../../../services/validation.ts";

interface IntegrationDependencies {
  internalKey: string;
  chatSession?: ChatSessionFactory;
  ingest(materialId: string): Promise<unknown>;
  // Implementations must resolve the token through M1 and verify M2 enrollment.
  answer(
    token: string,
    input: { courseId: string; question: string },
  ): Promise<unknown>;
}

/** Local integration transport; the production entry remains gated. */
export function createIntegrationApp(deps: IntegrationDependencies) {
  if (!deps.internalKey.trim())
    throw new InvalidInput("Indexing key is required");
  return new Elysia({ normalize: false })
    .onError(({ error, code, set }) => {
      const { status, code: errorCode, message } = toHttpFailure(error, code);
      set.status = status;
      return { success: false, error: { code: errorCode, message } };
    })
    .use(createChatRoutes(deps.chatSession))
    .get("/health", () => ({
      success: true,
      data: { mode: "local-integration" },
    }))
    .post("/internal/index/:materialId", async ({ params, headers }) => {
      if (headers["x-internal-service-key"] !== deps.internalKey)
        throw new Unauthenticated();
      return {
        success: true,
        data: await deps.ingest(validateExternalId(params.materialId)),
      };
    })
    .post(
      "/api/v1/rag/answers",
      async ({ headers, body }) => {
        const token = requireBearerToken(headers.authorization);
        return {
          success: true,
          data: await deps.answer(token, {
            courseId: validateExternalId(body.courseId),
            question: body.question,
          }),
        };
      },
      {
        body: courseQuestionSchema,
      },
    );
}
