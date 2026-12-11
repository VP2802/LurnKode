import { expect, test } from "bun:test";
import { createIntegrationApp } from "../src/integrations/lms/http/app.ts";
import type { ChatService } from "../src/services/ports/serviceContracts.ts";
import { Unauthenticated } from "../src/domain/errors.ts";
const id = "00000000-0000-4000-8000-000000000001";
const seen: unknown[] = [];
const unexpected = async (): Promise<never> => {
  throw new Error("Unexpected service call");
};
const chat: ChatService = {
  createConversation: unexpected,
  ownedConversation: unexpected,
  archiveConversation: unexpected,
  listConversationMessages: unexpected,
  answerQuestion: unexpected,
  getCitationSource: unexpected,
  listConversations: async (learner, page) => {
    seen.push({ learner, page });
    return [];
  },
  rateAnswer: async (...args) => {
    seen.push(args);
  },
};
const app = createIntegrationApp({
  internalKey: "index-key",
  ingest: async () => null,
  answer: async () => null,
  chatSession: async (token) => {
    if (token !== "learner-token") throw new Unauthenticated();
    return { learnerId: id, chat };
  },
});
function request(
  path: string,
  method = "GET",
  body?: unknown,
  token = "learner-token",
) {
  return app.handle(
    new Request("http://localhost/api/v1/rag/" + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}
test("conversation HTTP routes authenticate learners and pass bounded pagination", async () => {
  seen.length = 0;
  expect((await request("conversations?limit=10&offset=20")).status).toBe(200);
  expect(seen).toEqual([{ learner: id, page: { limit: 10, offset: 20 } }]);
  expect(
    (await request("conversations", "GET", undefined, "index-key")).status,
  ).toBe(401);
  expect((await request("conversations?limit=101")).status).toBe(422);
});
test("feedback HTTP route accepts only helpful/unhelpful and rejects forged ownership", async () => {
  seen.length = 0;
  expect(
    (await request(`messages/${id}/feedback`, "PUT", { rating: "helpful" }))
      .status,
  ).toBe(200);
  expect(seen).toEqual([[id, id, "helpful"]]);
  expect(
    (await request(`messages/${id}/feedback`, "PUT", { rating: "bad" })).status,
  ).toBe(422);
  expect(
    (
      await request(`messages/${id}/feedback`, "PUT", {
        rating: "helpful",
        learnerId: id,
      })
    ).status,
  ).toBe(422);
});
