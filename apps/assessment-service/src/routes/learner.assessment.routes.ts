/**
 * @file routes/learner.assessment.routes.ts
 * @description HTTP route controllers for learner attempt, answer, and submission endpoints.
 *
 * Microservice Gateway Context:
 * - Learner identity: an M1 access token (Authorization: Bearer), or trusted X-User-Id / X-User-Role headers.
 * - Missing/invalid identity is rejected; there is no development-user fallback.
 */

import { Elysia } from "elysia";
import { attemptService as defaultAttemptService, type AttemptService } from "../services/attempt.service";
import { assessmentService as defaultAssessmentService, type AssessmentService } from "../services/assessment.service";
import { precheckService as defaultPrecheckService, type PrecheckService } from "../services/precheck.service";
import { submitMcqAnswerSchema, submitCodeSchema } from "../schemas/assessment.zod";
import { mapItemForLearner } from "../mappers/assessment.mapper";
import { requireRole } from "../middlewares/auth.middleware";
import { handleRouteError } from "../middlewares/error.middleware";

const LEARNER_ROLES = ["learner", "student"] as const;

export function createLearnerRoutes(
  assessments: AssessmentService = defaultAssessmentService,
  attempts: AttemptService = defaultAttemptService,
  prechecks: PrecheckService = defaultPrecheckService
) {
  return new Elysia({ prefix: "/learner" })
    .get("/assessments/course/:courseId", async ({ params: { courseId } }) => {
      return await assessments.listAssessmentsByCourse(courseId);
    })
    .get("/assessments/:id", async ({ params: { id }, set }) => {
      const assessment = await assessments.getAssessment(id);
      if (!assessment) {
        set.status = 404;
        return { error: "Assessment not found" };
      }
      const items = await assessments.listItems(id);
      return { ...assessment, items: items.map(mapItemForLearner) };
    })
    .get("/assessments/:id/active-attempt", async ({ params: { id }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);
        return await attempts.getActiveAttempt(id, user.userId);
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .get("/assessments/:id/attempts", async ({ params: { id }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);
        return await attempts.listLearnerAttempts(id, user.userId);
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .get("/attempts/:attemptId", async ({ params: { attemptId }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);
        return await attempts.getAttempt(attemptId, user.userId);
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .post("/assessments/:id/attempts", async ({ params: { id }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);

        const result = await attempts.startAttempt(id, user.userId, {
          correlationId: user.correlationId,
          accessToken: user.accessToken,
        });
        set.status = 201;
        return result;
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .post("/attempts/:attemptId/answers", async ({ params: { attemptId }, headers, body, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);

        const parsed = submitMcqAnswerSchema.safeParse(body);
        if (!parsed.success) {
          set.status = 400;
          return { error: "Validation Error", details: parsed.error.format() };
        }

        return await attempts.submitMcqAnswer(
          attemptId,
          user.userId,
          parsed.data.itemId,
          parsed.data.selectedOptionIds
        );
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .post("/attempts/:attemptId/code-submissions", async ({ params: { attemptId }, headers, body, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);

        const parsed = submitCodeSchema.safeParse(body);
        if (!parsed.success) {
          set.status = 400;
          return { error: "Validation Error", details: parsed.error.format() };
        }

        const submission = await attempts.submitCode(
          attemptId,
          user.userId,
          parsed.data.itemId,
          parsed.data.language,
          parsed.data.sourceCode,
          user.correlationId
        );
        set.status = 202; // Accepted for async grading
        return submission;
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .post("/attempts/:attemptId/precheck", async ({ params: { attemptId }, headers, body, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);

        const parsed = submitCodeSchema.safeParse(body);
        if (!parsed.success) {
          set.status = 400;
          return { error: "Validation Error", details: parsed.error.format() };
        }

        const result = await prechecks.startPrecheck(
          attemptId,
          user.userId,
          parsed.data.itemId,
          parsed.data.language,
          parsed.data.sourceCode,
          user.correlationId
        );
        set.status = 202;
        return result;
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .get("/attempts/:attemptId/precheck/:precheckId", async ({ params: { attemptId, precheckId }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);
        return prechecks.getPrecheck(attemptId, user.userId, precheckId);
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    })
    .post("/attempts/:attemptId/finish", async ({ params: { attemptId }, headers, set }) => {
      try {
        const user = await requireRole(headers, LEARNER_ROLES);

        return await attempts.finishAttempt(attemptId, user.userId);
      } catch (err: unknown) {
        return handleRouteError(err, set);
      }
    });
}

export const learnerRoutes = createLearnerRoutes();
