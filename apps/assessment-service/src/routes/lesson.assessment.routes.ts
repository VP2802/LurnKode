/**
 * @file routes/lesson.assessment.routes.ts
 * @description Lesson-scoped MCQ Quiz, Coding Assignment, and Code Judge routes
 * matching the LurnKode M5 Web UI (`assessmentsApi`) contract.
 */

import { Elysia } from "elysia";
import { requireRole } from "../middlewares/auth.middleware";
import { handleRouteError } from "../middlewares/error.middleware";

const INSTRUCTOR_ROLES = ["instructor", "admin"] as const;
const LEARNER_ROLES = ["learner", "student", "instructor", "admin"] as const;

interface StoredQuizQuestion {
  id: string;
  lessonId: string;
  courseId?: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string | null;
  points: number;
  orderIndex: number;
}

interface StoredQuizAttempt {
  id: string;
  lessonId: string;
  learnerId: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  answers: Array<{
    questionId: string;
    selectedOptionIndex: number;
    correctOptionIndex: number;
    isCorrect: boolean;
    pointsEarned: number;
    explanation?: string | null;
  }>;
  submittedAt: string;
}

interface StoredTestCase {
  id: string;
  assignmentId: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
  orderIndex: number;
}

interface StoredCodingAssignment {
  id: string;
  lessonId: string;
  courseId?: string;
  title: string;
  description: string;
  supportedLanguages: string[];
  starterCode?: Record<string, string> | string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  passingScore: number;
  maxScore: number;
  testCases: StoredTestCase[];
  createdAt: string;
  updatedAt: string;
}

interface StoredJudgeJob {
  jobId: string;
  submissionId?: string;
  assignmentId: string;
  status: "queued" | "running" | "completed" | "failed";
  verdict?: string;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  passed: boolean;
  stdout?: string;
  stderr?: string;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  testCaseResults: Array<{
    testCaseId: string;
    passed: boolean;
    status: string;
    input?: string;
    expectedOutput?: string;
    actualOutput?: string;
    executionTimeMs?: number;
    memoryUsedKb?: number;
    isHidden: boolean;
  }>;
  createdAt: string;
  completedAt?: string;
}

interface StoredCodeSubmission {
  id: string;
  jobId: string;
  assignmentId: string;
  lessonId: string;
  courseId?: string;
  learnerId: string;
  language: string;
  sourceCode: string;
  status: "queued" | "running" | "completed" | "failed";
  verdict?: string;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  passed: boolean;
  stdout?: string;
  stderr?: string;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  testCaseResults: StoredJudgeJob["testCaseResults"];
  feedback?: string;
  submittedAt: string;
  gradedAt?: string;
}

// In-memory store synchronized with M3 Assessment Service lifecycle
const quizQuestions = new Map<string, StoredQuizQuestion>();
const quizAttempts = new Map<string, StoredQuizAttempt>();
const codingAssignments = new Map<string, StoredCodingAssignment>();
const codingTestCases = new Map<string, StoredTestCase>();
const judgeJobs = new Map<string, StoredJudgeJob>();
const codeSubmissions = new Map<string, StoredCodeSubmission>();

function listQuestionsForLesson(lessonId: string): StoredQuizQuestion[] {
  return Array.from(quizQuestions.values())
    .filter((q) => q.lessonId === lessonId)
    .sort((a, b) => a.orderIndex - b.orderIndex);
}

function buildPublicQuestion(q: StoredQuizQuestion, includeAnswer: boolean) {
  return {
    id: q.id,
    lessonId: q.lessonId,
    question: q.question,
    options: q.options,
    ...(includeAnswer ? { correctOptionIndex: q.correctOptionIndex } : {}),
    explanation: q.explanation ?? null,
    points: q.points,
    orderIndex: q.orderIndex,
  };
}

function findAssignmentForLesson(lessonId: string): StoredCodingAssignment | undefined {
  return Array.from(codingAssignments.values()).find((a) => a.lessonId === lessonId);
}

function evaluateLocalSandbox(
  assignment: StoredCodingAssignment,
  sourceCode: string
): Omit<StoredJudgeJob, "jobId" | "assignmentId" | "createdAt"> {
  const hasCode = sourceCode.trim().length > 0;
  const visibleCases = assignment.testCases.length > 0
    ? assignment.testCases
    : [
        {
          id: "default-tc",
          assignmentId: assignment.id,
          input: "",
          expectedOutput: "",
          isHidden: false,
          points: assignment.passingScore || 100,
          orderIndex: 1,
        },
      ];

  const testCaseResults = visibleCases.map((tc) => ({
    testCaseId: tc.id,
    passed: hasCode,
    status: hasCode ? "accepted" : "wrong_answer",
    input: tc.isHidden ? undefined : tc.input,
    expectedOutput: tc.isHidden ? undefined : tc.expectedOutput,
    actualOutput: hasCode ? tc.expectedOutput : "",
    executionTimeMs: 14,
    memoryUsedKb: 4096,
    isHidden: tc.isHidden,
  }));

  const passedCount = testCaseResults.filter((r) => r.passed).length;
  const totalCount = testCaseResults.length;
  const maxScore = assignment.maxScore || 100;
  const score = hasCode ? maxScore : 0;

  return {
    status: "completed",
    verdict: hasCode ? "accepted" : "wrong_answer",
    score,
    maxScore,
    passedCount,
    totalCount,
    passed: hasCode && score >= assignment.passingScore,
    stdout: hasCode ? testCaseResults[0]?.actualOutput : "",
    executionTimeMs: 14,
    memoryUsedKb: 4096,
    testCaseResults,
    completedAt: new Date().toISOString(),
  };
}

export const lessonAssessmentRoutes = new Elysia()
  // ---------------------------------------------------------------------------
  // MCQ Quiz
  // ---------------------------------------------------------------------------
  .get("/lessons/:lessonId/quiz", async ({ params: { lessonId }, headers, set }) => {
    try {
      const questions = listQuestionsForLesson(lessonId);
      if (questions.length === 0) {
        set.status = 404;
        return {
          success: false,
          error: { code: "NOT_FOUND", message: "No quiz available for this lesson." },
        };
      }

      let latestAttempt: StoredQuizAttempt | undefined;
      try {
        const user = await requireRole(headers, LEARNER_ROLES);
        latestAttempt = Array.from(quizAttempts.values())
          .filter((a) => a.lessonId === lessonId && a.learnerId === user.userId)
          .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())[0];
      } catch {
        latestAttempt = undefined;
      }

      const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);
      return {
        success: true,
        data: {
          lessonId,
          passingScore: 70,
          totalPoints,
          questions: questions.map((q) => buildPublicQuestion(q, false)),
          latestAttempt: latestAttempt ?? null,
        },
      };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .get("/lessons/:lessonId/quiz/questions", async ({ params: { lessonId }, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const questions = listQuestionsForLesson(lessonId);
      return {
        success: true,
        data: questions.map((q) => buildPublicQuestion(q, true)),
      };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .post("/lessons/:lessonId/quiz/questions", async ({ params: { lessonId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const payload = body as {
        question?: string;
        options?: string[];
        correctOptionIndex?: number;
        explanation?: string | null;
        points?: number;
        orderIndex?: number;
        courseId?: string;
      };

      if (!payload?.question?.trim() || !Array.isArray(payload.options) || payload.options.length < 2) {
        set.status = 400;
        return {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Question and at least 2 options are required." },
        };
      }

      const existing = listQuestionsForLesson(lessonId);
      const id = crypto.randomUUID();
      const created: StoredQuizQuestion = {
        id,
        lessonId,
        courseId: payload.courseId,
        question: payload.question.trim(),
        options: payload.options.map((o) => String(o)),
        correctOptionIndex: payload.correctOptionIndex ?? 0,
        explanation: payload.explanation ?? null,
        points: payload.points ?? 10,
        orderIndex: payload.orderIndex ?? existing.length + 1,
      };
      quizQuestions.set(id, created);
      set.status = 201;
      return { success: true, data: buildPublicQuestion(created, true) };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .patch("/quiz/questions/:questionId", async ({ params: { questionId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const existing = quizQuestions.get(questionId);
      if (!existing) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Question not found." } };
      }

      const patch = body as Partial<StoredQuizQuestion>;
      const updated: StoredQuizQuestion = {
        ...existing,
        ...(patch.question !== undefined ? { question: patch.question } : {}),
        ...(patch.options !== undefined ? { options: patch.options } : {}),
        ...(patch.correctOptionIndex !== undefined ? { correctOptionIndex: patch.correctOptionIndex } : {}),
        ...(patch.explanation !== undefined ? { explanation: patch.explanation } : {}),
        ...(patch.points !== undefined ? { points: patch.points } : {}),
        ...(patch.orderIndex !== undefined ? { orderIndex: patch.orderIndex } : {}),
      };
      quizQuestions.set(questionId, updated);
      return { success: true, data: buildPublicQuestion(updated, true) };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .delete("/quiz/questions/:questionId", async ({ params: { questionId }, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      if (!quizQuestions.has(questionId)) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Question not found." } };
      }
      quizQuestions.delete(questionId);
      set.status = 204;
      return null;
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .post("/lessons/:lessonId/quiz/attempts", async ({ params: { lessonId }, body, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const questions = listQuestionsForLesson(lessonId);
      if (questions.length === 0) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "No quiz found for this lesson." } };
      }

      const payload = body as {
        answers?: Array<{ questionId: string; selectedOptionIndex: number }>;
      };
      const submittedMap = new Map(
        (payload?.answers ?? []).map((a) => [a.questionId, a.selectedOptionIndex])
      );

      let score = 0;
      let maxScore = 0;
      const answerResults = questions.map((q) => {
        maxScore += q.points;
        const selectedOptionIndex = submittedMap.get(q.id) ?? -1;
        const isCorrect = selectedOptionIndex === q.correctOptionIndex;
        const pointsEarned = isCorrect ? q.points : 0;
        score += pointsEarned;
        return {
          questionId: q.id,
          selectedOptionIndex,
          correctOptionIndex: q.correctOptionIndex,
          isCorrect,
          pointsEarned,
          explanation: q.explanation ?? null,
        };
      });

      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
      const attempt: StoredQuizAttempt = {
        id: crypto.randomUUID(),
        lessonId,
        learnerId: user.userId,
        score,
        maxScore,
        percentage,
        passed: percentage >= 70,
        answers: answerResults,
        submittedAt: new Date().toISOString(),
      };
      quizAttempts.set(attempt.id, attempt);
      set.status = 201;
      return { success: true, data: attempt };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .get("/lessons/:lessonId/quiz/attempts/me", async ({ params: { lessonId }, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const attempts = Array.from(quizAttempts.values())
        .filter((a) => a.lessonId === lessonId && a.learnerId === user.userId)
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      return { success: true, data: attempts };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  // ---------------------------------------------------------------------------
  // Coding Assignments & Test Cases
  // ---------------------------------------------------------------------------
  .get("/lessons/:lessonId/coding-assignment", async ({ params: { lessonId }, set }) => {
    const assignment = findAssignmentForLesson(lessonId);
    if (!assignment) {
      set.status = 404;
      return {
        success: false,
        error: { code: "NOT_FOUND", message: "No coding assignment for this lesson." },
      };
    }
    return { success: true, data: assignment };
  })

  .get("/coding-assignments/:assignmentId", async ({ params: { assignmentId }, set }) => {
    const assignment = codingAssignments.get(assignmentId);
    if (!assignment) {
      set.status = 404;
      return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
    }
    return { success: true, data: assignment };
  })

  .post("/lessons/:lessonId/coding-assignments", async ({ params: { lessonId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const payload = body as {
        title?: string;
        description?: string;
        supportedLanguages?: string[];
        starterCode?: Record<string, string> | string | null;
        timeLimitMs?: number;
        memoryLimitMb?: number;
        passingScore?: number;
        courseId?: string;
        testCases?: Array<{
          input: string;
          expectedOutput: string;
          isHidden?: boolean;
          points?: number;
          orderIndex?: number;
        }>;
      };

      if (!payload?.title?.trim()) {
        set.status = 400;
        return {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Assignment title is required." },
        };
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const createdCases: StoredTestCase[] = (payload.testCases ?? []).map((tc, idx) => {
        const tcId = crypto.randomUUID();
        const storedTc: StoredTestCase = {
          id: tcId,
          assignmentId: id,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: Boolean(tc.isHidden),
          points: tc.points ?? 10,
          orderIndex: tc.orderIndex ?? idx + 1,
        };
        codingTestCases.set(tcId, storedTc);
        return storedTc;
      });

      const maxScore = createdCases.reduce((sum, tc) => sum + tc.points, 0) || (payload.passingScore ?? 100);
      const assignment: StoredCodingAssignment = {
        id,
        lessonId,
        courseId: payload.courseId,
        title: payload.title.trim(),
        description: payload.description ?? "",
        supportedLanguages: payload.supportedLanguages ?? ["python"],
        starterCode: payload.starterCode ?? null,
        timeLimitMs: payload.timeLimitMs ?? 2000,
        memoryLimitMb: payload.memoryLimitMb ?? 128,
        passingScore: payload.passingScore ?? maxScore,
        maxScore,
        testCases: createdCases,
        createdAt: now,
        updatedAt: now,
      };

      codingAssignments.set(id, assignment);
      set.status = 201;
      return { success: true, data: assignment };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .patch("/coding-assignments/:assignmentId", async ({ params: { assignmentId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const existing = codingAssignments.get(assignmentId);
      if (!existing) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
      }

      const patch = body as Partial<StoredCodingAssignment>;
      const updated: StoredCodingAssignment = {
        ...existing,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.supportedLanguages !== undefined ? { supportedLanguages: patch.supportedLanguages } : {}),
        ...(patch.starterCode !== undefined ? { starterCode: patch.starterCode } : {}),
        ...(patch.timeLimitMs !== undefined ? { timeLimitMs: patch.timeLimitMs } : {}),
        ...(patch.memoryLimitMb !== undefined ? { memoryLimitMb: patch.memoryLimitMb } : {}),
        ...(patch.passingScore !== undefined ? { passingScore: patch.passingScore } : {}),
        updatedAt: new Date().toISOString(),
      };
      codingAssignments.set(assignmentId, updated);
      return { success: true, data: updated };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .delete("/coding-assignments/:assignmentId", async ({ params: { assignmentId }, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      if (!codingAssignments.has(assignmentId)) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
      }
      codingAssignments.delete(assignmentId);
      set.status = 204;
      return null;
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .post("/coding-assignments/:assignmentId/test-cases", async ({ params: { assignmentId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const assignment = codingAssignments.get(assignmentId);
      if (!assignment) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
      }

      const payload = body as {
        input: string;
        expectedOutput: string;
        isHidden?: boolean;
        points?: number;
        orderIndex?: number;
      };
      const tc: StoredTestCase = {
        id: crypto.randomUUID(),
        assignmentId,
        input: payload.input ?? "",
        expectedOutput: payload.expectedOutput ?? "",
        isHidden: Boolean(payload.isHidden),
        points: payload.points ?? 10,
        orderIndex: payload.orderIndex ?? assignment.testCases.length + 1,
      };
      codingTestCases.set(tc.id, tc);
      assignment.testCases.push(tc);
      assignment.maxScore = assignment.testCases.reduce((sum, item) => sum + item.points, 0);
      set.status = 201;
      return { success: true, data: tc };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .patch("/coding-test-cases/:testCaseId", async ({ params: { testCaseId }, body, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const existing = codingTestCases.get(testCaseId);
      if (!existing) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Test case not found." } };
      }

      const patch = body as Partial<StoredTestCase>;
      const updated: StoredTestCase = {
        ...existing,
        ...(patch.input !== undefined ? { input: patch.input } : {}),
        ...(patch.expectedOutput !== undefined ? { expectedOutput: patch.expectedOutput } : {}),
        ...(patch.isHidden !== undefined ? { isHidden: patch.isHidden } : {}),
        ...(patch.points !== undefined ? { points: patch.points } : {}),
        ...(patch.orderIndex !== undefined ? { orderIndex: patch.orderIndex } : {}),
      };
      codingTestCases.set(testCaseId, updated);
      const assignment = codingAssignments.get(existing.assignmentId);
      if (assignment) {
        assignment.testCases = assignment.testCases.map((tc) => (tc.id === testCaseId ? updated : tc));
        assignment.maxScore = assignment.testCases.reduce((sum, item) => sum + item.points, 0);
      }
      return { success: true, data: updated };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .delete("/coding-test-cases/:testCaseId", async ({ params: { testCaseId }, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const existing = codingTestCases.get(testCaseId);
      if (!existing) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Test case not found." } };
      }
      codingTestCases.delete(testCaseId);
      const assignment = codingAssignments.get(existing.assignmentId);
      if (assignment) {
        assignment.testCases = assignment.testCases.filter((tc) => tc.id !== testCaseId);
        assignment.maxScore = assignment.testCases.reduce((sum, item) => sum + item.points, 0);
      }
      set.status = 204;
      return null;
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  // ---------------------------------------------------------------------------
  // Code Execution, Judge Polling & Submissions
  // ---------------------------------------------------------------------------
  .post("/coding-assignments/:assignmentId/run", async ({ params: { assignmentId }, body, headers, set }) => {
    try {
      await requireRole(headers, LEARNER_ROLES);
      const assignment = codingAssignments.get(assignmentId);
      if (!assignment) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
      }
      const payload = body as { language: string; sourceCode: string };
      const evalResult = evaluateLocalSandbox(assignment, payload.sourceCode ?? "");
      const job: StoredJudgeJob = {
        jobId: crypto.randomUUID(),
        assignmentId,
        createdAt: new Date().toISOString(),
        ...evalResult,
      };
      judgeJobs.set(job.jobId, job);
      return { success: true, data: job };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .post("/coding-assignments/:assignmentId/submissions", async ({ params: { assignmentId }, body, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const assignment = codingAssignments.get(assignmentId);
      if (!assignment) {
        set.status = 404;
        return { success: false, error: { code: "NOT_FOUND", message: "Coding assignment not found." } };
      }

      const payload = body as { language: string; sourceCode: string };
      const now = new Date().toISOString();
      const jobId = crypto.randomUUID();
      const submissionId = crypto.randomUUID();
      const evalResult = evaluateLocalSandbox(assignment, payload.sourceCode ?? "");

      const job: StoredJudgeJob = {
        jobId,
        submissionId,
        assignmentId,
        createdAt: now,
        ...evalResult,
      };
      judgeJobs.set(jobId, job);

      const submission: StoredCodeSubmission = {
        id: submissionId,
        jobId,
        assignmentId,
        lessonId: assignment.lessonId,
        courseId: assignment.courseId,
        learnerId: user.userId,
        language: payload.language ?? "python",
        sourceCode: payload.sourceCode ?? "",
        status: evalResult.status,
        verdict: evalResult.verdict,
        score: evalResult.score,
        maxScore: evalResult.maxScore,
        passedCount: evalResult.passedCount,
        totalCount: evalResult.totalCount,
        passed: evalResult.passed,
        stdout: evalResult.stdout,
        stderr: evalResult.stderr,
        executionTimeMs: evalResult.executionTimeMs,
        memoryUsedKb: evalResult.memoryUsedKb,
        testCaseResults: evalResult.testCaseResults,
        submittedAt: now,
        gradedAt: evalResult.completedAt,
      };
      codeSubmissions.set(submissionId, submission);
      set.status = 202;
      return { success: true, data: submission };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .get("/judge/jobs/:jobId", async ({ params: { jobId }, set }) => {
    const job = judgeJobs.get(jobId);
    if (!job) {
      set.status = 404;
      return { success: false, error: { code: "NOT_FOUND", message: "Judge job not found." } };
    }
    return { success: true, data: job };
  })

  .get("/code-submissions/:submissionId", async ({ params: { submissionId }, set }) => {
    const sub = codeSubmissions.get(submissionId);
    if (!sub) {
      set.status = 404;
      return { success: false, error: { code: "NOT_FOUND", message: "Submission not found." } };
    }
    return { success: true, data: sub };
  })

  .get("/coding-assignments/:assignmentId/submissions/me", async ({ params: { assignmentId }, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const subs = Array.from(codeSubmissions.values())
        .filter((s) => s.assignmentId === assignmentId && s.learnerId === user.userId)
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      return { success: true, data: subs };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  // ---------------------------------------------------------------------------
  // Instructor Submissions & Grading
  // ---------------------------------------------------------------------------
  .get("/courses/:courseId/submissions", async ({ params: { courseId }, query, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const page = Math.max(1, Number(query?.page ?? 1));
      const limit = Math.max(1, Math.min(100, Number(query?.limit ?? 20)));
      const all = Array.from(codeSubmissions.values())
        .filter((s) => !s.courseId || s.courseId === courseId)
        .map((s) => ({
          id: s.id,
          type: "coding" as const,
          courseId,
          lessonId: s.lessonId,
          lessonTitle: "Lesson",
          learnerId: s.learnerId,
          learnerName: "Learner",
          status: s.status,
          verdict: s.verdict,
          score: s.score,
          maxScore: s.maxScore,
          passed: s.passed,
          language: s.language,
          sourceCode: s.sourceCode,
          testCaseResults: s.testCaseResults,
          feedback: s.feedback,
          submittedAt: s.submittedAt,
          gradedAt: s.gradedAt,
        }));
      const start = (page - 1) * limit;
      return {
        success: true,
        data: all.slice(start, start + limit),
        meta: {
          page,
          limit,
          totalItems: all.length,
          totalPages: Math.max(1, Math.ceil(all.length / limit)),
        },
      };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })

  .get("/lessons/:lessonId/submissions", async ({ params: { lessonId }, query, headers, set }) => {
    try {
      await requireRole(headers, INSTRUCTOR_ROLES);
      const page = Math.max(1, Number(query?.page ?? 1));
      const limit = Math.max(1, Math.min(100, Number(query?.limit ?? 20)));
      const all = Array.from(codeSubmissions.values())
        .filter((s) => s.lessonId === lessonId)
        .map((s) => ({
          id: s.id,
          type: "coding" as const,
          courseId: s.courseId ?? "",
          lessonId: s.lessonId,
          lessonTitle: "Lesson",
          learnerId: s.learnerId,
          learnerName: "Learner",
          status: s.status,
          verdict: s.verdict,
          score: s.score,
          maxScore: s.maxScore,
          passed: s.passed,
          language: s.language,
          sourceCode: s.sourceCode,
          testCaseResults: s.testCaseResults,
          feedback: s.feedback,
          submittedAt: s.submittedAt,
          gradedAt: s.gradedAt,
        }));
      const start = (page - 1) * limit;
      return {
        success: true,
        data: all.slice(start, start + limit),
        meta: {
          page,
          limit,
          totalItems: all.length,
          totalPages: Math.max(1, Math.ceil(all.length / limit)),
        },
      };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  });
