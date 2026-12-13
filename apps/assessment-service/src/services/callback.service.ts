/**
 * @file services/callback.service.ts
 * @description Idempotent processing of M6 Judge Worker execution callbacks.
 */

import { ServiceError } from "../middlewares/error.middleware";
import { assessmentRepository, type AssessmentRepository } from "../repositories/assessment.repository";
import type { CodeSubmission } from "../schemas/assessment.types";
import type { JudgeCallbackInput } from "../schemas/assessment.zod";
import { attemptService, AttemptService } from "./attempt.service";
import { computeProgrammingScore, type TestCaseSpec } from "./grading.service";
import { precheckService, type PrecheckService } from "./precheck.service";

export class CallbackService {
  constructor(
    private repo: AssessmentRepository = assessmentRepository,
    private attempts: AttemptService = attemptService,
    private prechecks: PrecheckService = precheckService
  ) {}

  /**
   * Processes an asynchronous grading callback from M6.
   * Ensures idempotency: duplicate callbacks for already-judged submissions are safely ignored.
   * Note: Auth (`verifyJudgeCallbackToken` / `verifyInternalToken`) is always enforced by
   * `internal.judge.routes.ts` BEFORE invoking this method.
   */
  async processJudgeCallback(
    payload: JudgeCallbackInput,
    options: { requireMatchingJudgeJob?: boolean } = {}
  ): Promise<{ submission: CodeSubmission; idempotent: boolean }> {
    // Route ephemeral "Run Sample Tests" pre-check callbacks to the in-memory TTL store
    // (never touches `code_submissions` or learner attempts).
    if (this.prechecks.hasPrecheck(payload.submissionId)) {
      const preRes = this.prechecks.handleCallback(payload);
      return {
        submission: {
          id: preRes.id,
          attemptId: "",
          itemId: "",
          language: "python",
          sourceCode: "",
          status: payload.status === "failed" ? "failed" : "judged",
          judgeJobId: payload.judgeJobId ?? null,
          finalStatus: null,
          score: 0,
          maxScore: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        idempotent: preRes.idempotent,
      };
    }

    const submission = await this.repo.findCodeSubmissionById(payload.submissionId);
    if (!submission) {
      throw new ServiceError(
        404,
        "SUBMISSION_NOT_FOUND",
        `Submission ${payload.submissionId} not found`
      );
    }

    // M6 results name the judge submission they belong to; refuse a result for a
    // different judge run than the one this submission was dispatched as.
    if (
      options.requireMatchingJudgeJob &&
      submission.judgeJobId &&
      payload.judgeJobId &&
      submission.judgeJobId !== payload.judgeJobId
    ) {
      throw new ServiceError(
        409,
        "JUDGE_SUBMISSION_MISMATCH",
        `Result is for judge submission ${payload.judgeJobId}, but ${submission.id} was dispatched as ${submission.judgeJobId}`
      );
    }

    // Idempotency check: ignore duplicate callback if already judged.
    // finalizeAttemptIfGraded is still called so a previously interrupted
    // attempt finalization can self-heal.
    if (submission.status === "judged") {
      console.info(`[CallbackService] Idempotent hit: submission ${payload.submissionId} is already judged.`);
      await this.attempts.finalizeAttemptIfGraded(submission.attemptId);
      return { submission, idempotent: true };
    }

    const item = await this.repo.findItemById(submission.itemId);
    if (!item) {
      throw new ServiceError(404, "ITEM_NOT_FOUND", `Item ${submission.itemId} not found`);
    }

    if (payload.status === "failed") {
      const outcome = await this.repo.recordJudgeResult({
        submissionId: submission.id,
        status: "failed",
        errorMessage: payload.error ?? "Judge execution failed",
      });
      if (!outcome) {
        throw new ServiceError(
          404,
          "SUBMISSION_NOT_FOUND",
          `Submission ${payload.submissionId} not found`
        );
      }

      await this.attempts.finalizeAttemptIfGraded(submission.attemptId);

      return { submission: outcome.submission, idempotent: !outcome.applied };
    }

    const programmingPayload = item.programmingPayload;
    if (!programmingPayload) {
      throw new ServiceError(
        400,
        "INVALID_PROGRAMMING_ITEM",
        `Item ${item.id} is not a programming item with a payload`
      );
    }

    // Reject verdicts for test cases that do not belong to this item instead of
    // silently trusting an unvalidated callback payload.
    const knownTestCaseIds = new Set(programmingPayload.hiddenTestCases.map((testCase) => testCase.id));
    const unknownTestCaseIds = payload.testResults
      .map((result) => result.testCaseId)
      .filter((testCaseId) => !knownTestCaseIds.has(testCaseId));

    if (unknownTestCaseIds.length > 0) {
      throw new ServiceError(
        400,
        "UNKNOWN_TEST_CASE",
        "Callback contains test case IDs that do not belong to this item",
        { unknownTestCaseIds }
      );
    }

    // 1. Compute final programming score using pure grading engine
    const testSpecs: TestCaseSpec[] = programmingPayload.hiddenTestCases.map((tc) => ({
      id: tc.id,
      weight: tc.weight,
      hidden: tc.hidden,
    }));

    const grading = computeProgrammingScore(
      testSpecs,
      payload.testResults.map((tr) => ({
        testCaseId: tr.testCaseId,
        status: tr.status,
        executionMs: tr.executionMs,
        message: tr.message ?? undefined,
        hidden: tr.hidden,
      })),
      item.points
    );

    // A compile error produces no per-test results; keep the judge's CE verdict
    // instead of the generic "WA" the scoring engine reports for missing tests.
    const finalStatus =
      payload.finalStatus === "CE" && payload.testResults.length === 0 ? "CE" : grading.finalStatus;

    // 2. Atomically persist test results and transition submission status (row-locked in PostgreSQL)
    const outcome = await this.repo.recordJudgeResult({
      submissionId: submission.id,
      status: "judged",
      finalStatus,
      score: grading.score,
      maxScore: item.points,
      executionMs: payload.executionMs,
      memoryKb: payload.memoryKb,
      compileMessage: payload.compileMessage ?? null,
      testResults: payload.testResults.map((tr) => ({
        testCaseId: tr.testCaseId,
        status: tr.status,
        executionMs: tr.executionMs,
        message: tr.message,
        hidden: tr.hidden,
        input: tr.hidden ? null : (tr.input ?? null),
        expectedOutput: tr.hidden ? null : (tr.expectedOutput ?? null),
        actualOutput: tr.hidden ? null : (tr.actualOutput ?? null),
      })),
    });

    if (!outcome) {
      throw new ServiceError(
        404,
        "SUBMISSION_NOT_FOUND",
        `Submission ${payload.submissionId} not found`
      );
    }

    if (!outcome.applied) {
      console.info(
        `[CallbackService] Concurrent idempotent hit: submission ${payload.submissionId} was already judged.`
      );
    }

    // 3. Roll the graded item into the attempt total and complete if fully graded
    await this.attempts.finalizeAttemptIfGraded(submission.attemptId);

    return { submission: outcome.submission, idempotent: !outcome.applied };
  }
}

export const callbackService = new CallbackService();
