import { beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { createApp } from "@/app";
import { createInMemoryIntegrityEventStore, type IntegrityEventStore } from "@/services/integrity-event.service";
import { createTokenServiceFromEnvironment, type TokenService } from "@/services/token.service";
import { UserRole } from "@/types";

describe("M1-06 Integrity Events Endpoints", () => {
  let tokenService: TokenService;
  let store: IntegrityEventStore;
  let app: Awaited<ReturnType<typeof createApp>>;
  const internalKey = process.env.INTERNAL_SERVICE_KEY!;

  const sampleEvent = () => ({
    schemaVersion: "1.0" as const,
    eventId: crypto.randomUUID(),
    sourceService: "m6-judge" as const,
    eventType: "judge.execution.timeout" as const,
    occurredAt: "2026-12-03T10:00:03Z",
    severity: "warning" as const,
    judgeSubmissionId: "6aefc7e9-f260-4402-bfc8-c4dc6ed4e7bd",
    clientSubmissionId: "f8a7e9fd-92f0-4c01-9f95-0a8d2c67f7d4",
    attemptId: "9d5c6a3e-20a5-47e2-b8a0-6c80e5adf5af",
    traceId: "a1c1f1a4-54a2-4b7a-a71f-2df888d0b657",
    metadata: { language: "cpp", timeLimitMs: 3000 },
  });

  beforeAll(async () => {
    tokenService = await createTokenServiceFromEnvironment();
    store = createInMemoryIntegrityEventStore();
    app = await createApp({
      allowedOrigins: ["http://localhost:3000"],
      environment: "test",
      tokenService,
      integrityEventStore: store,
    });
  });

  beforeEach(() => {
    store.clear();
  });

  it("rejects POST /internal/v1/integrity-events without X-Internal-Service-Key", async () => {
    const res = await app.handle(
      new Request("http://localhost/internal/v1/integrity-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sampleEvent()),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("accepts valid integrity event with 202 and de-duplicates retries with 200", async () => {
    const payload = sampleEvent();

    const first = await app.handle(
      new Request("http://localhost/internal/v1/integrity-events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": internalKey,
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(first.status).toBe(202);
    const firstBody = await first.json() as { success: boolean; data: { accepted: boolean; duplicate: boolean; eventId: string } };
    expect(firstBody.success).toBe(true);
    expect(firstBody.data.accepted).toBe(true);
    expect(firstBody.data.duplicate).toBe(false);
    expect(firstBody.data.eventId).toBe(payload.eventId);

    // Retry with identical eventId -> idempotent 200 duplicate: true
    const second = await app.handle(
      new Request("http://localhost/internal/v1/integrity-events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": internalKey,
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json() as { data: { duplicate: boolean } };
    expect(secondBody.data.duplicate).toBe(true);
  });

  it("rejects forbidden sensitive metadata keys (e.g. sourceCode, token)", async () => {
    const payload = {
      ...sampleEvent(),
      metadata: { sourceCode: "print('secret')" },
    };

    const res = await app.handle(
      new Request("http://localhost/internal/v1/integrity-events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": internalKey,
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(res.status).toBe(422);
  });

  it("allows Admin to query ingested events via GET /api/v1/admin/integrity-events and blocks non-Admin", async () => {
    const payload = sampleEvent();
    await app.handle(
      new Request("http://localhost/internal/v1/integrity-events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Service-Key": internalKey,
        },
        body: JSON.stringify(payload),
      }),
    );

    const learnerToken = await tokenService.issueAccessToken({
      id: "550e8400-e29b-41d4-a716-446655440010",
      role: UserRole.Learner,
    });
    const forbiddenRes = await app.handle(
      new Request("http://localhost/api/v1/admin/integrity-events", {
        headers: { Authorization: `Bearer ${learnerToken}` },
      }),
    );
    expect(forbiddenRes.status).toBe(403);

    const adminToken = await tokenService.issueAccessToken({
      id: "550e8400-e29b-41d4-a716-446655440011",
      role: UserRole.Admin,
    });
    const okRes = await app.handle(
      new Request("http://localhost/api/v1/admin/integrity-events?severity=warning", {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json() as { success: boolean; data: Array<{ eventId: string }>; meta: { totalItems: number } };
    expect(body.success).toBe(true);
    expect(body.meta.totalItems).toBe(1);
    expect(body.data[0]!.eventId).toBe(payload.eventId);
  });
});
