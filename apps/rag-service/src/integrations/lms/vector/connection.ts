import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { PgVectorStore, type EmbeddingProfile } from "./pgvectorStore.ts";
import * as schema from "./schema.ts";
import { embeddingConfig } from "../../../config.ts";

function shouldUseSsl(databaseUrl: string): boolean {
  if (databaseUrl.includes("sslmode=disable")) return false;
  return (
    databaseUrl.includes("sslmode=require") ||
    process.env.DB_SSL === "true" ||
    process.env.RENDER === "true"
  );
}

export function connectPgvectorStore(
  databaseUrl: string,
  profile: EmbeddingProfile = embeddingConfig,
) {
  if (!databaseUrl.trim()) throw new Error("Database URL is required");
  const client = postgres(databaseUrl, {
    max: 5,
    prepare: false,
    connect_timeout: 10,
    ...(shouldUseSsl(databaseUrl) ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  const database = drizzle(client, { schema });
  return {
    store: new PgVectorStore(database, profile),
    database,
    client,
    close: () => client.end({ timeout: 5 }),
  };
}
