/**
 * @file src/app.ts
 * @description Elysia application assembly for M3 Assessment Microservice.
 *
 * Kept separate from `index.ts` so integration tests can exercise the HTTP
 * surface via `app.handle()` without binding a port.
 */

import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { ServiceError } from "./middlewares/error.middleware";
import { createHealthRoutes, type HealthRoutesOptions } from "./routes/health.routes";
import { createInstructorRoutes } from "./routes/instructor.assessment.routes";
import { createLearnerRoutes } from "./routes/learner.assessment.routes";
import { createInternalJudgeRoutes } from "./routes/internal.judge.routes";
import { lessonAssessmentRoutes } from "./routes/lesson.assessment.routes";
import { manualSubmissionRoutes } from "./routes/manual-submission.routes";
import type { AssessmentService } from "./services/assessment.service";
import type { AttemptService } from "./services/attempt.service";
import type { CallbackService } from "./services/callback.service";

export interface CreateAppOptions {
  assessmentService?: AssessmentService;
  attemptService?: AttemptService;
  callbackService?: CallbackService;
  health?: HealthRoutesOptions;
}

export function createApp(options: CreateAppOptions = {}) {
  return new Elysia()
    .use(cors())
    .use(createHealthRoutes(options.health))
    .use(createInstructorRoutes(options.assessmentService, options.attemptService))
    .use(createLearnerRoutes(options.assessmentService, options.attemptService))
    .use(manualSubmissionRoutes)
    .use(lessonAssessmentRoutes)
    .use(createInternalJudgeRoutes(options.callbackService))
    .get("/", () => ({
      name: "LurnKode Assessment Microservice (M3)",
      version: "1.0.0",
      health: "/health/live",
      ready: "/health/ready",
    }))
    .onError(({ error, code, set }) => {
      if (error instanceof ServiceError) {
        set.status = error.statusCode;
        return { error: error.message };
      }

      if (code === "NOT_FOUND") {
        set.status = 404;
        return { error: "Not Found" };
      }

      if (code === "PARSE" || code === "VALIDATION") {
        set.status = 400;
        return { error: "Invalid request" };
      }

      console.error("[Unhandled application error]", error);
      set.status = 500;
      return { error: "Internal server error" };
    });
}

export const app = createApp();
export type App = typeof app;
export default app;
