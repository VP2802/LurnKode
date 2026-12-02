/**
 * @file lib/api/assessments.ts
 * @description Client adapter connecting LurnKode Web UI (M5) with the M3 Assessment Microservice (port 4003).
 */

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
    starterCode: string;
    limits: { cpu: number; memoryMb: number; timeoutMs: number };
    sampleTestCases: Array<{ id: string; input: string; expectedOutput: string }>;
  };
}

export interface LiveAssessmentAttempt {
  id: string;
  assessmentId: string;
  userId: string;
  status: "in_progress" | "grading" | "completed" | "abandoned";
  score: number;
  maxScore: number;
  startedAt: string;
  submittedAt?: string | null;
  completedAt?: string | null;
}

export interface StartAttemptResponse {
  attempt: LiveAssessmentAttempt;
  items: LiveAssessmentItem[];
}

export interface SubmitMcqResponse {
  attemptId: string;
  itemId: string;
  selectedOptionIds: string[];
  score: number;
  maxScore: number;
  status: "correct" | "incorrect";
}

export interface SubmitCodeResponse {
  id: string;
  attemptId: string;
  itemId: string;
  language: string;
  sourceCode: string;
  status: "queued" | "grading" | "completed" | "failed";
  score: number;
  maxScore: number;
  finalStatus?: string;
}

const DEFAULT_ASSESSMENT_API_URL = "http://localhost:4003";

export function getAssessmentApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return (
      process.env.INTERNAL_ASSESSMENT_API_URL?.replace(/\/+$/, "") ||
      process.env.NEXT_PUBLIC_ASSESSMENT_API_URL?.replace(/\/+$/, "") ||
      DEFAULT_ASSESSMENT_API_URL
    );
  }
  return (
    process.env.NEXT_PUBLIC_ASSESSMENT_API_URL?.replace(/\/+$/, "") ||
    DEFAULT_ASSESSMENT_API_URL
  );
}

const DEFAULT_USER = {
  userId: "2452248",
  role: "learner",
  email: "dat.nguyen@example.com",
};

export const assessmentsApi = {
  /**
   * Fetches published assessments for a given course ID.
   */
  async getByCourse(courseId: string) {
    try {
      const base = getAssessmentApiBaseUrl();
      const res = await fetch(`${base}/learner/assessments/course/${encodeURIComponent(courseId)}`, {
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) return null;
      const list = await res.json();
      return Array.isArray(list) && list.length > 0 ? list[0] : null;
    } catch (err) {
      console.warn("[assessmentsApi.getByCourse] Failed to reach M3:", err);
      return null;
    }
  },

  /**
   * Starts a new attempt for a published assessment.
   */
  async startAttempt(
    assessmentId: string,
    user = DEFAULT_USER
  ): Promise<StartAttemptResponse> {
    const base = getAssessmentApiBaseUrl();
    const res = await fetch(`${base}/learner/assessments/${encodeURIComponent(assessmentId)}/attempts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user.userId,
        "x-user-role": user.role,
        "x-user-email": user.email,
      },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    return res.json();
  },

  /**
   * Submits an answer for an MCQ question and gets instant grading.
   */
  async submitMcq(
    attemptId: string,
    itemId: string,
    selectedOptionIds: string[],
    user = DEFAULT_USER
  ): Promise<SubmitMcqResponse> {
    const base = getAssessmentApiBaseUrl();
    const res = await fetch(`${base}/learner/attempts/${encodeURIComponent(attemptId)}/answers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user.userId,
        "x-user-role": user.role,
        "x-user-email": user.email,
      },
      body: JSON.stringify({ itemId, selectedOptionIds }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    return res.json();
  },

  /**
   * Submits code for asynchronous grading by the Judge worker.
   */
  async submitCode(
    attemptId: string,
    itemId: string,
    language: string,
    sourceCode: string,
    user = DEFAULT_USER
  ): Promise<SubmitCodeResponse> {
    const base = getAssessmentApiBaseUrl();
    const res = await fetch(`${base}/learner/attempts/${encodeURIComponent(attemptId)}/code-submissions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user.userId,
        "x-user-role": user.role,
        "x-user-email": user.email,
      },
      body: JSON.stringify({ itemId, language, sourceCode }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    return res.json();
  },

  /**
   * Finishes an attempt and computes the final score.
   */
  async finishAttempt(
    attemptId: string,
    user = DEFAULT_USER
  ): Promise<LiveAssessmentAttempt> {
    const base = getAssessmentApiBaseUrl();
    const res = await fetch(`${base}/learner/attempts/${encodeURIComponent(attemptId)}/finish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-user-id": user.userId,
        "x-user-role": user.role,
        "x-user-email": user.email,
      },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    return res.json();
  },
};
