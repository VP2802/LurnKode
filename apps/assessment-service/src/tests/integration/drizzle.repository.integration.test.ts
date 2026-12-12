/**
 * @file tests/integration/drizzle.repository.integration.test.ts
 * @description Real PostgreSQL + Drizzle ORM integration tests for M3.
 *
 * Verifies:
 * - Idempotent Drizzle SQL migrations
 * - Full data persistence across fresh database connections (simulated container restart)
 * - Concurrent idempotent M6 judge callbacks serialized via PostgreSQL row locking (FOR UPDATE)
 * - Single-emission `assessment.attempt.completed` guarantee under concurrent multi-item completion
 * - Safe UUID handling, upsert conflict resolution, and HTTP-to-Postgres readiness/routes
 *
 * Run with:
 *   TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/lurnkode_assessment bun run test:db
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { CourseServiceClient } from "../../clients/course.client";
import { JudgeServiceClient } from "../../clients/judge.client";
import {
  checkDatabaseHealth,
  createDatabaseConnection,
  type DatabaseConnection,
} from "../../db";
import { runMigrations } from "../../db/migrate";
import { EventPublisher } from "../../events/event.publisher";
import type { AssessmentAttemptCompletedPayload } from "../../events/event.types";
import { DrizzleAssessmentRepository } from "../../repositories/drizzle.assessment.repository";
import { AssessmentService } from "../../services/assessment.service";
import { AttemptService } from "../../services/attempt.service";
import { CallbackService } from "../../services/callback.service";
import { QueueService } from "../../services/queue.service";

const DB_URL =
  process.env.TEST_DATABASE_URL ??
  (process.env.ASSESSMENT_DB_TESTS === "1"
    ? process.env.DATABASE_URL ??
      "postgresql://postgres:postgres@localhost:5433/lurnkode_assessment"
    : undefined);

const describeDb = DB_URL ? describe : describe.skip;

class RecordingEventPublisher extends EventPublisher {
  public readonly events: AssessmentAttemptCompletedPayload[] = [];

  override async publishAttemptCompleted(
    payload: AssessmentAttemptCompletedPayload
  ): Promise<void> {
    this.events.push(payload);
  }
}

class AlwaysEnrolledCourseClient extends CourseServiceClient {
  override async checkEnrollment() {
    return { enrolled: true, role: "learner", status: "active" };
  }
}

describeDb("DrizzleAssessmentRepository (PostgreSQL integration)", () => {
  let conn: DatabaseConnection;

  beforeAll(async () => {
    await runMigrations(DB_URL!, { retries: 10, retryDelayMs: 500 });
    // Second run proves migrations + advisory lock are idempotent.
    await runMigrations(DB_URL!, { retries: 2, retryDelayMs: 200 });
    conn = createDatabaseConnection(DB_URL!);
    expect(await checkDatabaseHealth(conn.client)).toBe(true);
  });

  afterAll(async () => {
    await conn?.close();
  });

  it("persists assessments, items, attempts, answers, submissions, and test results across restarts", async () => {
    const courseId = `course-pg-restart-${crypto.randomUUID()}`;
    const userId = `learner-pg-restart-${crypto.randomUUID()}`;

    // --- Boot #1: author assessment, start attempt, answer MCQ, submit code, finish into grading ---
    const boot1 = createDatabaseConnection(DB_URL!);
    const repo1 = new DrizzleAssessmentRepository(() => boot1.db);
    const assessments1 = new AssessmentService(repo1, new AlwaysEnrolledCourseClient());
    const publisher1 = new RecordingEventPublisher();
    const queue1 = new QueueService(new JudgeServiceClient(undefined, undefined));
    const attempts1 = new AttemptService(repo1, new AlwaysEnrolledCourseClient(), queue1, publisher1);

    const created = await assessments1.createAssessment({
      courseId,
      title: "PG Restart Persistence Exam",
      description: "Verifies zero data loss across container restarts",
      maxAttempts: 2,
      timeLimitSec: 1800,
    });

    const mcq = await assessments1.addItem(created.id, {
      type: "mcq",
      title: "Hash Table Lookup",
      prompt: "Average lookup complexity of a hash table?",
      points: 10,
      sortOrder: 1,
      difficulty: "easy",
      tags: ["dsa", "hashing"],
      mcqPayload: {
        mcqType: "single",
        options: [
          { id: "o1", text: "O(1)" },
          { id: "o2", text: "O(n)" },
        ],
        correctOptionIds: ["o1"],
      },
    });

    const prog = await assessments1.addItem(created.id, {
      type: "programming",
      title: "Sum Two Integers",
      prompt: "Read a and b, print a + b",
      points: 20,
      sortOrder: 2,
      difficulty: "medium",
      tags: ["python"],
      programmingPayload: {
        language: "python",
        starterCode: "a, b = map(int, input().split())\nprint(a + b)\n",
        solution: "a, b = map(int, input().split())\nprint(a + b)\n",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
        hiddenTestCases: [
          { id: "tc_pub", input: "1 2\n", expectedOutput: "3\n", hidden: false, weight: 1 },
          { id: "tc_hid", input: "10 20\n", expectedOutput: "30\n", hidden: true, weight: 3 },
        ],
      },
    });

    await assessments1.publishAssessment(created.id);

    const { attempt, items } = await attempts1.startAttempt(created.id, userId);
    expect(attempt.maxScore).toBe(30);
    expect(items).toHaveLength(2);
    expect((items[0]?.mcqPayload as Record<string, unknown> | undefined)?.correctOptionIds).toBeUndefined();

    // First wrong answer, then updated to correct answer (tests ON CONFLICT DO UPDATE upsert)
    const wrongAns = await attempts1.submitMcqAnswer(attempt.id, userId, mcq.id, ["o2"]);
    expect(wrongAns.score).toBe(0);
    const updatedAns = await attempts1.submitMcqAnswer(attempt.id, userId, mcq.id, ["o1"]);
    expect(updatedAns.score).toBe(10);
    expect(updatedAns.id).toBe(wrongAns.id);

    const submission = await attempts1.submitCode(
      attempt.id,
      userId,
      prog.id,
      "python",
      "a, b = map(int, input().split())\nprint(a + b)\n"
    );
    expect(submission.status).toBe("queued");

    const gradingAttempt = await attempts1.finishAttempt(attempt.id, userId);
    expect(gradingAttempt.status).toBe("grading");
    expect(gradingAttempt.score).toBe(10);
    expect(publisher1.events).toHaveLength(0);

    // Simulate full container restart by closing connection pool #1 completely
    await boot1.close();

    // --- Boot #2: fresh connection & repository reads everything from PostgreSQL and processes callback ---
    const boot2 = createDatabaseConnection(DB_URL!);
    const repo2 = new DrizzleAssessmentRepository(() => boot2.db);
    const publisher2 = new RecordingEventPublisher();
    const attempts2 = new AttemptService(
      repo2,
      new AlwaysEnrolledCourseClient(),
      new QueueService(new JudgeServiceClient(undefined, undefined)),
      publisher2
    );
    const callbacks2 = new CallbackService(repo2, attempts2);

    const persistedAssessment = await repo2.findAssessmentById(created.id);
    expect(persistedAssessment).toMatchObject({
      id: created.id,
      courseId,
      status: "published",
      maxAttempts: 2,
      timeLimitSec: 1800,
    });

    const persistedItems = await repo2.listItemsByAssessmentId(created.id);
    expect(persistedItems.map((i) => i.id)).toEqual([mcq.id, prog.id]);
    expect(persistedItems[1]?.programmingPayload?.hiddenTestCases).toHaveLength(2);

    const persistedAnswers = await repo2.listAnswersByAttemptId(attempt.id);
    expect(persistedAnswers).toHaveLength(1);
    expect(persistedAnswers[0]?.score).toBe(10);

    // Judge callback arrives AFTER restart (partial credit: tc_pub AC weight 1, tc_hid WA weight 3 -> 5/20)
    const cbResult = await callbacks2.processJudgeCallback({
      submissionId: submission.id,
      judgeJobId: submission.judgeJobId,
      status: "completed",
      finalStatus: "WA",
      executionMs: 42,
      memoryKb: 2048,
      testResults: [
        { testCaseId: "tc_pub", status: "AC", executionMs: 12, message: null, hidden: false },
        { testCaseId: "tc_hid", status: "WA", executionMs: 30, message: "mismatch", hidden: true },
      ],
    });
    expect(cbResult.idempotent).toBe(false);
    expect(cbResult.submission.status).toBe("judged");
    expect(cbResult.submission.score).toBe(5);
    expect(publisher2.events).toHaveLength(1);
    expect(publisher2.events[0]).toMatchObject({
      attemptId: attempt.id,
      score: 15,
      maxScore: 30,
      passed: true,
    });

    await boot2.close();

    // --- Boot #3: verify final completed state and test_results survived another restart ---
    const boot3 = createDatabaseConnection(DB_URL!);
    const repo3 = new DrizzleAssessmentRepository(() => boot3.db);
    const finalAttempt = await repo3.findAttemptById(attempt.id);
    const finalSub = await repo3.findCodeSubmissionById(submission.id);
    const finalTests = await repo3.findTestResultsBySubmissionId(submission.id);
    const attemptHistory = await repo3.listAttemptsByAssessment(created.id, userId);
    const allAssessmentAttempts = await repo3.listAttemptsByAssessment(created.id);

    expect(attemptHistory.map((a) => a.id)).toEqual([attempt.id]);
    expect(allAssessmentAttempts.map((a) => a.id)).toEqual([attempt.id]);

    expect(finalAttempt).toMatchObject({
      id: attempt.id,
      status: "completed",
      score: 15,
      maxScore: 30,
    });
    expect(finalAttempt?.completedAt).toBeInstanceOf(Date);
    expect(finalSub).toMatchObject({
      id: submission.id,
      status: "judged",
      finalStatus: "WA",
      score: 5,
      executionMs: 42,
    });
    expect(finalTests).toHaveLength(2);

    await boot3.close();
  });

  it("serializes concurrent judge callbacks idempotently via row locking without duplicate test results or events", async () => {
    const repo = new DrizzleAssessmentRepository(() => conn.db);
    const assessments = new AssessmentService(repo, new AlwaysEnrolledCourseClient());
    const publisher = new RecordingEventPublisher();
    const attempts = new AttemptService(
      repo,
      new AlwaysEnrolledCourseClient(),
      new QueueService(new JudgeServiceClient(undefined, undefined)),
      publisher
    );
    const callbacks = new CallbackService(repo, attempts);

    const assessment = await assessments.createAssessment({
      courseId: `course-concurrent-${crypto.randomUUID()}`,
      title: "Concurrent Callback Stress Test",
      maxAttempts: 3,
    });
    const item = await assessments.addItem(assessment.id, {
      type: "programming",
      title: "Echo",
      prompt: "Echo input",
      points: 25,
      sortOrder: 1,
      programmingPayload: {
        language: "python",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
        hiddenTestCases: [
          { id: "tc_1", input: "a\n", expectedOutput: "a\n", hidden: false, weight: 1 },
          { id: "tc_2", input: "b\n", expectedOutput: "b\n", hidden: true, weight: 1 },
        ],
      },
    });
    await assessments.publishAssessment(assessment.id);

    const userId = `learner-concurrent-${crypto.randomUUID()}`;
    const { attempt } = await attempts.startAttempt(assessment.id, userId);
    const sub = await attempts.submitCode(attempt.id, userId, item.id, "python", "print(input())");
    await attempts.finishAttempt(attempt.id, userId);

    const payload = {
      submissionId: sub.id,
      judgeJobId: sub.judgeJobId,
      status: "completed" as const,
      finalStatus: "AC" as const,
      executionMs: 18,
      memoryKb: 1024,
      testResults: [
        { testCaseId: "tc_1", status: "AC" as const, executionMs: 8, message: null, hidden: false },
        { testCaseId: "tc_2", status: "AC" as const, executionMs: 10, message: null, hidden: true },
      ],
    };

    // Fire 8 concurrent callbacks simultaneously against PostgreSQL
    const results = await Promise.all(
      Array.from({ length: 8 }, () => callbacks.processJudgeCallback(payload))
    );

    const appliedCount = results.filter((r) => !r.idempotent).length;
    const idempotentCount = results.filter((r) => r.idempotent).length;

    expect(appliedCount).toBe(1);
    expect(idempotentCount).toBe(7);

    // Exactly 2 test_results rows persisted (never 16!)
    const storedTests = await repo.findTestResultsBySubmissionId(sub.id);
    expect(storedTests).toHaveLength(2);

    // Exactly 1 completion event emitted
    expect(publisher.events).toHaveLength(1);
    expect(publisher.events[0]?.score).toBe(25);

    const finalAttempt = await repo.findAttemptById(attempt.id);
    expect(finalAttempt).toMatchObject({ status: "completed", score: 25, maxScore: 25 });
  });

  it("emits attempt.completed exactly once when two programming submissions finish concurrently", async () => {
    const repo = new DrizzleAssessmentRepository(() => conn.db);
    const assessments = new AssessmentService(repo, new AlwaysEnrolledCourseClient());
    const publisher = new RecordingEventPublisher();
    const attempts = new AttemptService(
      repo,
      new AlwaysEnrolledCourseClient(),
      new QueueService(new JudgeServiceClient(undefined, undefined)),
      publisher
    );
    const callbacks = new CallbackService(repo, attempts);

    const assessment = await assessments.createAssessment({
      courseId: `course-dual-${crypto.randomUUID()}`,
      title: "Dual Programming Race Test",
      maxAttempts: 3,
    });
    const item1 = await assessments.addItem(assessment.id, {
      type: "programming",
      title: "Task 1",
      prompt: "Print 1",
      points: 10,
      sortOrder: 1,
      programmingPayload: {
        language: "python",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
        hiddenTestCases: [{ id: "t1", input: "", expectedOutput: "1", hidden: true, weight: 1 }],
      },
    });
    const item2 = await assessments.addItem(assessment.id, {
      type: "programming",
      title: "Task 2",
      prompt: "Print 2",
      points: 15,
      sortOrder: 2,
      programmingPayload: {
        language: "cpp",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
        hiddenTestCases: [{ id: "t2", input: "", expectedOutput: "2", hidden: true, weight: 1 }],
      },
    });
    await assessments.publishAssessment(assessment.id);

    const userId = `learner-dual-${crypto.randomUUID()}`;
    const { attempt } = await attempts.startAttempt(assessment.id, userId);
    const sub1 = await attempts.submitCode(attempt.id, userId, item1.id, "python", "print(1)");
    const sub2 = await attempts.submitCode(
      attempt.id,
      userId,
      item2.id,
      "cpp",
      "#include <iostream>\nint main(){std::cout<<2;}"
    );
    await attempts.finishAttempt(attempt.id, userId);

    await Promise.all([
      callbacks.processJudgeCallback({
        submissionId: sub1.id,
        status: "completed",
        finalStatus: "AC",
        executionMs: 10,
        memoryKb: 512,
        testResults: [{ testCaseId: "t1", status: "AC", executionMs: 10, hidden: true }],
      }),
      callbacks.processJudgeCallback({
        submissionId: sub2.id,
        status: "completed",
        finalStatus: "AC",
        executionMs: 12,
        memoryKb: 512,
        testResults: [{ testCaseId: "t2", status: "AC", executionMs: 12, hidden: true }],
      }),
    ]);

    expect(publisher.events).toHaveLength(1);
    const finalAttempt = await repo.findAttemptById(attempt.id);
    expect(finalAttempt).toMatchObject({ status: "completed", score: 25, maxScore: 25 });
  });

  it("handles invalid UUID lookups safely and serves full HTTP + /health/ready backed by PostgreSQL", async () => {
    const repo = new DrizzleAssessmentRepository(() => conn.db);
    expect(await repo.findAssessmentById("not-a-uuid")).toBeNull();
    expect(await repo.findItemById("not-a-uuid")).toBeNull();
    expect(await repo.findAttemptById("not-a-uuid")).toBeNull();
    expect(await repo.findCodeSubmissionById("submission_does_not_exist")).toBeNull();
    expect(await repo.listItemsByAssessmentId("not-a-uuid")).toEqual([]);
    expect(await repo.countAttempts("not-a-uuid", "u1")).toBe(0);

    const assessments = new AssessmentService(repo, new AlwaysEnrolledCourseClient());
    const attempts = new AttemptService(
      repo,
      new AlwaysEnrolledCourseClient(),
      new QueueService(new JudgeServiceClient(undefined, undefined)),
      new RecordingEventPublisher()
    );
    const callbacks = new CallbackService(repo, attempts);

    const pgApp = createApp({
      assessmentService: assessments,
      attemptService: attempts,
      callbackService: callbacks,
      health: {
        storage: "postgres",
        checkDb: () => checkDatabaseHealth(conn.client),
      },
    });

    const readyRes = await pgApp.handle(new Request("http://localhost/health/ready"));
    expect(readyRes.status).toBe(200);
    expect(await readyRes.json()).toMatchObject({
      status: "ready",
      storage: "postgres",
      database: "connected",
    });

    const courseId = `c-pghttp-${crypto.randomUUID().slice(0, 8)}`;
    const createRes = await pgApp.handle(
      new Request("http://localhost/instructor/assessments", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-user-id": "inst-pg-http",
          "x-user-role": "instructor",
        },
        body: JSON.stringify({ courseId, title: "HTTP Postgres Quiz" }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { id: string };

    // Course lookup works with or without "c-" prefix
    const listRes = await pgApp.handle(
      new Request(`http://localhost/learner/assessments/course/${courseId.replace(/^c-/, "")}`)
    );
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as Array<{ id: string }>;
    expect(list.some((a) => a.id === created.id)).toBe(true);
  });
});
