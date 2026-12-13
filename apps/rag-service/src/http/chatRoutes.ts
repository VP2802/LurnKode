import { selectCollection } from "../standalone/collections.ts";
import type { LocalChatSession } from "../standalone/conversations.ts";
import { Elysia, t } from "elysia";
import { paginationSchema, questionSchema, feedbackSchema } from "./schemas.ts";
import { validateExternalId } from "../services/validation.ts";

export function createLocalChatRoutes(
  session: LocalChatSession,
  collections: readonly string[],
) {
  const { learnerId, chat } = session;
  return new Elysia({ normalize: false })
    .get(
      "/conversations",
      async ({ query }) => ({
        success: true,
        data: await chat.listConversations(learnerId, query),
      }),
      { query: paginationSchema },
    )
    .post(
      "/conversations",
      async ({ body, set }) => {
        const data = await chat.createConversation(
          learnerId,
          selectCollection(collections, body.collectionId),
          body.title ?? null,
        );
        set.status = 201;
        return { success: true, data };
      },
      {
        body: t.Object(
          {
            collectionId: t.Optional(t.String({ format: "uuid" })),
            title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
          },
          { additionalProperties: false },
        ),
      },
    )
    .get(
      "/conversations/:id/messages",
      async ({ params, query }) => ({
        success: true,
        data: await chat.listConversationMessages(
          learnerId,
          validateExternalId(params.id),
          query,
        ),
      }),
      { query: paginationSchema },
    )
    .post(
      "/conversations/:id/messages",
      async ({ params, body, request }) => ({
        success: true,
        data: await chat.answerQuestion({
          learnerId,
          conversationId: validateExternalId(params.id),
          question: body.question,
          signal: request.signal,
        }),
      }),
      { body: questionSchema },
    )
    .put(
      "/messages/:id/feedback",
      async ({ params, body }) => {
        await chat.rateAnswer(
          learnerId,
          validateExternalId(params.id),
          body.rating,
        );
        return { success: true, data: { rating: body.rating } };
      },
      { body: feedbackSchema },
    )
    .get(
      "/messages/:id/source",
      async ({ params, query }) => ({
        success: true,
        data: await chat.getCitationSource(
          learnerId,
          validateExternalId(params.id),
          query.chunkId,
        ),
      }),
      {
        query: t.Object(
          { chunkId: t.String({ minLength: 1 }) },
          { additionalProperties: false },
        ),
      },
    )
    .delete("/conversations/:id", async ({ params }) => {
      await chat.archiveConversation(learnerId, validateExternalId(params.id));
      return { success: true, data: { archived: true } };
    });
}
