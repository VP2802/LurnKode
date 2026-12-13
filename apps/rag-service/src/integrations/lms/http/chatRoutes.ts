import { createConversationSchema } from "./schemas.ts";
import { requireBearerToken } from "./authentication.ts";
import {
  paginationSchema,
  questionSchema,
  feedbackSchema,
} from "../../../http/schemas.ts";
import { Elysia } from "elysia";
import { MissingResource } from "../../../domain/errors.ts";
import type { ChatService } from "../../../services/ports/serviceContracts.ts";
import { validateExternalId } from "../../../services/validation.ts";

export interface ChatSession {
  learnerId: string;
  chat: ChatService;
}

export type ChatSessionFactory = (token: string) => Promise<ChatSession>;
export function createChatRoutes(factory?: ChatSessionFactory, prefix = "/api/v1/rag") {
  async function authenticate(authorization?: string) {
    const token = requireBearerToken(authorization);
    if (!factory) throw new MissingResource();
    return factory(token);
  }
  return new Elysia({ normalize: false, prefix })
    .get(
      "/conversations",
      async ({ headers, query }) => {
        const { learnerId, chat } = await authenticate(headers.authorization);
        return {
          success: true,
          data: await chat.listConversations(learnerId, query),
        };
      },
      { query: paginationSchema },
    )
    .post(
      "/conversations",
      async ({ headers, body, set }) => {
        const { learnerId, chat } = await authenticate(headers.authorization);
        const data = await chat.createConversation(
          learnerId,
          body.courseId,
          body.title ?? null,
        );
        set.status = 201;
        return { success: true, data };
      },
      { body: createConversationSchema },
    )
    .get(
      "/conversations/:id/messages",
      async ({ headers, params, query }) => {
        const { learnerId, chat } = await authenticate(headers.authorization);
        return {
          success: true,
          data: await chat.listConversationMessages(
            learnerId,
            validateExternalId(params.id),
            query,
          ),
        };
      },
      { query: paginationSchema },
    )
    .post(
      "/conversations/:id/messages",
      async ({ headers, params, body }) => {
        const { learnerId, chat } = await authenticate(headers.authorization);
        return {
          success: true,
          data: await chat.answerQuestion({
            learnerId,
            conversationId: validateExternalId(params.id),
            question: body.question,
          }),
        };
      },
      { body: questionSchema },
    )
    .route(
      prefix ? "PUT" : "POST",
      "/messages/:id/feedback",
      async ({ headers, params, body }) => {
        const { learnerId, chat } = await authenticate(headers.authorization);
        await chat.rateAnswer(
          learnerId,
          validateExternalId(params.id),
          body.rating,
        );
        return { success: true, data: { rating: body.rating } };
      },
      { body: feedbackSchema },
    )
    .delete("/conversations/:id", async ({ headers, params }) => {
      const { learnerId, chat } = await authenticate(headers.authorization);
      await chat.archiveConversation(learnerId, validateExternalId(params.id));
      return { success: true, data: { archived: true } };
    });
}
