import { expect, test } from "bun:test";
import { createRagApp } from "../src/app";
import { MissingResource } from "../src/domain/errors";
import { defaultRagConfig } from "../src/config";
import type { ChatService } from "../src/services/ports/serviceContracts";

const id = "00000000-0000-4000-8000-000000000001";
const owner = "00000000-0000-4000-8000-000000000002";

function fixture() {
  const calls: unknown[][] = [];
  const chat = {
    listConversationMessages: async () => { throw new MissingResource(); },
    listConversations: async () => [],
    createConversation: async (...args: unknown[]) => { calls.push(args); },
    answerQuestion: async (...args: unknown[]) => { calls.push(args); },
    rateAnswer: async (...args: unknown[]) => { calls.push(args); },
  } as unknown as ChatService;
  const app = createRagApp({ chat, ingestion: { async ingestDocument(materialId) {
    calls.push([materialId]); return { status: "indexed", chunks: 1 };
  } } }, { verifyBearer: async token => token === "learner" ? { learnerId: owner } : null }, defaultRagConfig(), "internal");
  function request(path: string, method = "GET", body?: object, headers: Record<string,string> = {}) {
    return app.handle(new Request("http://localhost" + path, {method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body)}));
  }
  return { request, calls };
}
test("M4 health and learner chat use verified identity for each operation", async () => {
  const { request, calls } = fixture();
  const auth = { authorization: "Bearer learner" };
  expect((await request("/health")).status).toBe(200);
  expect((await request("/conversations","GET",undefined,auth)).status).toBe(200);
  expect((await request("/conversations","POST",{courseId:id},auth)).status).toBe(201);
  expect((await request(`/conversations/${id}/messages`,"POST",{question:"Why?"},auth)).status).toBe(200);
  expect((await request(`/messages/${id}/feedback`,"POST",{rating:"helpful"},auth)).status).toBe(200);
  expect(calls).toEqual([[owner,id,null],[{learnerId:owner,conversationId:id,question:"Why?"}],[owner,id,"helpful"]]);
});
test("reindex accepts only the internal credential and learner routes require a verified bearer", async () => {
  const {request,calls}=fixture();
  const internal={"x-internal-service-key":"internal"};
  expect((await request("/conversations","GET",undefined,internal)).status).toBe(401);
  expect((await request("/conversations","GET",undefined,{authorization:"Bearer internal"})).status).toBe(401);
  expect((await request("/internal/rag/reindex","POST",{materialId:id},{authorization:"Bearer learner"})).status).toBe(401);
  expect((await request("/internal/rag/reindex","POST",{materialId:id},internal)).status).toBe(200);
  expect(calls).toEqual([[id]]);
});

test("an inaccessible conversation is uniformly forbidden", async () => {
  const {request}=fixture();
  expect((await request(`/conversations/${id}/messages`,"GET",undefined,{authorization:"Bearer learner"})).status).toBe(403);
});
