import { describe, expect, it } from "bun:test";
import { createApp } from "../../src/api/app";
import type { ServiceToken } from "../../src/config";
import type { JudgeEventView, OpsSummaryView, Store } from "../../src/db/store";

const TOKENS: ServiceToken[] = [
  { id: "m3", token: "m3-secret", scopes: ["submit", "read"] },
  { id: "ops", token: "ops-secret", scopes: ["read"] },
  { id: "submit-only", token: "submit-secret", scopes: ["submit"] },
];

const SUB_ID = "11111111-1111-4111-8111-111111111111";

function makeStubStore(overrides: Partial<Store> = {}): Store {
  const base: Store = {
    createSubmission: async () => {
      throw new Error("not used");
    },
    getStatus: async () => null,
    claimSubmission: async () => null,
    completeSubmission: async () => false,
    requeueSubmission: async () => false,
    reenqueue: async () => {},
    claimDueOutbox: async () => [],
    markOutboxDelivered: async () => {},
    markOutboxRetry: async () => {},
    markOutboxDead: async () => {},
    findStuck: async () => [],
    ping: async () => true,
    getEventsBySubmission: async () => null,
    getOpsSummary: async () => ({
      submissions: { queued: 0, running: 0, completed: 0, failed: 0 },
      outbox: { enqueuePending: 0, callbackPending: 0, callbackDead: 0 },
    }),
  };
  return { ...base, ...overrides };
}

describe("GET /ready", () => {
  it("returns 200 ready when database ping succeeds", async () => {
    const app = createApp({ store: makeStubStore({ ping: async () => true }), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(new Request("http://localhost/ready"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ready" });
  });

  it("returns 503 not_ready when database ping returns false", async () => {
    const app = createApp({ store: makeStubStore({ ping: async () => false }), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(new Request("http://localhost/ready"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "not_ready" });
  });

  it("returns 503 not_ready when database ping throws", async () => {
    const app = createApp({
      store: makeStubStore({
        ping: async () => {
          throw new Error("connection refused");
        },
      }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(new Request("http://localhost/ready"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "not_ready" });
  });
});

describe("GET /internal/v1/judge-submissions/:id/events", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const app = createApp({ store: makeStubStore(), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(new Request(`http://localhost/internal/v1/judge-submissions/${SUB_ID}/events`));
    expect(res.status).toBe(401);
  });

  it("rejects tokens without read scope with 403", async () => {
    const app = createApp({ store: makeStubStore(), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(
      new Request(`http://localhost/internal/v1/judge-submissions/${SUB_ID}/events`, {
        headers: { authorization: "Bearer submit-secret" },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("rejects non-UUID submission id with 400", async () => {
    const app = createApp({ store: makeStubStore(), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(
      new Request("http://localhost/internal/v1/judge-submissions/not-a-uuid/events", {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("returns 404 when submission does not exist", async () => {
    const app = createApp({
      store: makeStubStore({ getEventsBySubmission: async () => null }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(
      new Request(`http://localhost/internal/v1/judge-submissions/${SUB_ID}/events`, {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(404);
  });

  it("returns technical integrity events for an existing submission", async () => {
    const events: JudgeEventView[] = [
      {
        id: 1,
        type: "memory_limit_exceeded",
        metadata: { testCaseId: "tc_2" },
        occurredAt: "2026-12-02T10:00:00.000Z",
      },
    ];
    const app = createApp({
      store: makeStubStore({ getEventsBySubmission: async () => events }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(
      new Request(`http://localhost/internal/v1/judge-submissions/${SUB_ID}/events`, {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-trace-id")).toBeTruthy();
    expect(await res.json()).toEqual({
      contractVersion: "1.0",
      judgeSubmissionId: SUB_ID,
      events,
    });
  });

  it("returns 503 when store throws", async () => {
    const app = createApp({
      store: makeStubStore({
        getEventsBySubmission: async () => {
          throw new Error("db down");
        },
      }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(
      new Request(`http://localhost/internal/v1/judge-submissions/${SUB_ID}/events`, {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(503);
  });
});

describe("GET /internal/v1/ops/summary", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const app = createApp({ store: makeStubStore(), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(new Request("http://localhost/internal/v1/ops/summary"));
    expect(res.status).toBe(401);
  });

  it("rejects tokens without read scope with 403", async () => {
    const app = createApp({ store: makeStubStore(), tokens: TOKENS, rateLimitPerMin: 60 });
    const res = await app.handle(
      new Request("http://localhost/internal/v1/ops/summary", {
        headers: { authorization: "Bearer submit-secret" },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns submission and outbox summary for read-scoped ops token", async () => {
    const summary: OpsSummaryView = {
      submissions: { queued: 2, running: 1, completed: 15, failed: 1 },
      outbox: { enqueuePending: 1, callbackPending: 2, callbackDead: 0 },
    };
    const app = createApp({
      store: makeStubStore({ getOpsSummary: async () => summary }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(
      new Request("http://localhost/internal/v1/ops/summary", {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-trace-id")).toBeTruthy();
    expect(await res.json()).toEqual({
      contractVersion: "1.0",
      ...summary,
    });
  });

  it("returns 503 when store throws", async () => {
    const app = createApp({
      store: makeStubStore({
        getOpsSummary: async () => {
          throw new Error("db error");
        },
      }),
      tokens: TOKENS,
      rateLimitPerMin: 60,
    });
    const res = await app.handle(
      new Request("http://localhost/internal/v1/ops/summary", {
        headers: { authorization: "Bearer ops-secret" },
      }),
    );
    expect(res.status).toBe(503);
  });
});
