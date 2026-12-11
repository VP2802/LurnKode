import { apiClient, apiClientWithMeta } from "./client";
import {
  ApiMeta,
  BackendAssessmentSubmission,
  BackendCodeSubmission,
  BackendCodingAssignment,
  BackendCodingTestCase,
  BackendJudgeJob,
  BackendLessonQuiz,
  BackendQuizAttempt,
  BackendQuizQuestion,
  CreateCodingAssignmentPayload,
  CreateCodingTestCasePayload,
  CreateQuizQuestionPayload,
  GradeSubmissionPayload,
  ListSubmissionsQuery,
  SubmitCodePayload,
  SubmitQuizPayload,
  UpdateCodingAssignmentPayload,
  UpdateCodingTestCasePayload,
  UpdateQuizQuestionPayload,
} from "./types";

/**
 * M3 (Assessment / MCQ) & M6 (Code Judge / Docker Sandbox) API client
 */
export const assessmentsApi = {
  // -----------------------------------------------------------
  // MCQ Quiz (Learner & Instructor)
  // -----------------------------------------------------------
  getLessonQuiz(lessonId: string): Promise<BackendLessonQuiz> {
    return apiClient<BackendLessonQuiz>(`/api/v1/lessons/${lessonId}/quiz`);
  },

  listQuizQuestions(lessonId: string): Promise<BackendQuizQuestion[]> {
    return apiClient<BackendQuizQuestion[]>(
      `/api/v1/lessons/${lessonId}/quiz/questions`
    );
  },

  createQuizQuestion(
    lessonId: string,
    payload: CreateQuizQuestionPayload
  ): Promise<BackendQuizQuestion> {
    return apiClient<BackendQuizQuestion>(
      `/api/v1/lessons/${lessonId}/quiz/questions`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  updateQuizQuestion(
    questionId: string,
    payload: UpdateQuizQuestionPayload
  ): Promise<BackendQuizQuestion> {
    return apiClient<BackendQuizQuestion>(
      `/api/v1/quiz/questions/${questionId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  deleteQuizQuestion(questionId: string): Promise<void> {
    return apiClient<void>(`/api/v1/quiz/questions/${questionId}`, {
      method: "DELETE",
    });
  },

  submitQuizAttempt(
    lessonId: string,
    payload: SubmitQuizPayload
  ): Promise<BackendQuizAttempt> {
    return apiClient<BackendQuizAttempt>(
      `/api/v1/lessons/${lessonId}/quiz/attempts`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  listMyQuizAttempts(lessonId: string): Promise<BackendQuizAttempt[]> {
    return apiClient<BackendQuizAttempt[]>(
      `/api/v1/lessons/${lessonId}/quiz/attempts/me`
    );
  },

  // -----------------------------------------------------------
  // Coding Assignment & Test Cases (Learner & Instructor)
  // -----------------------------------------------------------
  getLessonCodingAssignment(
    lessonId: string
  ): Promise<BackendCodingAssignment | null> {
    return apiClient<BackendCodingAssignment | null>(
      `/api/v1/lessons/${lessonId}/coding-assignment`
    );
  },

  getCodingAssignmentById(
    assignmentId: string
  ): Promise<BackendCodingAssignment> {
    return apiClient<BackendCodingAssignment>(
      `/api/v1/coding-assignments/${assignmentId}`
    );
  },

  createCodingAssignment(
    lessonId: string,
    payload: CreateCodingAssignmentPayload
  ): Promise<BackendCodingAssignment> {
    return apiClient<BackendCodingAssignment>(
      `/api/v1/lessons/${lessonId}/coding-assignments`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  updateCodingAssignment(
    assignmentId: string,
    payload: UpdateCodingAssignmentPayload
  ): Promise<BackendCodingAssignment> {
    return apiClient<BackendCodingAssignment>(
      `/api/v1/coding-assignments/${assignmentId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  deleteCodingAssignment(assignmentId: string): Promise<void> {
    return apiClient<void>(`/api/v1/coding-assignments/${assignmentId}`, {
      method: "DELETE",
    });
  },

  createTestCase(
    assignmentId: string,
    payload: CreateCodingTestCasePayload
  ): Promise<BackendCodingTestCase> {
    return apiClient<BackendCodingTestCase>(
      `/api/v1/coding-assignments/${assignmentId}/test-cases`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  updateTestCase(
    testCaseId: string,
    payload: UpdateCodingTestCasePayload
  ): Promise<BackendCodingTestCase> {
    return apiClient<BackendCodingTestCase>(
      `/api/v1/coding-test-cases/${testCaseId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  deleteTestCase(testCaseId: string): Promise<void> {
    return apiClient<void>(`/api/v1/coding-test-cases/${testCaseId}`, {
      method: "DELETE",
    });
  },

  // -----------------------------------------------------------
  // Code Execution & Redis Judge Queue (Docker Sandbox)
  // -----------------------------------------------------------
  submitCode(
    assignmentId: string,
    payload: SubmitCodePayload
  ): Promise<BackendCodeSubmission> {
    return apiClient<BackendCodeSubmission>(
      `/api/v1/coding-assignments/${assignmentId}/submissions`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  runSampleCode(
    assignmentId: string,
    payload: SubmitCodePayload
  ): Promise<BackendJudgeJob> {
    return apiClient<BackendJudgeJob>(
      `/api/v1/coding-assignments/${assignmentId}/run`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  getJudgeJobStatus(jobId: string): Promise<BackendJudgeJob> {
    return apiClient<BackendJudgeJob>(`/api/v1/judge/jobs/${jobId}`);
  },

  getCodeSubmissionById(
    submissionId: string
  ): Promise<BackendCodeSubmission> {
    return apiClient<BackendCodeSubmission>(
      `/api/v1/code-submissions/${submissionId}`
    );
  },

  listMyCodeSubmissions(
    assignmentId: string
  ): Promise<BackendCodeSubmission[]> {
    return apiClient<BackendCodeSubmission[]>(
      `/api/v1/coding-assignments/${assignmentId}/submissions/me`
    );
  },

  // -----------------------------------------------------------
  // Instructor Submissions & Grading Management
  // -----------------------------------------------------------
  listCourseSubmissions(
    courseId: string,
    query?: ListSubmissionsQuery
  ): Promise<{ data: BackendAssessmentSubmission[]; meta?: ApiMeta }> {
    return apiClientWithMeta<BackendAssessmentSubmission[]>(
      `/api/v1/courses/${courseId}/submissions`,
      {
        query: query as Record<
          string,
          string | number | boolean | undefined | null
        >,
      }
    );
  },

  listLessonSubmissions(
    lessonId: string,
    query?: ListSubmissionsQuery
  ): Promise<{ data: BackendAssessmentSubmission[]; meta?: ApiMeta }> {
    return apiClientWithMeta<BackendAssessmentSubmission[]>(
      `/api/v1/lessons/${lessonId}/submissions`,
      {
        query: query as Record<
          string,
          string | number | boolean | undefined | null
        >,
      }
    );
  },

  gradeSubmission(
    submissionId: string,
    payload: GradeSubmissionPayload
  ): Promise<BackendAssessmentSubmission> {
    return apiClient<BackendAssessmentSubmission>(
      `/api/v1/submissions/${submissionId}/grade`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },
};
