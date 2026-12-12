/**
 * @file repositories/assessment.repository.ts
 * @description Repository exports and runtime storage selection (PostgreSQL via Drizzle vs In-Memory).
 *
 * - Development / Production: uses DrizzleAssessmentRepository backed by PostgreSQL.
 * - Tests (NODE_ENV=test, default): uses InMemoryAssessmentRepository for fast offline unit tests.
 */

import { env, type StorageBackend } from "../config/env";
import type { IAssessmentRepository } from "./assessment.repository.interface";
import { DrizzleAssessmentRepository } from "./drizzle.assessment.repository";
import { InMemoryAssessmentRepository } from "./in-memory.assessment.repository";

export type {
  CompleteAttemptOutcome,
  IAssessmentRepository,
  RecordJudgeResultInput,
  RecordJudgeResultOutcome,
} from "./assessment.repository.interface";
export { DrizzleAssessmentRepository } from "./drizzle.assessment.repository";
export { InMemoryAssessmentRepository } from "./in-memory.assessment.repository";

/** Backward-compatible type alias for services and tests. */
export type AssessmentRepository = IAssessmentRepository;

export function createAssessmentRepository(
  storage: StorageBackend = env.ASSESSMENT_STORAGE
): IAssessmentRepository {
  return storage === "postgres"
    ? new DrizzleAssessmentRepository()
    : new InMemoryAssessmentRepository();
}

export const assessmentRepository: IAssessmentRepository = createAssessmentRepository();
