/**
 * @file repositories/drizzle.assessment.repository.ts
 * @description PostgreSQL-backed Drizzle ORM repository for M3 Assessment Microservice.
 *
 * Concurrency & integrity guarantees:
 * - `upsertAnswer` uses PostgreSQL ON CONFLICT DO UPDATE on `(attempt_id, item_id)`.
 * - `recordJudgeResult` runs in a single transaction with `SELECT ... FOR UPDATE` row locking
 *   so concurrent M6 callbacks for the same submission are serialized and strictly idempotent.
 * - `completeAttemptAtomically` guards the transition with `WHERE status IN ('submitted', 'grading')`
 *   so `assessment.attempt.completed` is emitted at most once per attempt.
 */

import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import {
  answers,
  assessmentItems,
  assessments,
  attempts,
  codeSubmissions,
  getDatabase,
  manualAssignmentSubmissions,
  testResults,
  type AssessmentDatabase,
} from "../db";
import type {
  Answer,
  Assessment,
  AssessmentItem,
  AssessmentItemType,
  AssessmentStatus,
  Attempt,
  AttemptStatus,
  CodeSubmission,
  CodeSubmissionStatus,
  JudgeVerdict,
  ManualAssignmentSubmission,
  ManualSubmissionStatus,
  McqAnswerStatus,
  McqPayload,
  ProgrammingLanguage,
  ProgrammingPayload,
  TestResult,
} from "../schemas/assessment.types";
import type {
  CompleteAttemptOutcome,
  IAssessmentRepository,
  RecordJudgeResultInput,
  RecordJudgeResultOutcome,
} from "./assessment.repository.interface";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEMO_COURSE_UUIDS = [
  "5ab8a10c-1b24-4bf3-9b73-af62b10c7b83",
  "c4b184f4-5df6-48b2-b5e2-2a7e7be28f11",
] as const;

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function toAssessment(row: typeof assessments.$inferSelect): Assessment {
  return {
    id: row.id,
    courseId: row.courseId,
    title: row.title,
    description: row.description ?? undefined,
    status: row.status as AssessmentStatus,
    maxAttempts: row.maxAttempts,
    timeLimitSec: row.timeLimitSec ?? undefined,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAssessmentItem(row: typeof assessmentItems.$inferSelect): AssessmentItem {
  return {
    id: row.id,
    assessmentId: row.assessmentId,
    type: row.type as AssessmentItemType,
    title: row.title,
    prompt: row.prompt,
    points: row.points,
    sortOrder: row.sortOrder,
    difficulty: (row.difficulty as AssessmentItem["difficulty"]) ?? undefined,
    tags: row.tags ?? undefined,
    mcqPayload: (row.mcqPayload as McqPayload | null) ?? undefined,
    programmingPayload: (row.programmingPayload as ProgrammingPayload | null) ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toAttempt(row: typeof attempts.$inferSelect): Attempt {
  return {
    id: row.id,
    assessmentId: row.assessmentId,
    userId: row.userId,
    status: row.status as AttemptStatus,
    score: row.score,
    maxScore: row.maxScore,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    completedAt: row.completedAt,
    metadata: row.metadata ?? undefined,
  };
}

function toAnswer(row: typeof answers.$inferSelect): Answer {
  return {
    id: row.id,
    attemptId: row.attemptId,
    itemId: row.itemId,
    selectedOptionIds: row.selectedOptionIds,
    score: row.score,
    maxScore: row.maxScore,
    status: row.status as McqAnswerStatus,
    createdAt: row.createdAt,
  };
}

function toCodeSubmission(row: typeof codeSubmissions.$inferSelect): CodeSubmission {
  return {
    id: row.id,
    attemptId: row.attemptId,
    itemId: row.itemId,
    language: row.language as ProgrammingLanguage,
    sourceCode: row.sourceCode,
    status: row.status as CodeSubmissionStatus,
    judgeJobId: row.judgeJobId,
    finalStatus: (row.finalStatus as JudgeVerdict | null) ?? null,
    score: row.score,
    maxScore: row.maxScore,
    executionMs: row.executionMs ?? undefined,
    memoryKb: row.memoryKb ?? undefined,
    errorMessage: row.errorMessage,
    compileMessage: row.compileMessage,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toTestResult(row: typeof testResults.$inferSelect): TestResult {
  return {
    id: row.id,
    codeSubmissionId: row.codeSubmissionId,
    testCaseId: row.testCaseId,
    status: row.status as JudgeVerdict,
    executionMs: row.executionMs,
    message: row.message,
    hidden: row.hidden,
    input: row.hidden ? null : row.input,
    expectedOutput: row.hidden ? null : row.expectedOutput,
    actualOutput: row.hidden ? null : row.actualOutput,
  };
}

function toManualSubmission(
  row: typeof manualAssignmentSubmissions.$inferSelect
): ManualAssignmentSubmission {
  return {
    id: row.id,
    courseId: row.courseId,
    lessonId: row.lessonId,
    learnerId: row.learnerId,
    attemptNumber: row.attemptNumber,
    textAnswer: row.textAnswer,
    fileName: row.fileName,
    fileSize: row.fileSize,
    fileContent: row.fileContent,
    status: row.status as ManualSubmissionStatus,
    score: row.score,
    maxScore: row.maxScore,
    feedback: row.feedback,
    gradedBy: row.gradedBy,
    gradedAt: row.gradedAt,
    submittedAt: row.submittedAt,
  };
}

export class DrizzleAssessmentRepository implements IAssessmentRepository {
  constructor(private readonly dbProvider: () => AssessmentDatabase = getDatabase) {}

  private get db(): AssessmentDatabase {
    return this.dbProvider();
  }

  async createAssessment(
    data: Omit<Assessment, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<Assessment> {
    const [row] = await this.db
      .insert(assessments)
      .values({
        ...(data.id ? { id: data.id } : {}),
        courseId: data.courseId,
        title: data.title,
        description: data.description ?? null,
        status: data.status,
        maxAttempts: data.maxAttempts,
        timeLimitSec: data.timeLimitSec ?? null,
        publishedAt: data.publishedAt ?? null,
      })
      .returning();

    return toAssessment(row!);
  }

  async findAssessmentById(id: string): Promise<Assessment | null> {
    if (!isUuid(id)) return null;
    const [row] = await this.db
      .select()
      .from(assessments)
      .where(eq(assessments.id, id))
      .limit(1);
    return row ? toAssessment(row) : null;
  }

  async listAssessmentsByCourse(courseId: string): Promise<Assessment[]> {
    const cleanId = courseId.replace(/^c-/, "");
    const candidates = new Set<string>([courseId, cleanId, `c-${cleanId}`]);
    if (cleanId === "dsa") {
      for (const id of DEMO_COURSE_UUIDS) candidates.add(id);
    }

    const rows = await this.db
      .select()
      .from(assessments)
      .where(inArray(assessments.courseId, Array.from(candidates)))
      .orderBy(asc(assessments.createdAt));

    return rows.map(toAssessment);
  }

  async updateAssessment(id: string, patch: Partial<Assessment>): Promise<Assessment | null> {
    if (!isUuid(id)) return null;

    const values: Partial<typeof assessments.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.courseId !== undefined) values.courseId = patch.courseId;
    if (patch.title !== undefined) values.title = patch.title;
    if (patch.description !== undefined) values.description = patch.description;
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.maxAttempts !== undefined) values.maxAttempts = patch.maxAttempts;
    if (patch.timeLimitSec !== undefined) values.timeLimitSec = patch.timeLimitSec;
    if (patch.publishedAt !== undefined) values.publishedAt = patch.publishedAt;

    const [row] = await this.db
      .update(assessments)
      .set(values)
      .where(eq(assessments.id, id))
      .returning();

    return row ? toAssessment(row) : null;
  }

  async createItem(
    data: Omit<AssessmentItem, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<AssessmentItem> {
    const [row] = await this.db
      .insert(assessmentItems)
      .values({
        ...(data.id ? { id: data.id } : {}),
        assessmentId: data.assessmentId,
        type: data.type,
        title: data.title,
        prompt: data.prompt,
        points: data.points,
        sortOrder: data.sortOrder,
        difficulty: data.difficulty ?? null,
        tags: data.tags ?? null,
        mcqPayload: data.mcqPayload ?? null,
        programmingPayload: data.programmingPayload ?? null,
      })
      .returning();

    return toAssessmentItem(row!);
  }

  async findItemById(id: string): Promise<AssessmentItem | null> {
    if (!isUuid(id)) return null;
    const [row] = await this.db
      .select()
      .from(assessmentItems)
      .where(eq(assessmentItems.id, id))
      .limit(1);
    return row ? toAssessmentItem(row) : null;
  }

  async listItemsByAssessmentId(assessmentId: string): Promise<AssessmentItem[]> {
    if (!isUuid(assessmentId)) return [];
    const rows = await this.db
      .select()
      .from(assessmentItems)
      .where(eq(assessmentItems.assessmentId, assessmentId))
      .orderBy(asc(assessmentItems.sortOrder), asc(assessmentItems.createdAt));
    return rows.map(toAssessmentItem);
  }

  async findActiveAttempt(assessmentId: string, userId: string): Promise<Attempt | null> {
    if (!isUuid(assessmentId)) return null;
    const [row] = await this.db
      .select()
      .from(attempts)
      .where(
        and(
          eq(attempts.assessmentId, assessmentId),
          eq(attempts.userId, userId),
          inArray(attempts.status, ["in_progress", "submitted", "grading"])
        )
      )
      .limit(1);
    return row ? toAttempt(row) : null;
  }

  async countAttempts(assessmentId: string, userId: string): Promise<number> {
    if (!isUuid(assessmentId)) return 0;
    const [row] = await this.db
      .select({ total: count() })
      .from(attempts)
      .where(and(eq(attempts.assessmentId, assessmentId), eq(attempts.userId, userId)));
    return Number(row?.total ?? 0);
  }

  async listAttemptsByAssessment(assessmentId: string, userId?: string): Promise<Attempt[]> {
    if (!isUuid(assessmentId)) return [];
    const condition =
      userId === undefined
        ? eq(attempts.assessmentId, assessmentId)
        : and(eq(attempts.assessmentId, assessmentId), eq(attempts.userId, userId));

    const rows = await this.db
      .select()
      .from(attempts)
      .where(condition)
      .orderBy(desc(attempts.startedAt));
    return rows.map(toAttempt);
  }

  async createAttempt(data: Omit<Attempt, "id" | "startedAt">): Promise<Attempt> {
    const [row] = await this.db
      .insert(attempts)
      .values({
        assessmentId: data.assessmentId,
        userId: data.userId,
        status: data.status,
        score: data.score,
        maxScore: data.maxScore,
        submittedAt: data.submittedAt ?? null,
        completedAt: data.completedAt ?? null,
        metadata: data.metadata ?? null,
      })
      .returning();
    return toAttempt(row!);
  }

  async findAttemptById(id: string): Promise<Attempt | null> {
    if (!isUuid(id)) return null;
    const [row] = await this.db
      .select()
      .from(attempts)
      .where(eq(attempts.id, id))
      .limit(1);
    return row ? toAttempt(row) : null;
  }

  async updateAttempt(id: string, patch: Partial<Attempt>): Promise<Attempt | null> {
    if (!isUuid(id)) return null;

    const values: Partial<typeof attempts.$inferInsert> = {};
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.score !== undefined) values.score = patch.score;
    if (patch.maxScore !== undefined) values.maxScore = patch.maxScore;
    if (patch.submittedAt !== undefined) values.submittedAt = patch.submittedAt;
    if (patch.completedAt !== undefined) values.completedAt = patch.completedAt;
    if (patch.metadata !== undefined) values.metadata = patch.metadata;

    if (Object.keys(values).length === 0) {
      return this.findAttemptById(id);
    }

    const [row] = await this.db
      .update(attempts)
      .set(values)
      .where(eq(attempts.id, id))
      .returning();
    return row ? toAttempt(row) : null;
  }

  async completeAttemptAtomically(
    id: string,
    params: { score: number; completedAt: Date }
  ): Promise<CompleteAttemptOutcome | null> {
    if (!isUuid(id)) return null;

    const [updated] = await this.db
      .update(attempts)
      .set({
        status: "completed",
        score: params.score,
        completedAt: params.completedAt,
      })
      .where(and(eq(attempts.id, id), inArray(attempts.status, ["submitted", "grading"])))
      .returning();

    if (updated) {
      return { attempt: toAttempt(updated), transitioned: true };
    }

    const existing = await this.findAttemptById(id);
    return existing ? { attempt: existing, transitioned: false } : null;
  }

  async upsertAnswer(data: Omit<Answer, "id" | "createdAt">): Promise<Answer> {
    const [row] = await this.db
      .insert(answers)
      .values({
        attemptId: data.attemptId,
        itemId: data.itemId,
        selectedOptionIds: data.selectedOptionIds,
        score: data.score,
        maxScore: data.maxScore,
        status: data.status,
      })
      .onConflictDoUpdate({
        target: [answers.attemptId, answers.itemId],
        set: {
          selectedOptionIds: data.selectedOptionIds,
          score: data.score,
          maxScore: data.maxScore,
          status: data.status,
        },
      })
      .returning();

    return toAnswer(row!);
  }

  async listAnswersByAttemptId(attemptId: string): Promise<Answer[]> {
    if (!isUuid(attemptId)) return [];
    const rows = await this.db
      .select()
      .from(answers)
      .where(eq(answers.attemptId, attemptId))
      .orderBy(asc(answers.createdAt));
    return rows.map(toAnswer);
  }

  async createCodeSubmission(
    data: Omit<CodeSubmission, "id" | "createdAt" | "updatedAt">
  ): Promise<CodeSubmission> {
    const [row] = await this.db
      .insert(codeSubmissions)
      .values({
        attemptId: data.attemptId,
        itemId: data.itemId,
        language: data.language,
        sourceCode: data.sourceCode,
        status: data.status,
        judgeJobId: data.judgeJobId ?? null,
        finalStatus: data.finalStatus ?? null,
        score: data.score,
        maxScore: data.maxScore,
        executionMs: data.executionMs ?? null,
        memoryKb: data.memoryKb ?? null,
        errorMessage: data.errorMessage ?? null,
      })
      .returning();

    return toCodeSubmission(row!);
  }

  async findCodeSubmissionById(id: string): Promise<CodeSubmission | null> {
    if (!isUuid(id)) return null;
    const [row] = await this.db
      .select()
      .from(codeSubmissions)
      .where(eq(codeSubmissions.id, id))
      .limit(1);
    return row ? toCodeSubmission(row) : null;
  }

  async listCodeSubmissionsByAttemptId(attemptId: string): Promise<CodeSubmission[]> {
    if (!isUuid(attemptId)) return [];
    const rows = await this.db
      .select()
      .from(codeSubmissions)
      .where(eq(codeSubmissions.attemptId, attemptId))
      .orderBy(asc(codeSubmissions.createdAt));
    return rows.map(toCodeSubmission);
  }

  async updateCodeSubmission(
    id: string,
    patch: Partial<CodeSubmission>
  ): Promise<CodeSubmission | null> {
    if (!isUuid(id)) return null;

    const values: Partial<typeof codeSubmissions.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.judgeJobId !== undefined) values.judgeJobId = patch.judgeJobId;
    if (patch.finalStatus !== undefined) values.finalStatus = patch.finalStatus;
    if (patch.score !== undefined) values.score = patch.score;
    if (patch.maxScore !== undefined) values.maxScore = patch.maxScore;
    if (patch.executionMs !== undefined) values.executionMs = patch.executionMs;
    if (patch.memoryKb !== undefined) values.memoryKb = patch.memoryKb;
    if (patch.errorMessage !== undefined) values.errorMessage = patch.errorMessage;
    if (patch.compileMessage !== undefined) values.compileMessage = patch.compileMessage;

    const [row] = await this.db
      .update(codeSubmissions)
      .set(values)
      .where(eq(codeSubmissions.id, id))
      .returning();
    return row ? toCodeSubmission(row) : null;
  }

  async recordJudgeResult(
    params: RecordJudgeResultInput
  ): Promise<RecordJudgeResultOutcome | null> {
    if (!isUuid(params.submissionId)) return null;

    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(codeSubmissions)
        .where(eq(codeSubmissions.id, params.submissionId))
        .for("update");

      if (!existing) return null;

      if (
        existing.status === "judged" ||
        (existing.status === "failed" && params.status === "failed")
      ) {
        return { submission: toCodeSubmission(existing), applied: false };
      }

      if (params.testResults !== undefined) {
        await tx
          .delete(testResults)
          .where(eq(testResults.codeSubmissionId, params.submissionId));

        if (params.testResults.length > 0) {
          await tx.insert(testResults).values(
            params.testResults.map((r) => ({
              codeSubmissionId: params.submissionId,
              testCaseId: r.testCaseId,
              status: r.status,
              executionMs: r.executionMs,
              message: r.message ?? null,
              hidden: r.hidden,
              input: r.hidden ? null : (r.input ?? null),
              expectedOutput: r.hidden ? null : (r.expectedOutput ?? null),
              actualOutput: r.hidden ? null : (r.actualOutput ?? null),
            }))
          );
        }
      }

      const values: Partial<typeof codeSubmissions.$inferInsert> = {
        status: params.status,
        updatedAt: new Date(),
      };
      if (params.finalStatus !== undefined) values.finalStatus = params.finalStatus;
      if (params.score !== undefined) values.score = params.score;
      if (params.maxScore !== undefined) values.maxScore = params.maxScore;
      if (params.executionMs !== undefined) values.executionMs = params.executionMs;
      if (params.memoryKb !== undefined) values.memoryKb = params.memoryKb;
      if (params.errorMessage !== undefined) values.errorMessage = params.errorMessage;
      if (params.compileMessage !== undefined) values.compileMessage = params.compileMessage;

      const [updated] = await tx
        .update(codeSubmissions)
        .set(values)
        .where(eq(codeSubmissions.id, params.submissionId))
        .returning();

      return { submission: toCodeSubmission(updated!), applied: true };
    });
  }

  async insertTestResults(
    submissionId: string,
    results: Array<Omit<TestResult, "id" | "codeSubmissionId">>
  ): Promise<TestResult[]> {
    if (!isUuid(submissionId)) return [];

    return this.db.transaction(async (tx) => {
      await tx.delete(testResults).where(eq(testResults.codeSubmissionId, submissionId));
      if (results.length === 0) return [];

      const inserted = await tx
        .insert(testResults)
        .values(
          results.map((r) => ({
            codeSubmissionId: submissionId,
            testCaseId: r.testCaseId,
            status: r.status,
            executionMs: r.executionMs,
            message: r.message ?? null,
            hidden: r.hidden,
            input: r.hidden ? null : (r.input ?? null),
            expectedOutput: r.hidden ? null : (r.expectedOutput ?? null),
            actualOutput: r.hidden ? null : (r.actualOutput ?? null),
          }))
        )
        .returning();

      return inserted.map(toTestResult);
    });
  }

  async findTestResultsBySubmissionId(submissionId: string): Promise<TestResult[]> {
    if (!isUuid(submissionId)) return [];
    const rows = await this.db
      .select()
      .from(testResults)
      .where(eq(testResults.codeSubmissionId, submissionId));
    return rows.map(toTestResult);
  }

  async createManualSubmission(
    data: Omit<ManualAssignmentSubmission, "id" | "attemptNumber" | "submittedAt">
  ): Promise<ManualAssignmentSubmission> {
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ attemptNumber: manualAssignmentSubmissions.attemptNumber })
        .from(manualAssignmentSubmissions)
        .where(
          and(
            eq(manualAssignmentSubmissions.lessonId, data.lessonId),
            eq(manualAssignmentSubmissions.learnerId, data.learnerId)
          )
        );
      const nextAttempt = existing.reduce((max, r) => Math.max(max, r.attemptNumber), 0) + 1;

      const [inserted] = await tx
        .insert(manualAssignmentSubmissions)
        .values({
          courseId: data.courseId,
          lessonId: data.lessonId,
          learnerId: data.learnerId,
          attemptNumber: nextAttempt,
          textAnswer: data.textAnswer,
          fileName: data.fileName,
          fileSize: data.fileSize,
          fileContent: data.fileContent,
          status: data.status,
          score: data.score,
          maxScore: data.maxScore,
          feedback: data.feedback,
          gradedBy: data.gradedBy,
          gradedAt: data.gradedAt,
        })
        .returning();

      return toManualSubmission(inserted!);
    });
  }

  async findManualSubmissionById(id: string): Promise<ManualAssignmentSubmission | null> {
    if (!isUuid(id)) return null;
    const [row] = await this.db
      .select()
      .from(manualAssignmentSubmissions)
      .where(eq(manualAssignmentSubmissions.id, id));
    return row ? toManualSubmission(row) : null;
  }

  async listManualSubmissionsForLearner(
    lessonId: string,
    learnerId: string
  ): Promise<ManualAssignmentSubmission[]> {
    if (!isUuid(lessonId) || !isUuid(learnerId)) return [];
    const rows = await this.db
      .select()
      .from(manualAssignmentSubmissions)
      .where(
        and(
          eq(manualAssignmentSubmissions.lessonId, lessonId),
          eq(manualAssignmentSubmissions.learnerId, learnerId)
        )
      )
      .orderBy(desc(manualAssignmentSubmissions.attemptNumber));
    return rows.map(toManualSubmission);
  }

  async listManualSubmissionsByCourse(courseId: string): Promise<ManualAssignmentSubmission[]> {
    if (!isUuid(courseId)) return [];
    const rows = await this.db
      .select()
      .from(manualAssignmentSubmissions)
      .where(eq(manualAssignmentSubmissions.courseId, courseId))
      .orderBy(desc(manualAssignmentSubmissions.submittedAt));
    return rows.map(toManualSubmission);
  }

  async updateManualSubmission(
    id: string,
    patch: Partial<Omit<ManualAssignmentSubmission, "id" | "courseId" | "lessonId" | "learnerId">>
  ): Promise<ManualAssignmentSubmission | null> {
    if (!isUuid(id)) return null;
    const values: Partial<typeof manualAssignmentSubmissions.$inferInsert> = {};
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.score !== undefined) values.score = patch.score;
    if (patch.maxScore !== undefined) values.maxScore = patch.maxScore;
    if (patch.feedback !== undefined) values.feedback = patch.feedback;
    if (patch.gradedBy !== undefined) values.gradedBy = patch.gradedBy;
    if (patch.gradedAt !== undefined) values.gradedAt = patch.gradedAt;

    const [row] = await this.db
      .update(manualAssignmentSubmissions)
      .set(values)
      .where(eq(manualAssignmentSubmissions.id, id))
      .returning();
    return row ? toManualSubmission(row) : null;
  }
}
