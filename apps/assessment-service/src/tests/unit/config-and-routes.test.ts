/**
 * @file tests/unit/config-and-routes.test.ts
 * @description Unit tests for env parsing/production guards, DB URL normalization,
 * health probes, error formatting, mappers, Zod refinements, and HTTP edge cases.
 */

import { describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { parseEnv } from "../../config/env";
import { normalizeDatabaseUrl } from "../../db";
import { mapItemForInstructor, mapItemForLearner } from "../../mappers/assessment.mapper";
import { formatServiceError, handleRouteError, ServiceError } from "../../middlewares/error.middleware";
import { InMemoryAssessmentRepository } from "../../repositories/in-memory.assessment.repository";
import {
  judgeCallbackSchema,
  m6JudgeResultSchema,
  mcqPayloadSchema,
} from "../../schemas/assessment.zod";
import type { AssessmentItem } from "../../schemas/assessment.types";
import { AssessmentService } from "../../services/assessment.service";
import { AttemptService } from "../../services/attempt.service";
import { CallbackService } from "../../services/callback.service";
import { CourseServiceClient } from "../../clients/course.client";
import { JudgeServiceClient } from "../../clients/judge.client";
import { QueueService } from "../../services/queue.service";

describe("parseEnv configuration & production guards", () => {
  it("defaults storage to memory in test and postgres in development", () => {
    expect(parseEnv({ NODE_ENV: "test" }).ASSESSMENT_STORAGE).toBe("memory");
    expect(parseEnv({ NODE_ENV: "development" }).ASSESSMENT_STORAGE).toBe("postgres");
  });

  it("treats empty string JUDGE_API_URL as unset for fake-judge fallback", () => {
    const parsed = parseEnv({ NODE_ENV: "development", JUDGE_API_URL: "", M1_JWKS_URL: "  " });
    expect(parsed.JUDGE_API_URL).toBeUndefined();
    expect(parsed.M1_JWKS_URL).toBeUndefined();
  });

  it("rejects JUDGE_API_URL without JUDGE_API_TOKEN", () => {
    expect(() =>
      parseEnv({ NODE_ENV: "development", JUDGE_API_URL: "http://judge-api:4000" })
    ).toThrow(/JUDGE_API_TOKEN/);
  });

  it("enforces all production security guards", () => {
    const validProd = {
      NODE_ENV: "production",
      ASSESSMENT_STORAGE: "postgres",
      DATABASE_URL: "postgresql://prod:secret@db:5432/m3",
      INTERNAL_SERVICE_TOKEN: "prod-internal-secret-value",
      M1_JWKS_URL: "http://api:8000/.well-known/jwks.json",
      JUDGE_CALLBACK_TOKEN: "prod-callback-secret",
    };
    expect(parseEnv(validProd)).toMatchObject({
      NODE_ENV: "production",
      ASSESSMENT_STORAGE: "postgres",
      TRUST_GATEWAY_HEADERS: false,
    });

    expect(() => parseEnv({ ...validProd, ASSESSMENT_STORAGE: "memory" })).toThrow(/postgres/);
    expect(() =>
      parseEnv({ ...validProd, INTERNAL_SERVICE_TOKEN: "m3-internal-secret-token" })
    ).toThrow(/INTERNAL_SERVICE_TOKEN/);
    expect(() =>
      parseEnv({ ...validProd, DATABASE_URL: "postgresql://postgres:postgres@localhost:5433/lurnkode_assessment" })
    ).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...validProd, M1_JWKS_URL: undefined })).toThrow(/M1_JWKS_URL/);
    expect(() => parseEnv({ ...validProd, JUDGE_CALLBACK_TOKEN: "dev-callback-token" })).toThrow(
      /JUDGE_CALLBACK_TOKEN/
    );
    expect(() => parseEnv({ NODE_ENV: "invalid" })).toThrow(/Invalid service environment/);
  });
});

describe("normalizeDatabaseUrl", () => {
  it("strips Prisma-only ?schema= parameter while keeping other query params", () => {
    expect(
      normalizeDatabaseUrl("postgresql://postgres:postgres@localhost:5433/lurnkode_assessment?schema=public")
    ).toBe("postgresql://postgres:postgres@localhost:5433/lurnkode_assessment");

    expect(
      normalizeDatabaseUrl("postgresql://u:p@host:5432/db?schema=public&sslmode=require")
    ).toBe("postgresql://u:p@host:5432/db?sslmode=require");

    expect(normalizeDatabaseUrl("not a url")).toBe("not a url");
  });
});

describe("error middleware & mappers", () => {
  it("formats structured service errors and handles unknown errors as 500", () => {
    const formatted = formatServiceError(400, "BAD_REQUEST", "Bad input", { field: "title" });
    expect(formatted).toMatchObject({
      statusCode: 400,
      error: "BAD_REQUEST",
      message: "Bad input",
      details: { field: "title" },
    });

    const set1: { status?: number | string } = {};
    expect(handleRouteError(new ServiceError(403, "FORBIDDEN", "Nope", { why: "role" }), set1)).toEqual({
      error: "Nope",
      details: { why: "role" },
    });
    expect(set1.status).toBe(403);

    const set2: { status?: number | string } = {};
    expect(handleRouteError(new Error("boom"), set2)).toEqual({ error: "Internal server error" });
    expect(set2.status).toBe(500);
  });

  it("preserves full answer keys for instructors and strips them for learners", () => {
    const progItem: AssessmentItem = {
      id: "item-1",
      assessmentId: "asm-1",
      type: "programming",
      title: "Add",
      prompt: "Add two numbers",
      points: 10,
      sortOrder: 1,
      programmingPayload: {
        language: "python",
        starterCode: "# start",
        solution: "print(sum(map(int, input().split())))",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
        hiddenTestCases: [
          { id: "pub", input: "1 2", expectedOutput: "3", hidden: false, weight: 1 },
          { id: "hid", input: "9 9", expectedOutput: "18", hidden: true, weight: 2 },
        ],
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    expect(mapItemForInstructor(progItem)).toBe(progItem);
    const learnerView = mapItemForLearner(progItem);
    expect(learnerView.programmingPayload?.sampleTestCases).toEqual([
      { id: "pub", input: "1 2", expectedOutput: "3" },
    ]);
    expect((learnerView.programmingPayload as unknown as Record<string, unknown>)?.solution).toBeUndefined();
    expect((learnerView.programmingPayload as unknown as Record<string, unknown>)?.hiddenTestCases).toBeUndefined();
  });
});

describe("Zod validation refinements", () => {
  it("rejects invalid MCQ payloads (duplicate options, unknown/duplicate/multiple correct IDs)", () => {
    expect(
      mcqPayloadSchema.safeParse({
        mcqType: "single",
        options: [
          { id: "o1", text: "A" },
          { id: "o1", text: "B" },
        ],
        correctOptionIds: ["o1"],
      }).success
    ).toBe(false);

    expect(
      mcqPayloadSchema.safeParse({
        mcqType: "single",
        options: [
          { id: "o1", text: "A" },
          { id: "o2", text: "B" },
        ],
        correctOptionIds: ["o999"],
      }).success
    ).toBe(false);

    expect(
      mcqPayloadSchema.safeParse({
        mcqType: "single",
        options: [
          { id: "o1", text: "A" },
          { id: "o2", text: "B" },
        ],
        correctOptionIds: ["o1", "o2"],
      }).success
    ).toBe(false);

    expect(
      mcqPayloadSchema.safeParse({
        mcqType: "multiple",
        options: [
          { id: "o1", text: "A" },
          { id: "o2", text: "B" },
        ],
        correctOptionIds: ["o1", "o1"],
      }).success
    ).toBe(false);
  });

  it("rejects invalid judgeCallbackSchema and m6JudgeResultSchema payloads", () => {
    expect(
      judgeCallbackSchema.safeParse({ submissionId: "s1", status: "completed", testResults: [] }).success
    ).toBe(false);
    expect(
      judgeCallbackSchema.safeParse({ submissionId: "s1", status: "failed" }).success
    ).toBe(false);
    expect(
      judgeCallbackSchema.safeParse({
        submissionId: "s1",
        status: "completed",
        finalStatus: "AC",
        testResults: [
          { testCaseId: "tc_1", status: "AC" },
          { testCaseId: "tc_1", status: "AC" },
        ],
      }).success
    ).toBe(false);

    expect(
      m6JudgeResultSchema.safeParse({
        contractVersion: "1.0",
        eventId: "e1",
        judgeSubmissionId: "j1",
        clientSubmissionId: "c1",
        executionStatus: "failed",
      }).success
    ).toBe(false);
  });
});

describe("HTTP health, inspection, and error routes", () => {
  function buildTestApp(healthCheck = async () => true, storage: "memory" | "postgres" = "memory") {
    const repo = new InMemoryAssessmentRepository();
    const course = new (class extends CourseServiceClient {
      override async checkEnrollment() {
        return { enrolled: true, role: "learner", status: "active" };
      }
    })();
    const assessments = new AssessmentService(repo, course);
    const attempts = new AttemptService(
      repo,
      course,
      new QueueService(new JudgeServiceClient(undefined, undefined))
    );
    const callbacks = new CallbackService(repo, attempts);
    return createApp({
      assessmentService: assessments,
      attemptService: attempts,
      callbackService: callbacks,
      health: { storage, checkDb: healthCheck },
    });
  }

  it("serves root, /health/live, /health/ready (healthy & unhealthy), and 404/400 errors", async () => {
    const memApp = buildTestApp(async () => true, "memory");

    const root = await memApp.handle(new Request("http://localhost/"));
    expect(root.status).toBe(200);
    expect(await root.json()).toMatchObject({ name: "LurnKode Assessment Microservice (M3)" });

    const live = await memApp.handle(new Request("http://localhost/health/live"));
    expect(live.status).toBe(200);
    expect(await live.json()).toMatchObject({ status: "ok", storage: "memory" });

    const readyMem = await memApp.handle(new Request("http://localhost/health/ready"));
    expect(readyMem.status).toBe(200);
    expect(await readyMem.json()).toMatchObject({ status: "ready", database: "in_memory" });

    const pgOkApp = buildTestApp(async () => true, "postgres");
    const readyOk = await pgOkApp.handle(new Request("http://localhost/health/ready"));
    expect(readyOk.status).toBe(200);
    expect(await readyOk.json()).toMatchObject({ status: "ready", database: "connected" });

    const pgDownApp = buildTestApp(async () => false, "postgres");
    const readyDown = await pgDownApp.handle(new Request("http://localhost/health/ready"));
    expect(readyDown.status).toBe(503);
    expect(await readyDown.json()).toMatchObject({ status: "not_ready", database: "disconnected" });

    const notFound = await memApp.handle(new Request("http://localhost/does-not-exist"));
    expect(notFound.status).toBe(404);

    const badJson = await memApp.handle(
      new Request("http://localhost/instructor/assessments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-id": "inst-1",
          "x-user-role": "instructor",
        },
        body: "{bad json",
      })
    );
    expect(badJson.status).toBe(400);
  });

  it("covers instructor validation errors, learner inspection endpoints, and attempt retrieval", async () => {
    const testApp = buildTestApp();
    const inst = { "content-type": "application/json", "x-user-id": "inst-1", "x-user-role": "instructor" };
    const learner = { "content-type": "application/json", "x-user-id": "u-1", "x-user-role": "learner" };

    // Validation error on create assessment
    const badCreate = await testApp.handle(
      new Request("http://localhost/instructor/assessments", {
        method: "POST",
        headers: inst,
        body: JSON.stringify({ courseId: "", title: "x" }),
      })
    );
    expect(badCreate.status).toBe(400);

    // Create valid assessment
    const created = (await (
      await testApp.handle(
        new Request("http://localhost/instructor/assessments", {
          method: "POST",
          headers: inst,
          body: JSON.stringify({ courseId: "c-algo", title: "Algo Quiz" }),
        })
      )
    ).json()) as { id: string };

    // Cannot publish with 0 items -> 409
    const emptyPublish = await testApp.handle(
      new Request(`http://localhost/instructor/assessments/${created.id}/publish`, {
        method: "POST",
        headers: inst,
      })
    );
    expect(emptyPublish.status).toBe(409);

    // Invalid item -> 400
    const badItem = await testApp.handle(
      new Request(`http://localhost/instructor/assessments/${created.id}/items`, {
        method: "POST",
        headers: inst,
        body: JSON.stringify({ type: "mcq", title: "Bad", prompt: "p", points: -1 }),
      })
    );
    expect(badItem.status).toBe(400);

    // Add valid item & publish
    const item = (await (
      await testApp.handle(
        new Request(`http://localhost/instructor/assessments/${created.id}/items`, {
          method: "POST",
          headers: inst,
          body: JSON.stringify({
            type: "mcq",
            title: "Question 1",
            prompt: "Pick o1",
            points: 10,
            mcqPayload: {
              mcqType: "single",
              options: [
                { id: "o1", text: "Yes" },
                { id: "o2", text: "No" },
              ],
              correctOptionIds: ["o1"],
            },
          }),
        })
      )
    ).json()) as { id: string };

    expect(
      (
        await testApp.handle(
          new Request(`http://localhost/instructor/assessments/${created.id}/publish`, {
            method: "POST",
            headers: inst,
          })
        )
      ).status
    ).toBe(200);

    // Adding item after publish -> 409
    expect(
      (
        await testApp.handle(
          new Request(`http://localhost/instructor/assessments/${created.id}/items`, {
            method: "POST",
            headers: inst,
            body: JSON.stringify({
              type: "mcq",
              title: "Late",
              prompt: "Too late",
              points: 5,
              mcqPayload: {
                mcqType: "single",
                options: [
                  { id: "a", text: "A" },
                  { id: "b", text: "B" },
                ],
                correctOptionIds: ["a"],
              },
            }),
          })
        )
      ).status
    ).toBe(409);

    // Learner list by course & inspect single assessment (sanitized) + 404 unknown
    const byCourse = (await (
      await testApp.handle(new Request("http://localhost/learner/assessments/course/algo"))
    ).json()) as Array<{ id: string }>;
    expect(byCourse.some((a) => a.id === created.id)).toBe(true);

    const inspectOk = await testApp.handle(
      new Request(`http://localhost/learner/assessments/${created.id}`)
    );
    expect(inspectOk.status).toBe(200);
    const inspected = (await inspectOk.json()) as { items: Array<{ mcqPayload?: Record<string, unknown> }> };
    expect(inspected.items[0]?.mcqPayload?.correctOptionIds).toBeUndefined();

    expect(
      (await testApp.handle(new Request("http://localhost/learner/assessments/missing"))).status
    ).toBe(404);

    // Active attempt is null before starting
    const noActive = await testApp.handle(
      new Request(`http://localhost/learner/assessments/${created.id}/active-attempt`, { headers: learner })
    );
    expect(noActive.status).toBe(200);
    expect(await noActive.text()).toBe("");

    // Start attempt, test bad answer/code validation (400), active-attempt resume, history, and getAttempt
    const started = (await (
      await testApp.handle(
        new Request(`http://localhost/learner/assessments/${created.id}/attempts`, {
          method: "POST",
          headers: learner,
        })
      )
    ).json()) as { attempt: { id: string } };

    const active = await testApp.handle(
      new Request(`http://localhost/learner/assessments/${created.id}/active-attempt`, { headers: learner })
    );
    expect(active.status).toBe(200);
    const activeBody = (await active.json()) as {
      attempt: { id: string };
      items: Array<{ mcqPayload?: Record<string, unknown> }>;
    };
    expect(activeBody.attempt.id).toBe(started.attempt.id);
    expect(activeBody.items[0]?.mcqPayload?.correctOptionIds).toBeUndefined();

    // Learner attempt history & Instructor learner-results review
    const learnerHistory = (await (
      await testApp.handle(
        new Request(`http://localhost/learner/assessments/${created.id}/attempts`, { headers: learner })
      )
    ).json()) as Array<{ id: string }>;
    expect(learnerHistory.map((a) => a.id)).toEqual([started.attempt.id]);

    const instructorResults = (await (
      await testApp.handle(
        new Request(`http://localhost/instructor/assessments/${created.id}/attempts`, { headers: inst })
      )
    ).json()) as Array<{ id: string }>;
    expect(instructorResults.map((a) => a.id)).toEqual([started.attempt.id]);

    expect(
      (
        await testApp.handle(
          new Request(`http://localhost/instructor/assessments/${created.id}/attempts`, { headers: learner })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await testApp.handle(
          new Request(`http://localhost/learner/attempts/${started.attempt.id}/answers`, {
            method: "POST",
            headers: learner,
            body: JSON.stringify({ itemId: "" }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await testApp.handle(
          new Request(`http://localhost/learner/attempts/${started.attempt.id}/code-submissions`, {
            method: "POST",
            headers: learner,
            body: JSON.stringify({ itemId: item.id, language: "ruby", sourceCode: "" }),
          })
        )
      ).status
    ).toBe(400);

    const getOwn = await testApp.handle(
      new Request(`http://localhost/learner/attempts/${started.attempt.id}`, { headers: learner })
    );
    expect(getOwn.status).toBe(200);
    expect(await getOwn.json()).toMatchObject({ id: started.attempt.id, answers: [], codeSubmissions: [] });

    const getOther = await testApp.handle(
      new Request(`http://localhost/learner/attempts/${started.attempt.id}`, {
        headers: { "x-user-id": "stranger", "x-user-role": "learner" },
      })
    );
    expect(getOther.status).toBe(403);

    const getMissing = await testApp.handle(
      new Request("http://localhost/learner/attempts/missing", { headers: learner })
    );
    expect(getMissing.status).toBe(404);

    // Legacy judge callback validation error -> 400
    const badCb = await testApp.handle(
      new Request("http://localhost/internal/judge/callback", {
        method: "POST",
        headers: { "content-type": "application/json", "x-internal-token": "m3-internal-secret-token" },
        body: JSON.stringify({ submissionId: "", status: "completed" }),
      })
    );
    expect(badCb.status).toBe(400);
  });
});
