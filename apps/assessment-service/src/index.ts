/**
 * @file src/index.ts
 * @description Bootstrap entry point for M3 Assessment Microservice.
 *
 * Runs Drizzle PostgreSQL migrations automatically on startup (when backed by
 * PostgreSQL), seeds development demo data idempotently, and starts the
 * ElysiaJS HTTP server on Bun.
 */

import { env } from "./config/env";
import { app } from "./app";
import { closeDatabaseConnection } from "./db";
import { runMigrations } from "./db/migrate";
import {
  seedAssessment,
  DEMO_ASSESSMENT_ID,
  DEMO_MCQ_ITEM_ID,
  DEMO_CODE_ITEM_ID,
} from "../scripts/seed-assessment";

if (env.ASSESSMENT_STORAGE === "postgres") {
  await runMigrations(env.DATABASE_URL);
  console.info("🗄️  PostgreSQL migrations applied (Drizzle ORM).");
}

// Auto-seed demo quiz in development or when DEMO_AUTO_SEED=true
if (env.NODE_ENV !== "production" || env.DEMO_AUTO_SEED) {
  await seedAssessment();
}

app.listen({
  port: env.PORT,
  hostname: env.HOST,
});

console.info(
  `🚀 Assessment Microservice (M3) running at http://${app.server?.hostname}:${app.server?.port} (storage: ${env.ASSESSMENT_STORAGE})`
);

if (env.NODE_ENV !== "production") {
  console.info(`📋 Demo Ready: Assessment ID: ${DEMO_ASSESSMENT_ID}`);
  console.info(`   - MCQ Item ID:         ${DEMO_MCQ_ITEM_ID}`);
  console.info(`   - Code Item ID:        ${DEMO_CODE_ITEM_ID}`);
  console.info(
    `   - Start Attempt URL:   http://${app.server?.hostname}:${app.server?.port}/learner/assessments/${DEMO_ASSESSMENT_ID}/attempts`
  );
}

const shutdown = async (signal: string) => {
  console.info(`[M3] Received ${signal}; shutting down gracefully...`);
  try {
    await app.stop();
  } catch {
    // ignore if already stopped
  }
  await closeDatabaseConnection();
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

export type { App } from "./app";
