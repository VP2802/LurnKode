import { createLocalChatRoutes } from "./chatRoutes.ts";
import {
  askInConversation,
  type LocalChatSession,
} from "../standalone/conversations.ts";
import { Elysia, t } from "elysia";
import { toHttpFailure } from "./errors.ts";
import type { loadStandaloneRag } from "../standalone/rag.ts";

type StandaloneRag = Awaited<ReturnType<typeof loadStandaloneRag>>;
export function createStandaloneApp(
  rag: StandaloneRag,
  chatSession: LocalChatSession,
) {
  return new Elysia({ normalize: false })
    .onError(({ error, code, set }) => {
      const failure = toHttpFailure(error, code);
      set.status = failure.status;
      if (failure.retryAfterMs !== undefined)
        set.headers["retry-after"] = String(
          Math.ceil(failure.retryAfterMs / 1000),
        );
      return {
        success: false,
        error: { code: failure.code, message: failure.message },
      };
    })
    .use(createLocalChatRoutes(chatSession, rag.courses))
    .get("/collections", () => ({ success: true, data: rag.courses }))
    .get("/health", () => ({
      success: true,
      data: {
        mode: "standalone",
        documentsIndexed: true,
        chunks: rag.indexedChunks,
        collections: rag.courses,
      },
    }))
    .post(
      "/ask",
      async ({ body, request }) => {
        return {
          success: true,
          data: await askInConversation(chatSession, rag.courses, {
            ...body,
            signal: request.signal,
          }),
        };
      },
      {
        body: t.Object(
          {
            question: t.String({ minLength: 1, maxLength: 4000 }),
            collectionId: t.Optional(t.String({ format: "uuid" })),
            conversationId: t.Optional(t.String({ format: "uuid" })),
          },
          { additionalProperties: false },
        ),
      },
    );
}
