/**
 * @file services/manual-submission.service.ts
 * @description Manual (instructor-graded) assignment submissions.
 *
 * These answers are text and/or an attached file that the course instructor
 * grades by hand. They are stored only; M3 never executes them and never sends
 * them to the M6 judge.
 */

import { courseClient, CourseServiceClient, type EnrollmentCheckResult } from "../clients/course.client";
import { ServiceError } from "../middlewares/error.middleware";
import type { UserContext } from "../middlewares/auth.middleware";
import { assessmentRepository, type AssessmentRepository } from "../repositories/assessment.repository";
import type { ManualAssignmentSubmission } from "../schemas/assessment.types";
import type { GradeManualSubmissionInput, SubmitManualAssignmentInput } from "../schemas/assessment.zod";
import { assessmentService, AssessmentService } from "./assessment.service";

export const MAX_MANUAL_FILE_BYTES = 1024 * 1024; // 1 MB
export const DEFAULT_MANUAL_MAX_SCORE = 100;

/** Decoded byte length of a base64 data URL, or null when it is not one. */
export function dataUrlByteLength(dataUrl: string): number | null {
  const match = /^data:[^;,]*(?:;[^;,]*)*;base64,([A-Za-z0-9+/]*={0,2})$/.exec(dataUrl);
  if (!match) return null;
  const b64 = match[1] ?? "";
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

/** List view: the attached file body is left out to keep responses small. */
export type ManualSubmissionSummary = Omit<ManualAssignmentSubmission, "fileContent"> & {
  hasFile: boolean;
};

export function toSummary(submission: ManualAssignmentSubmission): ManualSubmissionSummary {
  const { fileContent, ...rest } = submission;
  return { ...rest, hasFile: Boolean(fileContent) };
}

export class ManualSubmissionService {
  constructor(
    private repo: AssessmentRepository = assessmentRepository,
    private m2Client: CourseServiceClient = courseClient,
    private assessments: AssessmentService = assessmentService
  ) {}

  private async assertEnrolled(courseId: string, user: UserContext): Promise<void> {
    let enrollment: EnrollmentCheckResult;
    try {
      enrollment = await this.m2Client.checkEnrollment(courseId, user.userId, {
        accessToken: user.accessToken,
        correlationId: user.correlationId,
      });
    } catch (err: unknown) {
      throw new ServiceError(
        503,
        "M2_UNAVAILABLE",
        "Course enrollment could not be verified; please retry shortly",
        err instanceof Error ? err.message : undefined
      );
    }
    if (!enrollment.enrolled) {
      throw new ServiceError(403, "NOT_ENROLLED", "You must be enrolled in this course to submit an assignment");
    }
  }

  async submit(
    lessonId: string,
    input: SubmitManualAssignmentInput,
    user: UserContext
  ): Promise<ManualSubmissionSummary> {
    const textAnswer = input.textAnswer?.trim() ? input.textAnswer.trim() : null;
    const fileContent = input.fileContent ?? null;

    if (!textAnswer && !fileContent) {
      throw new ServiceError(400, "EMPTY_SUBMISSION", "Provide a text answer or attach a file");
    }

    let fileSize: number | null = null;
    if (fileContent) {
      fileSize = dataUrlByteLength(fileContent);
      if (fileSize === null) {
        throw new ServiceError(400, "INVALID_FILE", "Attached file must be a base64 data URL");
      }
      if (fileSize > MAX_MANUAL_FILE_BYTES) {
        throw new ServiceError(413, "FILE_TOO_LARGE", "Attached file must be 1 MB or smaller");
      }
      if (!input.fileName?.trim()) {
        throw new ServiceError(400, "INVALID_FILE", "Attached file must have a file name");
      }
    }

    await this.assertEnrolled(input.courseId, user);

    const created = await this.repo.createManualSubmission({
      courseId: input.courseId,
      lessonId,
      learnerId: user.userId,
      textAnswer,
      fileName: fileContent ? input.fileName!.trim() : null,
      fileSize,
      fileContent,
      status: "pending",
      score: null,
      maxScore: DEFAULT_MANUAL_MAX_SCORE,
      feedback: null,
      gradedBy: null,
      gradedAt: null,
    });
    return toSummary(created);
  }

  /** The caller's own submission history for a lesson (newest first). */
  async listMine(lessonId: string, user: UserContext): Promise<ManualSubmissionSummary[]> {
    const rows = await this.repo.listManualSubmissionsForLearner(lessonId, user.userId);
    return rows.map(toSummary);
  }

  async listForCourse(courseId: string, user: UserContext): Promise<ManualSubmissionSummary[]> {
    await this.assessments.assertCanManageCourse(courseId, user);
    const rows = await this.repo.listManualSubmissionsByCourse(courseId);
    return rows.map(toSummary);
  }

  /** Full submission including the attached file: the owning learner or a course manager. */
  async getOne(submissionId: string, user: UserContext): Promise<ManualAssignmentSubmission> {
    const submission = await this.repo.findManualSubmissionById(submissionId);
    if (!submission) {
      throw new ServiceError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
    }
    if (submission.learnerId === user.userId) return submission;
    if (user.role !== "instructor" && user.role !== "admin") {
      // Do not reveal whether another learner's submission exists.
      throw new ServiceError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
    }
    await this.assessments.assertCanManageCourse(submission.courseId, user);
    return submission;
  }

  async grade(
    submissionId: string,
    input: GradeManualSubmissionInput,
    user: UserContext
  ): Promise<ManualSubmissionSummary> {
    const submission = await this.repo.findManualSubmissionById(submissionId);
    if (!submission) {
      throw new ServiceError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
    }
    await this.assessments.assertCanManageCourse(submission.courseId, user);

    const maxScore = input.maxScore ?? submission.maxScore;
    if (input.score > maxScore) {
      throw new ServiceError(400, "SCORE_OUT_OF_RANGE", `Score must be between 0 and ${maxScore}`);
    }

    const updated = await this.repo.updateManualSubmission(submissionId, {
      status: "graded",
      score: input.score,
      maxScore,
      feedback: input.feedback?.trim() ? input.feedback.trim() : null,
      gradedBy: user.userId,
      gradedAt: new Date(),
    });
    return toSummary(updated!);
  }
}

export const manualSubmissionService = new ManualSubmissionService();
