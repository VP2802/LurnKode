/**
 * @file db/index.ts
 * @description PostgreSQL connection pool and Drizzle ORM client initialization for M3.
 */

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../config/env";
import * as schema from "./schema";

export type AssessmentDatabase = PostgresJsDatabase<typeof schema>;

export interface DatabaseConnection {
  db: AssessmentDatabase;
  client: postgres.Sql;
  close: () => Promise<void>;
}

/**
 * Strips Prisma-only query parameters (such as `?schema=public`) that cause
 * PostgreSQL startup parameter rejection with standard postgres drivers.
 */
export function normalizeDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.has("schema")) {
      parsed.searchParams.delete("schema");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function createDatabaseConnection(
  databaseUrl: string = env.DATABASE_URL,
  options: { max?: number; connectTimeout?: number } = {}
): DatabaseConnection {
  const client = postgres(normalizeDatabaseUrl(databaseUrl), {
    max: options.max ?? 10,
    idle_timeout: 20,
    connect_timeout: options.connectTimeout ?? 10,
    onnotice: () => {},
  });
  const db = drizzle(client, { schema });
  return {
    db,
    client,
    close: async () => {
      await client.end({ timeout: 5 });
    },
  };
}

let defaultConnection: DatabaseConnection | null = null;

export function getDatabaseConnection(): DatabaseConnection {
  if (!defaultConnection) {
    defaultConnection = createDatabaseConnection(env.DATABASE_URL);
  }
  return defaultConnection;
}

export function getDatabase(): AssessmentDatabase {
  return getDatabaseConnection().db;
}

export async function checkDatabaseHealth(
  client: postgres.Sql = getDatabaseConnection().client
): Promise<boolean> {
  try {
    await client`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function closeDatabaseConnection(): Promise<void> {
  if (defaultConnection) {
    const conn = defaultConnection;
    defaultConnection = null;
    await conn.close();
  }
}

export { schema };
export * from "./schema";
