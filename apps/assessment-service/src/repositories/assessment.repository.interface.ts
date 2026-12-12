/**
 * @file repositories/assessment.repository.interface.ts
 * @description Storage-agnostic repository contract for the M3 Assessment Service.
 * Implemented by DrizzleAssessmentRepository (PostgreSQL) and InMemoryAssessmentRepository (tests).
 */

import type {
  Assessment,
  AssessmentItem,
  Attempt,
  Answer,
  CodeSubmission,
  JudgeVerdict,
  ManualAssignmentSubmission,
  TestResult,
} from "../schemas/assessment.types";

export interface RecordJudgeResultInput {
  submissionId: string;
  status: "judged" | "failed";
  finalStatus?: JudgeVerdict | null;
  score?: number;
  maxScore?: number;
  executionMs?: number;
  memoryKb?: number;
  errorMessage?: string | null;
  compileMessage?: string | null;
  testResults?: Array<Omit<TestResult, "id" | "codeSubmissionId">>;
}

export interface RecordJudgeResultOutcome {
  submission: CodeSubmission;
  /** True when this call transitioned the submission; false on an idempotent replay. */
  applied: boolean;
}

export interface CompleteAttemptOutcome {
  attempt: Attempt;
  /** True when this call transitioned the attempt to completed; false if already completed. */
  transitioned: boolean;
}

export interface IAssessmentRepository {
  createAssessment(
    data: Omit<Assessment, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<Assessment>;
  findAssessmentById(id: string): Promise<Assessment | null>;
  listAssessmentsByCourse(courseId: string): Promise<Assessment[]>;
  updateAssessment(id: string, patch: Partial<Assessment>): Promise<Assessment | null>;

  createItem(
    data: Omit<AssessmentItem, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<AssessmentItem>;
  findItemById(id: string): Promise<AssessmentItem | null>;
  listItemsByAssessmentId(assessmentId: string): Promise<AssessmentItem[]>;

  findActiveAttempt(assessmentId: string, userId: string): Promise<Attempt | null>;
  countAttempts(assessmentId: string, userId: string): Promise<number>;
  listAttemptsByAssessment(assessmentId: string, userId?: string): Promise<Attempt[]>;
  createAttempt(data: Omit<Attempt, "id" | "startedAt">): Promise<Attempt>;
  findAttemptById(id: string): Promise<Attempt | null>;
  updateAttempt(id: string, patch: Partial<Attempt>): Promise<Attempt | null>;
  completeAttemptAtomically(
    id: string,
    params: { score: number; completedAt: Date }
  ): Promise<CompleteAttemptOutcome | null>;

  upsertAnswer(data: Omit<Answer, "id" | "createdAt">): Promise<Answer>;
  listAnswersByAttemptId(attemptId: string): Promise<Answer[]>;

  createCodeSubmission(
    data: Omit<CodeSubmission, "id" | "createdAt" | "updatedAt">
  ): Promise<CodeSubmission>;
  findCodeSubmissionById(id: string): Promise<CodeSubmission | null>;
  listCodeSubmissionsByAttemptId(attemptId: string): Promise<CodeSubmission[]>;
  updateCodeSubmission(
    id: string,
    patch: Partial<CodeSubmission>
  ): Promise<CodeSubmission | null>;
  recordJudgeResult(params: RecordJudgeResultInput): Promise<RecordJudgeResultOutcome | null>;

  insertTestResults(
    submissionId: string,
    results: Array<Omit<TestResult, "id" | "codeSubmissionId">>
  ): Promise<TestResult[]>;
  findTestResultsBySubmissionId(submissionId: string): Promise<TestResult[]>;

  createManualSubmission(
    data: Omit<ManualAssignmentSubmission, "id" | "attemptNumber" | "submittedAt">
  ): Promise<ManualAssignmentSubmission>;
  findManualSubmissionById(id: string): Promise<ManualAssignmentSubmission | null>;
  listManualSubmissionsForLearner(
    lessonId: string,
    learnerId: string
  ): Promise<ManualAssignmentSubmission[]>;
  listManualSubmissionsByCourse(courseId: string): Promise<ManualAssignmentSubmission[]>;
  updateManualSubmission(
    id: string,
    patch: Partial<Omit<ManualAssignmentSubmission, "id" | "courseId" | "lessonId" | "learnerId">>
  ): Promise<ManualAssignmentSubmission | null>;
}
