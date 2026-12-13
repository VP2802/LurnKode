/**
 * @file lib/api/assessments.ts
 * @description Client adapter connecting LurnKode Web UI (M5) with M3 Assessment Microservice
 * through the M1 API Gateway (`/api/backend/api/v1/assessments/*`) using real M1 Bearer JWTs.
 */

import { apiClient } from "./client";

export interface LiveAssessmentOption {
  id: string;
  text: string;
}

export interface LiveAssessmentItem {
  id: string;
  assessmentId: string;
  type: "mcq" | "programming";
  title: string;
  prompt: string;
  points: number;
  sortOrder: number;
  difficulty?: "easy" | "medium" | "hard";
  tags?: string[];
  mcqPayload?: {
    mcqType: "single" | "multiple";
    options: LiveAssessmentOption[];
  };
  programmingPayload?: {
    language: string;
    starterCode?: string;
    limits: { cpu: number; memoryMb: number; timeoutMs: number };
    sampleTestCases?: Array<{
      id: string;
      input: string;
      expectedOutput: string;
    }>;
  };
}

export interface LiveAssessmentSummary {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  status?: string;
  maxAttempts?: number;
  timeLimitSec?: number;
  createdAt?: string;
  items?: LiveAssessmentItem[];
}

export interface LiveAssessmentAttempt {
  id: string;
  assessmentId: string;
  userId: string;
  status:
    | "in_progress"
    | "submitted"
    | "grading"
    | "completed"
    | "failed"
    | "abandoned";
  score: number;
  maxScore: number;
  startedAt: string;
  submittedAt?: string | null;
  completedAt?: string | null;
}

export interface LiveTestCaseResult {
  testCaseId: string;
  visibility: "public" | "hidden";
  status: string;
  executionMs: number;
  input?: string | null;
  expectedOutput?: string | null;
  actualOutput?: string | null;
}

export interface LiveCodeSubmissionSummary {
  id: string;
  itemId: string;
  language: string;
  status: string;
  finalStatus?: string | null;
  score?: number;
  maxScore?: number;
  executionMs?: number | null;
  error?: string | null;
  compileMessage?: string | null;
  judgeJobId?: string | null;
  testResults?: LiveTestCaseResult[];
}

export interface LiveAttemptDetail {
  attempt: LiveAssessmentAttempt;
  answers?: Array<{
    itemId: string;
    selectedOptionIds: string[];
    pointsAwarded?: number;
    score?: number;
    isCorrect?: boolean;
  }>;
  codeSubmissions?: LiveCodeSubmissionSummary[];
  submissions?: LiveCodeSubmissionSummary[];
}

export interface StartAttemptResponse {
  attempt: LiveAssessmentAttempt;
  items: LiveAssessmentItem[];
}

export interface SubmitMcqResponse {
  attemptId?: string;
  itemId: string;
  selectedOptionIds?: string[];
  score?: number;
  pointsAwarded?: number;
  maxScore?: number;
  status?: "correct" | "partially_correct" | "incorrect";
  isCorrect?: boolean;
}

export interface LivePrecheckTestCaseResult {
  testCaseId: string;
  status: string;
  executionMs: number;
  input: string;
  expectedOutput: string;
  actualOutput?: string | null;
}

export interface LivePrecheckResult {
  precheckId: string;
  attemptId: string;
  itemId: string;
  language: string;
  status: "queued" | "completed" | "failed";
  verdict: string | null;
  compileMessage: string | null;
  errorMessage: string | null;
  executionMs: number | null;
  passedTests: number;
  totalTests: number;
  testResults: LivePrecheckTestCaseResult[];
}

export interface SubmitCodeResponse {
  id: string;
  attemptId: string;
  itemId: string;
  language: string;
  sourceCode?: string;
  status: "queued" | "grading" | "completed" | "failed";
  score?: number;
  maxScore?: number;
  finalStatus?: string | null;
  judgeJobId?: string | null;
}

export interface CreateAssessmentPayload {
  courseId: string;
  title: string;
  description?: string;
  maxAttempts?: number;
  timeLimitSec?: number;
}

export type AddAssessmentItemPayload =
  | {
      type: "mcq";
      title: string;
      prompt: string;
      points: number;
      sortOrder: number;
      mcqPayload: {
        mcqType: "single" | "multiple";
        options: Array<{ id: string; text: string }>;
        correctOptionIds: string[];
      };
    }
  | {
      type: "programming";
      title: string;
      prompt: string;
      points: number;
      sortOrder: number;
      programmingPayload: {
        language: "python" | "cpp";
        starterCode?: string;
        limits: { cpu: number; memoryMb: number; timeoutMs: number };
        hiddenTestCases: Array<{
          id: string;
          input: string;
          expectedOutput: string;
          hidden: boolean;
          weight: number;
        }>;
      };
    };

const GW_PREFIX = "/api/v1/assessments";

export const assessmentsApi = {
  /**
   * Lists all assessments for a given course ID via M1 Gateway.
   */
  async listByCourse(courseId: string): Promise<LiveAssessmentSummary[]> {
    try {
      const list = await apiClient<LiveAssessmentSummary[]>(
        `${GW_PREFIX}/learner/assessments/course/${encodeURIComponent(courseId)}`,
      );
      return Array.isArray(list) ? list : [];
    } catch (err) {
      console.warn(
        "[assessmentsApi.listByCourse] Failed to reach M3 via M1 Gateway:",
        err,
      );
      return [];
    }
  },

  /**
   * Fetches published assessments for a given course ID via M1 Gateway.
   */
  async getByCourse(courseId: string): Promise<LiveAssessmentSummary | null> {
    const list = await this.listByCourse(courseId);
    if (list.length === 0) return null;
    const published = list.filter((a) => !a.status || a.status === "published");
    return published[published.length - 1] ?? list[list.length - 1] ?? null;
  },

  /**
   * Fetches sanitized assessment metadata + items for learner preview.
   */
  async getAssessment(
    assessmentId: string,
  ): Promise<LiveAssessmentSummary | null> {
    try {
      return await apiClient<LiveAssessmentSummary>(
        `${GW_PREFIX}/learner/assessments/${encodeURIComponent(assessmentId)}`,
      );
    } catch (err) {
      console.warn("[assessmentsApi.getAssessment] Failed:", err);
      return null;
    }
  },

  /**
   * Retrieves an existing in_progress attempt for the learner so the UI can resume after reload.
   */
  async getActiveAttempt(
    assessmentId: string,
  ): Promise<StartAttemptResponse | null> {
    try {
      return await apiClient<StartAttemptResponse | null>(
        `${GW_PREFIX}/learner/assessments/${encodeURIComponent(assessmentId)}/active-attempt`,
      );
    } catch {
      return null;
    }
  },

  /**
   * Starts a new attempt for a published assessment, or resumes an existing in_progress attempt cleanly.
   */
  async startAttempt(assessmentId: string): Promise<StartAttemptResponse> {
    const existing = await this.getActiveAttempt(assessmentId);
    if (existing && existing.attempt) {
      return existing;
    }
    try {
      return await apiClient<StartAttemptResponse>(
        `${GW_PREFIX}/learner/assessments/${encodeURIComponent(assessmentId)}/attempts`,
        { method: "POST", body: JSON.stringify({}) },
      );
    } catch (err) {
      const statusCode =
        typeof err === "object" && err !== null && "statusCode" in err
          ? (err as { statusCode?: number }).statusCode
          : undefined;
      if (statusCode === 409) {
        const active = await this.getActiveAttempt(assessmentId);
        if (active && active.attempt) return active;
      }
      throw err;
    }
  },

  /**
   * Retrieves attempt status, MCQ answers, and async M6 code submission verdicts.
   */
  async getAttempt(attemptId: string): Promise<LiveAttemptDetail> {
    const raw = await apiClient<
      | LiveAttemptDetail
      | (LiveAssessmentAttempt & {
          answers?: LiveAttemptDetail["answers"];
          codeSubmissions?: LiveCodeSubmissionSummary[];
          submissions?: LiveCodeSubmissionSummary[];
        })
    >(`${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}`);
    if ("attempt" in raw && raw.attempt) return raw;
    return {
      attempt: raw as LiveAssessmentAttempt,
      answers: raw.answers,
      codeSubmissions: raw.codeSubmissions ?? raw.submissions,
      submissions: raw.submissions ?? raw.codeSubmissions,
    };
  },

  /**
   * Submits an answer for an MCQ question and gets instant grading.
   */
  async submitMcq(
    attemptId: string,
    itemId: string,
    selectedOptionIds: string[],
  ): Promise<SubmitMcqResponse> {
    return apiClient<SubmitMcqResponse>(
      `${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}/answers`,
      {
        method: "POST",
        body: JSON.stringify({ itemId, selectedOptionIds }),
      },
    );
  },

  /**
   * Submits code for asynchronous grading by the M6 Judge worker.
   */
  async submitCode(
    attemptId: string,
    itemId: string,
    language: string,
    sourceCode: string,
  ): Promise<SubmitCodeResponse> {
    return apiClient<SubmitCodeResponse>(
      `${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}/code-submissions`,
      {
        method: "POST",
        body: JSON.stringify({ itemId, language, sourceCode }),
      },
    );
  },

  /**
   * Runs ephemeral pre-check against ONLY public sample test cases (does not consume attempt).
   */
  async runPrecheck(
    attemptId: string,
    itemId: string,
    language: string,
    sourceCode: string,
  ): Promise<LivePrecheckResult> {
    return apiClient<LivePrecheckResult>(
      `${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}/precheck`,
      {
        method: "POST",
        body: JSON.stringify({ itemId, language, sourceCode }),
      },
    );
  },

  /**
   * Polls M3's in-memory pre-check status (never proxies directly to M6).
   */
  async getPrecheck(
    attemptId: string,
    precheckId: string,
  ): Promise<LivePrecheckResult> {
    return apiClient<LivePrecheckResult>(
      `${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}/precheck/${encodeURIComponent(precheckId)}`,
    );
  },

  /**
   * Finishes an attempt and triggers score computation (or enters `grading` while M6 runs).
   */
  async finishAttempt(attemptId: string): Promise<LiveAssessmentAttempt> {
    return apiClient<LiveAssessmentAttempt>(
      `${GW_PREFIX}/learner/attempts/${encodeURIComponent(attemptId)}/finish`,
      { method: "POST", body: JSON.stringify({}) },
    );
  },

  /**
   * Instructor: Creates a draft assessment on M3 via M1 Gateway.
   */
  async createAssessment(
    payload: CreateAssessmentPayload,
  ): Promise<LiveAssessmentSummary> {
    return apiClient<LiveAssessmentSummary>(
      `${GW_PREFIX}/instructor/assessments`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  /**
   * Instructor: Adds an MCQ or Programming item to a draft assessment.
   */
  async addItem(
    assessmentId: string,
    payload: AddAssessmentItemPayload,
  ): Promise<LiveAssessmentItem> {
    return apiClient<LiveAssessmentItem>(
      `${GW_PREFIX}/instructor/assessments/${encodeURIComponent(assessmentId)}/items`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  /**
   * Instructor/Admin: Lists all learner attempts for a given assessment.
   */
  async listAssessmentAttempts(
    assessmentId: string,
  ): Promise<LiveAssessmentAttempt[]> {
    try {
      const res = await apiClient<LiveAssessmentAttempt[]>(
        `${GW_PREFIX}/instructor/assessments/${encodeURIComponent(assessmentId)}/attempts`,
      );
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  },

  /**
   * Instructor: Publishes a draft assessment so enrolled learners can attempt it.
   */
  async publishAssessment(
    assessmentId: string,
  ): Promise<LiveAssessmentSummary> {
    return apiClient<LiveAssessmentSummary>(
      `${GW_PREFIX}/instructor/assessments/${encodeURIComponent(assessmentId)}/publish`,
      { method: "POST", body: JSON.stringify({}) },
    );
  },
};
