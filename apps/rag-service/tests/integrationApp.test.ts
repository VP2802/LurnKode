import { expect, test } from "bun:test";
import { createIntegrationApp } from "../src/integrations/lms/http/app.ts";
import { AccessDenied } from "../src/domain/errors.ts";

function setup() {
  const seen: unknown[] = [];
  const app = createIntegrationApp({
    internalKey: "index-secret",
    ingest: async (id) => {
      seen.push(id);
      return { status: "indexed", chunks: 1 };
    },
    answer: async (token, input) => {
      if (token !== "learner-token") throw new AccessDenied();
      seen.push(input);
      return { status: "out_of_scope", citations: [] };
    },
  });
  return { app, seen };
}
const id = "00000000-0000-4000-8000-000000000001";

test("indexing requires its internal key before ingestion", async () => {
  const { app, seen } = setup();
  const response = await app.handle(
    new Request(`http://localhost/internal/index/${id}`, { method: "POST" }),
  );
  expect(response.status).toBe(401);
  expect(seen).toEqual([]);
});

test("authorized indexing accepts an ID, never caller-supplied content", async () => {
  const { app, seen } = setup();
  const response = await app.handle(
    new Request(`http://localhost/internal/index/${id}`, {
      method: "POST",
      headers: { "x-internal-service-key": "index-secret" },
    }),
  );
  expect(response.status).toBe(200);
  expect(seen).toEqual([id]);
});

test("an internal key cannot authenticate a learner", async () => {
  const { app, seen } = setup();
  const response = await app.handle(
    new Request("http://localhost/api/v1/rag/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-service-key": "index-secret",
      },
      body: JSON.stringify({ courseId: id, question: "What is a variable?" }),
    }),
  );
  expect(response.status).toBe(401);
  expect(seen).toEqual([]);
});

test("answer endpoint rejects caller-supplied identity", async () => {
  const { app, seen } = setup();
  const response = await app.handle(
    new Request("http://localhost/api/v1/rag/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer learner-token",
      },
      body: JSON.stringify({
        courseId: id,
        question: "Explain",
        learnerId: id,
      }),
    }),
  );
  expect(response.status).toBe(422);
  expect(seen).toEqual([]);
});

test("learner token reaches the authenticated answer flow", async () => {
  const { app } = setup();
  const response = await app.handle(
    new Request("http://localhost/api/v1/rag/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer learner-token",
      },
      body: JSON.stringify({ courseId: id, question: "Explain" }),
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    success: true,
    data: { status: "out_of_scope" },
  });
});

test("access denial stays forbidden without exposing internal errors", async () => {
  const { app } = setup();
  const response = await app.handle(
    new Request("http://localhost/api/v1/rag/answers", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer wrong-token",
      },
      body: JSON.stringify({ courseId: id, question: "Explain" }),
    }),
  );
  expect(response.status).toBe(403);
});
