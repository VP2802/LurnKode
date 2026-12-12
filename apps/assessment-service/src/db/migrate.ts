/**
 * @file db/migrate.ts
 * @description Runs Drizzle SQL migrations against PostgreSQL with startup retry
 * and an advisory lock so concurrent replicas/restarts migrate safely.
 */

import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { env } from "../config/env";
import { normalizeDatabaseUrl } from "./index";

const MIGRATION_ADVISORY_LOCK_ID = 3030303;
const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

export interface RunMigrationsOptions {
  retries?: number;
  retryDelayMs?: number;
  migrationsFolder?: string;
}

export async function runMigrations(
  databaseUrl: string = env.DATABASE_URL,
  options: RunMigrationsOptions = {}
): Promise<void> {
  const retries = options.retries ?? 30;
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const migrationsFolder = options.migrationsFolder ?? MIGRATIONS_FOLDER;
  const normalizedUrl = normalizeDatabaseUrl(databaseUrl);

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const migrationClient = postgres(normalizedUrl, {
      max: 1,
      connect_timeout: 5,
      onnotice: () => {},
    });

    try {
      await migrationClient`SELECT 1`;
      await migrationClient`SELECT pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`;
      try {
        const db = drizzle(migrationClient);
        await migrate(db, { migrationsFolder });
        // Idempotently ensure newer per-testcase I/O, compile_message, lesson_id, and manual assignment tables exist
        await migrationClient`ALTER TABLE assessments ADD COLUMN IF NOT EXISTS lesson_id varchar(255)`;
        await migrationClient`CREATE INDEX IF NOT EXISTS assessments_lesson_id_idx ON assessments (lesson_id)`;
        await migrationClient`ALTER TABLE code_submissions ADD COLUMN IF NOT EXISTS compile_message TEXT`;
        await migrationClient`ALTER TABLE test_results ADD COLUMN IF NOT EXISTS input TEXT`;
        await migrationClient`ALTER TABLE test_results ADD COLUMN IF NOT EXISTS expected_output TEXT`;
        await migrationClient`ALTER TABLE test_results ADD COLUMN IF NOT EXISTS actual_output TEXT`;
        await migrationClient`
          CREATE TABLE IF NOT EXISTS manual_assignment_submissions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            course_id uuid NOT NULL,
            lesson_id uuid NOT NULL,
            learner_id uuid NOT NULL,
            attempt_number integer NOT NULL,
            text_answer text,
            file_name varchar(255),
            file_size integer,
            file_content text,
            status varchar(32) NOT NULL DEFAULT 'pending',
            score double precision,
            max_score double precision NOT NULL DEFAULT 100,
            feedback text,
            graded_by uuid,
            graded_at timestamp with time zone,
            submitted_at timestamp with time zone NOT NULL DEFAULT now()
          )
        `;
        await migrationClient`CREATE INDEX IF NOT EXISTS manual_submissions_lesson_learner_idx ON manual_assignment_submissions (lesson_id, learner_id)`;
        await migrationClient`CREATE INDEX IF NOT EXISTS manual_submissions_course_idx ON manual_assignment_submissions (course_id)`;
      } finally {
        await migrationClient`SELECT pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`.catch(() => {});
      }
      await migrationClient.end({ timeout: 5 });
      return;
    } catch (err: unknown) {
      lastError = err;
      await migrationClient.end({ timeout: 1 }).catch(() => {});

      // Stop immediately on SQL/migration errors rather than retrying 30 times
      const pgCode =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : "";
      const isTransient =
        pgCode === "" ||
        pgCode === "57P03" || // cannot_connect_now (DB starting up)
        pgCode === "ECONNREFUSED" ||
        pgCode === "ENOTFOUND" ||
        pgCode === "ETIMEDOUT" ||
        pgCode === "CONNECT_TIMEOUT";

      if (!isTransient || attempt >= retries) {
        throw err;
      }

      console.info(
        `[DB Migrate] Waiting for PostgreSQL (attempt ${attempt + 1}/${retries + 1})...`
      );
      await Bun.sleep(retryDelayMs);
    }
  }

  throw lastError;
}

if (import.meta.main) {
  runMigrations()
    .then(() => {
      console.info("✅ M3 PostgreSQL migrations applied successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("❌ M3 PostgreSQL migration failed:", err);
      process.exit(1);
    });
}
