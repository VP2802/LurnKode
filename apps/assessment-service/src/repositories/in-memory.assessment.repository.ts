/**
 * @file repositories/in-memory.assessment.repository.ts
 * @description Fast in-memory Assessment Repository for unit and offline contract tests.
 */

import type {
  Assessment,
  AssessmentItem,
  Attempt,
  Answer,
  CodeSubmission,
  ManualAssignmentSubmission,
  TestResult,
} from "../schemas/assessment.types";
import type {
  CompleteAttemptOutcome,
  IAssessmentRepository,
  RecordJudgeResultInput,
  RecordJudgeResultOutcome,
} from "./assessment.repository.interface";

const DEMO_COURSE_UUIDS = [
  "5ab8a10c-1b24-4bf3-9b73-af62b10c7b83",
  "c4b184f4-5df6-48b2-b5e2-2a7e7be28f11",
] as const;

export class InMemoryAssessmentRepository implements IAssessmentRepository {
  private assessments = new Map<string, Assessment>();
  private items = new Map<string, AssessmentItem>();
  private attempts = new Map<string, Attempt>();
  private answers = new Map<string, Answer>();
  private codeSubmissions = new Map<string, CodeSubmission>();
  private testResults = new Map<string, TestResult[]>();
  private manualSubmissions = new Map<string, ManualAssignmentSubmission>();

  async createAssessment(
    data: Omit<Assessment, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<Assessment> {
    const id = data.id ?? crypto.randomUUID();
    const assessment: Assessment = {
      ...data,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.assessments.set(id, assessment);
    return assessment;
  }

  async findAssessmentById(id: string): Promise<Assessment | null> {
    return this.assessments.get(id) ?? null;
  }

  async listAssessmentsByCourse(courseId: string): Promise<Assessment[]> {
    const cleanId = courseId.replace(/^c-/, "");
    return Array.from(this.assessments.values()).filter(
      (a) =>
        a.courseId === courseId ||
        a.courseId.replace(/^c-/, "") === cleanId ||
        (cleanId === "dsa" && (DEMO_COURSE_UUIDS as readonly string[]).includes(a.courseId))
    );
  }

  async updateAssessment(id: string, patch: Partial<Assessment>): Promise<Assessment | null> {
    const existing = this.assessments.get(id);
    if (!existing) return null;
    const updated: Assessment = { ...existing, ...patch, updatedAt: new Date() };
    this.assessments.set(id, updated);
    return updated;
  }

  async createItem(
    data: Omit<AssessmentItem, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ): Promise<AssessmentItem> {
    const id = data.id ?? crypto.randomUUID();
    const item: AssessmentItem = {
      ...data,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.items.set(id, item);
    return item;
  }

  async findItemById(id: string): Promise<AssessmentItem | null> {
    return this.items.get(id) ?? null;
  }

  async listItemsByAssessmentId(assessmentId: string): Promise<AssessmentItem[]> {
    return Array.from(this.items.values())
      .filter((i) => i.assessmentId === assessmentId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async findActiveAttempt(assessmentId: string, userId: string): Promise<Attempt | null> {
    return (
      Array.from(this.attempts.values()).find(
        (att) =>
          att.assessmentId === assessmentId &&
          att.userId === userId &&
          (att.status === "in_progress" || att.status === "submitted" || att.status === "grading")
      ) ?? null
    );
  }

  async countAttempts(assessmentId: string, userId: string): Promise<number> {
    return Array.from(this.attempts.values()).filter(
      (att) => att.assessmentId === assessmentId && att.userId === userId
    ).length;
  }

  async listAttemptsByAssessment(assessmentId: string, userId?: string): Promise<Attempt[]> {
    return Array.from(this.attempts.values())
      .filter(
        (att) =>
          att.assessmentId === assessmentId && (userId === undefined || att.userId === userId)
      )
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }

  async createAttempt(data: Omit<Attempt, "id" | "startedAt">): Promise<Attempt> {
    const id = crypto.randomUUID();
    const attempt: Attempt = {
      ...data,
      id,
      startedAt: new Date(),
    };
    this.attempts.set(id, attempt);
    return attempt;
  }

  async findAttemptById(id: string): Promise<Attempt | null> {
    return this.attempts.get(id) ?? null;
  }

  async updateAttempt(id: string, patch: Partial<Attempt>): Promise<Attempt | null> {
    const existing = this.attempts.get(id);
    if (!existing) return null;
    const updated: Attempt = { ...existing, ...patch };
    this.attempts.set(id, updated);
    return updated;
  }

  async completeAttemptAtomically(
    id: string,
    params: { score: number; completedAt: Date }
  ): Promise<CompleteAttemptOutcome | null> {
    const existing = this.attempts.get(id);
    if (!existing) return null;
    if (existing.status !== "submitted" && existing.status !== "grading") {
      return { attempt: existing, transitioned: false };
    }
    const updated: Attempt = {
      ...existing,
      status: "completed",
      score: params.score,
      completedAt: params.completedAt,
    };
    this.attempts.set(id, updated);
    return { attempt: updated, transitioned: true };
  }

  async upsertAnswer(data: Omit<Answer, "id" | "createdAt">): Promise<Answer> {
    const existingKey = `${data.attemptId}_${data.itemId}`;
    const existing = this.answers.get(existingKey);

    const answer: Answer = {
      ...data,
      id: existing ? existing.id : crypto.randomUUID(),
      createdAt: existing ? existing.createdAt : new Date(),
    };
    this.answers.set(existingKey, answer);
    return answer;
  }

  async listAnswersByAttemptId(attemptId: string): Promise<Answer[]> {
    return Array.from(this.answers.values()).filter((a) => a.attemptId === attemptId);
  }

  async createCodeSubmission(
    data: Omit<CodeSubmission, "id" | "createdAt" | "updatedAt">
  ): Promise<CodeSubmission> {
    const id = crypto.randomUUID();
    const submission: CodeSubmission = {
      ...data,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.codeSubmissions.set(id, submission);
    return submission;
  }

  async findCodeSubmissionById(id: string): Promise<CodeSubmission | null> {
    return this.codeSubmissions.get(id) ?? null;
  }

  async listCodeSubmissionsByAttemptId(attemptId: string): Promise<CodeSubmission[]> {
    return Array.from(this.codeSubmissions.values())
      .filter((submission) => submission.attemptId === attemptId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async updateCodeSubmission(
    id: string,
    patch: Partial<CodeSubmission>
  ): Promise<CodeSubmission | null> {
    const existing = this.codeSubmissions.get(id);
    if (!existing) return null;
    const updated: CodeSubmission = { ...existing, ...patch, updatedAt: new Date() };
    this.codeSubmissions.set(id, updated);
    return updated;
  }

  async recordJudgeResult(
    params: RecordJudgeResultInput
  ): Promise<RecordJudgeResultOutcome | null> {
    const existing = this.codeSubmissions.get(params.submissionId);
    if (!existing) return null;

    if (
      existing.status === "judged" ||
      (existing.status === "failed" && params.status === "failed")
    ) {
      return { submission: existing, applied: false };
    }

    if (params.testResults) {
      const saved: TestResult[] = params.testResults.map((r) => ({
        ...r,
        id: crypto.randomUUID(),
        codeSubmissionId: params.submissionId,
      }));
      this.testResults.set(params.submissionId, saved);
    }

    const updated: CodeSubmission = {
      ...existing,
      status: params.status,
      ...(params.finalStatus !== undefined ? { finalStatus: params.finalStatus } : {}),
      ...(params.score !== undefined ? { score: params.score } : {}),
      ...(params.maxScore !== undefined ? { maxScore: params.maxScore } : {}),
      ...(params.executionMs !== undefined ? { executionMs: params.executionMs } : {}),
      ...(params.memoryKb !== undefined ? { memoryKb: params.memoryKb } : {}),
      ...(params.errorMessage !== undefined ? { errorMessage: params.errorMessage } : {}),
      ...(params.compileMessage !== undefined ? { compileMessage: params.compileMessage } : {}),
      updatedAt: new Date(),
    };
    this.codeSubmissions.set(params.submissionId, updated);
    return { submission: updated, applied: true };
  }

  async insertTestResults(
    submissionId: string,
    results: Array<Omit<TestResult, "id" | "codeSubmissionId">>
  ): Promise<TestResult[]> {
    const saved: TestResult[] = results.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      codeSubmissionId: submissionId,
    }));
    this.testResults.set(submissionId, saved);
    return saved;
  }

  async findTestResultsBySubmissionId(submissionId: string): Promise<TestResult[]> {
    return this.testResults.get(submissionId) ?? [];
  }

  async createManualSubmission(
    data: Omit<ManualAssignmentSubmission, "id" | "attemptNumber" | "submittedAt">
  ): Promise<ManualAssignmentSubmission> {
    const previous = await this.listManualSubmissionsForLearner(data.lessonId, data.learnerId);
    const submission: ManualAssignmentSubmission = {
      ...data,
      id: crypto.randomUUID(),
      attemptNumber: previous.reduce((max, s) => Math.max(max, s.attemptNumber), 0) + 1,
      submittedAt: new Date(),
    };
    this.manualSubmissions.set(submission.id, submission);
    return submission;
  }

  async findManualSubmissionById(id: string): Promise<ManualAssignmentSubmission | null> {
    return this.manualSubmissions.get(id) ?? null;
  }

  async listManualSubmissionsForLearner(
    lessonId: string,
    learnerId: string
  ): Promise<ManualAssignmentSubmission[]> {
    return Array.from(this.manualSubmissions.values())
      .filter((s) => s.lessonId === lessonId && s.learnerId === learnerId)
      .sort((a, b) => b.attemptNumber - a.attemptNumber);
  }

  async listManualSubmissionsByCourse(courseId: string): Promise<ManualAssignmentSubmission[]> {
    return Array.from(this.manualSubmissions.values())
      .filter((s) => s.courseId === courseId)
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  }

  async updateManualSubmission(
    id: string,
    patch: Partial<Omit<ManualAssignmentSubmission, "id" | "courseId" | "lessonId" | "learnerId">>
  ): Promise<ManualAssignmentSubmission | null> {
    const existing = this.manualSubmissions.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch };
    this.manualSubmissions.set(id, updated);
    return updated;
  }
}
