import { apiClient } from "./client";

export interface ManualSubmissionSummary {
  id: string;
  courseId: string;
  lessonId: string;
  learnerId: string;
  attemptNumber: number;
  textAnswer: string | null;
  fileName: string | null;
  fileSize: number | null;
  hasFile: boolean;
  status: "pending" | "graded";
  score: number | null;
  maxScore: number;
  feedback: string | null;
  gradedBy: string | null;
  gradedAt: string | null;
  submittedAt: string;
}

export interface ManualSubmissionDetail extends Omit<ManualSubmissionSummary, "hasFile"> {
  fileContent: string | null;
}

export interface SubmitManualAssignmentPayload {
  courseId: string;
  textAnswer?: string | null;
  fileName?: string | null;
  fileContent?: string | null;
}

export interface GradeManualSubmissionPayload {
  score: number;
  maxScore?: number;
  feedback?: string | null;
}

export const assignmentsApi = {
  async submitLessonAssignment(
    lessonId: string,
    payload: SubmitManualAssignmentPayload,
  ): Promise<ManualSubmissionSummary> {
    return apiClient<ManualSubmissionSummary>(
      `/api/v1/assessments/manual-submissions/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },

  async listMyLessonSubmissions(lessonId: string): Promise<ManualSubmissionSummary[]> {
    const res = await apiClient<ManualSubmissionSummary[]>(
      `/api/v1/assessments/manual-submissions/lessons/${encodeURIComponent(lessonId)}/me`,
    );
    return Array.isArray(res) ? res : [];
  },

  async listCourseSubmissions(courseId: string): Promise<ManualSubmissionSummary[]> {
    const res = await apiClient<ManualSubmissionSummary[]>(
      `/api/v1/assessments/manual-submissions/courses/${encodeURIComponent(courseId)}`,
    );
    return Array.isArray(res) ? res : [];
  },

  async getSubmissionDetail(submissionId: string): Promise<ManualSubmissionDetail> {
    return apiClient<ManualSubmissionDetail>(
      `/api/v1/assessments/manual-submissions/${encodeURIComponent(submissionId)}`,
    );
  },

  async gradeSubmission(
    submissionId: string,
    payload: GradeManualSubmissionPayload,
  ): Promise<ManualSubmissionSummary> {
    return apiClient<ManualSubmissionSummary>(
      `/api/v1/assessments/manual-submissions/${encodeURIComponent(submissionId)}/grade`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    );
  },
};
