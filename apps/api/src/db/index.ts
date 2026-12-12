import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { env } from "../config/env";
import * as schema from "./schema";

export { schema };
export * from "./schema";

function shouldUseSsl(databaseUrl: string): boolean {
  if (databaseUrl.includes("sslmode=disable")) return false;
  return (
    databaseUrl.includes("sslmode=require") ||
    process.env.DB_SSL === "true" ||
    process.env.RENDER === "true"
  );
}

export function createDatabaseClient(databaseUrl: string, poolConfig: Omit<PoolConfig, "connectionString"> = {}) {
  const ssl = poolConfig.ssl ?? (shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined);
  const clientPool = new Pool({ ...poolConfig, ...(ssl !== undefined ? { ssl } : {}), connectionString: databaseUrl });
  const client = drizzle(clientPool, { schema });
  return { db: client, pool: clientPool };
}

const database = createDatabaseClient(env.DATABASE_URL);
export const db: NodePgDatabase<typeof schema> = database.db;
export const pool = database.pool;

export function getPool(): Pool {
  return pool;
}

export async function closeDatabaseConnection(): Promise<void> {
  await pool.end();
}
