/**
 * @file routes/manual-submission.routes.ts
 * @description HTTP routes for manual (instructor-graded) assignment submissions.
 * Preserves multi-attempt history per (lessonId, learnerId) and never invokes M6 sandbox.
 */

import { Elysia } from "elysia";
import { requireRole } from "../middlewares/auth.middleware";
import { handleRouteError } from "../middlewares/error.middleware";
import {
  gradeManualSubmissionSchema,
  submitManualAssignmentSchema,
} from "../schemas/assessment.zod";
import { manualSubmissionService } from "../services/manual-submission.service";

const LEARNER_ROLES = ["learner", "student", "instructor", "admin"] as const;
const INSTRUCTOR_ROLES = ["instructor", "admin"] as const;

export const manualSubmissionRoutes = new Elysia({ prefix: "/manual-submissions" })
  .post("/lessons/:lessonId", async ({ params: { lessonId }, headers, body, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const parsed = submitManualAssignmentSchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: "Validation Error", details: parsed.error.format() };
      }
      const created = await manualSubmissionService.submit(lessonId, parsed.data, user);
      set.status = 201;
      return { success: true, data: created };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })
  .get("/lessons/:lessonId/me", async ({ params: { lessonId }, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const rows = await manualSubmissionService.listMine(lessonId, user);
      return { success: true, data: rows };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })
  .get("/courses/:courseId", async ({ params: { courseId }, headers, set }) => {
    try {
      const user = await requireRole(headers, INSTRUCTOR_ROLES);
      const rows = await manualSubmissionService.listForCourse(courseId, user);
      return { success: true, data: rows };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })
  .get("/:submissionId", async ({ params: { submissionId }, headers, set }) => {
    try {
      const user = await requireRole(headers, LEARNER_ROLES);
      const row = await manualSubmissionService.getOne(submissionId, user);
      return { success: true, data: row };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  })
  .patch("/:submissionId/grade", async ({ params: { submissionId }, headers, body, set }) => {
    try {
      const user = await requireRole(headers, INSTRUCTOR_ROLES);
      const parsed = gradeManualSubmissionSchema.safeParse(body);
      if (!parsed.success) {
        set.status = 400;
        return { error: "Validation Error", details: parsed.error.format() };
      }
      const updated = await manualSubmissionService.grade(submissionId, parsed.data, user);
      return { success: true, data: updated };
    } catch (err: unknown) {
      return handleRouteError(err, set);
    }
  });
