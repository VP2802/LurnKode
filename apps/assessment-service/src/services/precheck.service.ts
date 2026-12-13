/**
 * @file services/precheck.service.ts
 * @description Ephemeral "Run Sample Tests" (Pre-check) service for programming items.
 *
 * Security & Architecture:
 * - Dispatches ONLY public sample test cases (`!tc.hidden`) to M6 using a standard UUID
 *   `clientSubmissionId`, reusing M6's existing contract with zero schema/DB changes.
 * - Never creates a `code_submissions` DB row and never consumes a learner attempt.
 * - Results are stored in a bounded in-memory TTL Map (10 min, max 200 entries) and
 *   scoped strictly to `(attemptId, userId)` so learners cannot read each other's runs.
 */

import { JudgeServiceClient, JudgeClientError } from "../clients/judge.client";
import { ServiceError } from "../middlewares/error.middleware";
import { assessmentRepository, type AssessmentRepository } from "../repositories/assessment.repository";
import type { JudgeVerdict, ProgrammingLanguage } from "../schemas/assessment.types";
import type { JudgeCallbackInput } from "../schemas/assessment.zod";

const PRECHECK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PRECHECK_ENTRIES = 200;

export interface PrecheckTestCaseResult {
  testCaseId: string;
  status: JudgeVerdict;
  executionMs: number;
  input: string;
  expectedOutput: string;
  actualOutput?: string | null;
}

export interface PrecheckRecord {
  precheckId: string;
  attemptId: string;
  userId: string;
  itemId: string;
  language: ProgrammingLanguage;
  status: "queued" | "completed" | "failed";
  verdict?: JudgeVerdict | null;
  compileMessage?: string | null;
  errorMessage?: string | null;
  executionMs?: number | null;
  passedTests: number;
  totalTests: number;
  testResults: PrecheckTestCaseResult[];
  /** Public sample test specs saved at dispatch time so callback results include I/O */
  sampleSpecs: Map<string, { input: string; expectedOutput: string }>;
  judgeJobId?: string | null;
  createdAt: number;
}

export interface PrecheckPublicView {
  precheckId: string;
  attemptId: string;
  itemId: string;
  language: ProgrammingLanguage;
  status: "queued" | "completed" | "failed";
  verdict: JudgeVerdict | null;
  compileMessage: string | null;
  errorMessage: string | null;
  executionMs: number | null;
  passedTests: number;
  totalTests: number;
  testResults: PrecheckTestCaseResult[];
}

export class PrecheckService {
  private readonly store = new Map<string, PrecheckRecord>();

  constructor(
    private readonly repo: AssessmentRepository = assessmentRepository,
    private readonly judgeClient: JudgeServiceClient = new JudgeServiceClient()
  ) {}

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, rec] of this.store) {
      if (now - rec.createdAt > PRECHECK_TTL_MS) {
        this.store.delete(key);
      }
    }
    // Enforce hard upper bound (oldest-first eviction)
    while (this.store.size >= MAX_PRECHECK_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }
  }

  hasPrecheck(precheckId: string): boolean {
    const rec = this.store.get(precheckId);
    if (!rec) return false;
    if (Date.now() - rec.createdAt > PRECHECK_TTL_MS) {
      this.store.delete(precheckId);
      return false;
    }
    return true;
  }

  async startPrecheck(
    attemptId: string,
    userId: string,
    itemId: string,
    language: ProgrammingLanguage,
    sourceCode: string,
    correlationId?: string
  ): Promise<PrecheckPublicView> {
    const attempt = await this.repo.findAttemptById(attemptId);
    if (!attempt) {
      throw new ServiceError(404, "ATTEMPT_NOT_FOUND", "Attempt not found");
    }
    if (attempt.userId !== userId) {
      throw new ServiceError(403, "ATTEMPT_FORBIDDEN", "Unauthorized access to attempt");
    }
    if (attempt.status !== "in_progress") {
      throw new ServiceError(
        409,
        "ATTEMPT_NOT_ACTIVE",
        `Attempt is no longer in progress (status: ${attempt.status})`
      );
    }

    const item = await this.repo.findItemById(itemId);
    if (!item || item.assessmentId !== attempt.assessmentId || item.type !== "programming") {
      throw new ServiceError(400, "INVALID_PROGRAMMING_ITEM", "Invalid programming question item");
    }

    const programmingPayload = item.programmingPayload;
    if (!programmingPayload) {
      throw new ServiceError(400, "INVALID_PROGRAMMING_ITEM", "Programming item has no payload");
    }
    if (language !== programmingPayload.language) {
      throw new ServiceError(
        400,
        "LANGUAGE_MISMATCH",
        `Item expects '${programmingPayload.language}' but '${language}' was submitted`
      );
    }

    // Security invariant: ONLY dispatch public sample test cases (!tc.hidden)
    const publicTests = programmingPayload.hiddenTestCases.filter((tc) => !tc.hidden);
    if (publicTests.length === 0) {
      throw new ServiceError(
        400,
        "NO_SAMPLE_TEST_CASES",
        "This question does not have public sample test cases configured for pre-check."
      );
    }

    if (!this.judgeClient.configured) {
      throw new ServiceError(
        503,
        "JUDGE_UNAVAILABLE",
        "Code judge service is not configured for sample pre-check."
      );
    }

    this.pruneExpired();

    const precheckId = crypto.randomUUID();
    const sampleSpecs = new Map<string, { input: string; expectedOutput: string }>();
    for (const tc of publicTests) {
      sampleSpecs.set(tc.id, { input: tc.input, expectedOutput: tc.expectedOutput });
    }

    const record: PrecheckRecord = {
      precheckId,
      attemptId,
      userId,
      itemId,
      language,
      status: "queued",
      verdict: null,
      compileMessage: null,
      errorMessage: null,
      executionMs: null,
      passedTests: 0,
      totalTests: publicTests.length,
      testResults: [],
      sampleSpecs,
      judgeJobId: null,
      createdAt: Date.now(),
    };
    this.store.set(precheckId, record);

    try {
      const accepted = await this.judgeClient.submit(
        {
          contractVersion: "1.0",
          clientSubmissionId: precheckId,
          attemptId,
          assessmentItemId: item.id,
          revision: 1,
          language,
          sourceCode,
          judgePackage: {
            packageId: `${item.id}-precheck`,
            version: 1,
            comparisonMode: "trim_trailing_whitespace",
            testCases: publicTests.map((tc) => ({
              testCaseId: tc.id,
              stdin: tc.input,
              expectedOutput: tc.expectedOutput,
              visibility: "public",
            })),
          },
          requestedRuntimeLimits: {
            cpuCores: programmingPayload.limits.cpu,
            memoryLimitMb: programmingPayload.limits.memoryMb,
            timeLimitMs: programmingPayload.limits.timeoutMs,
          },
        },
        {
          idempotencyKey: `precheck:${precheckId}`,
          traceId: correlationId,
        }
      );
      record.judgeJobId = accepted.judgeSubmissionId;
    } catch (err: unknown) {
      this.store.delete(precheckId);
      if (err instanceof JudgeClientError) {
        const status = err.status === 429 ? 429 : err.retryable || err.status === 0 ? 503 : 502;
        throw new ServiceError(status, err.code, err.message);
      }
      throw new ServiceError(503, "JUDGE_UNAVAILABLE", "Failed to reach code judge for sample pre-check.");
    }

    return this.toPublicView(record);
  }

  getPrecheck(attemptId: string, userId: string, precheckId: string): PrecheckPublicView {
    const rec = this.store.get(precheckId);
    if (!rec || Date.now() - rec.createdAt > PRECHECK_TTL_MS) {
      if (rec) this.store.delete(precheckId);
      throw new ServiceError(404, "PRECHECK_NOT_FOUND", "Sample pre-check run not found or expired");
    }
    if (rec.attemptId !== attemptId || rec.userId !== userId) {
      throw new ServiceError(403, "PRECHECK_FORBIDDEN", "Unauthorized access to sample pre-check");
    }
    return this.toPublicView(rec);
  }

  handleCallback(payload: JudgeCallbackInput): { id: string; idempotent: boolean } {
    const rec = this.store.get(payload.submissionId);
    if (!rec) {
      throw new ServiceError(404, "PRECHECK_NOT_FOUND", `Precheck ${payload.submissionId} not found`);
    }
    if (rec.status === "completed" || rec.status === "failed") {
      return { id: rec.precheckId, idempotent: true };
    }

    if (payload.status === "failed") {
      rec.status = "failed";
      rec.errorMessage = payload.error ?? "Judge execution failed";
      rec.compileMessage = payload.compileMessage ?? null;
      return { id: rec.precheckId, idempotent: false };
    }

    const mappedResults: PrecheckTestCaseResult[] = payload.testResults.map((tr) => {
      const spec = rec.sampleSpecs.get(tr.testCaseId);
      return {
        testCaseId: tr.testCaseId,
        status: tr.status,
        executionMs: tr.executionMs ?? 0,
        input: spec?.input ?? "",
        expectedOutput: spec?.expectedOutput ?? "",
        actualOutput: tr.actualOutput ?? null,
      };
    });

    const passedTests = mappedResults.filter((r) => r.status === "AC").length;
    const totalTests = rec.totalTests || mappedResults.length;
    const firstFailed = mappedResults.find((r) => r.status !== "AC")?.status ?? null;
    const verdict: JudgeVerdict =
      payload.compileMessage && mappedResults.every((r) => r.status === "CE")
        ? "CE"
        : firstFailed ?? (passedTests === totalTests && totalTests > 0 ? "AC" : "WA");

    rec.status = "completed";
    rec.verdict = verdict;
    rec.compileMessage = payload.compileMessage ?? null;
    rec.executionMs = payload.executionMs ?? mappedResults.reduce((sum, r) => sum + r.executionMs, 0);
    rec.passedTests = passedTests;
    rec.totalTests = totalTests;
    rec.testResults = mappedResults;

    return { id: rec.precheckId, idempotent: false };
  }

  private toPublicView(rec: PrecheckRecord): PrecheckPublicView {
    return {
      precheckId: rec.precheckId,
      attemptId: rec.attemptId,
      itemId: rec.itemId,
      language: rec.language,
      status: rec.status,
      verdict: rec.verdict ?? null,
      compileMessage: rec.compileMessage ?? null,
      errorMessage: rec.errorMessage ?? null,
      executionMs: rec.executionMs ?? null,
      passedTests: rec.passedTests,
      totalTests: rec.totalTests,
      testResults: rec.testResults,
    };
  }
}

export const precheckService = new PrecheckService();
