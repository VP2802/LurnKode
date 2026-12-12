/**
 * @file routes/health.routes.ts
 * @description Standardized microservice liveness and readiness probes.
 */

import { Elysia } from "elysia";
import { env, type StorageBackend } from "../config/env";
import { checkDatabaseHealth } from "../db";

export interface HealthRoutesOptions {
  storage?: StorageBackend;
  checkDb?: () => Promise<boolean>;
}

export function createHealthRoutes(options: HealthRoutesOptions = {}) {
  const storage = options.storage ?? env.ASSESSMENT_STORAGE;
  const checkDb = options.checkDb ?? checkDatabaseHealth;

  return new Elysia({ prefix: "/health" })
    .get("/live", () => ({
      status: "ok",
      service: "assessment-service",
      storage,
      timestamp: new Date().toISOString(),
    }))
    .get("/ready", async ({ set }) => {
      if (storage === "memory") {
        return {
          status: "ready",
          storage,
          database: "in_memory",
          timestamp: new Date().toISOString(),
        };
      }

      const dbHealthy = await checkDb();
      if (!dbHealthy) {
        set.status = 503;
        return {
          status: "not_ready",
          storage,
          database: "disconnected",
          timestamp: new Date().toISOString(),
        };
      }

      return {
        status: "ready",
        storage,
        database: "connected",
        timestamp: new Date().toISOString(),
      };
    });
}

export const healthRoutes = createHealthRoutes();
