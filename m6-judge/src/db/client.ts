import postgres from "postgres";
import { env } from "../config";
import { migrate } from "./migrate";

export async function connectDb(maxConnections?: number) {
  const defaultMax = process.env.M6_COMBINED_MODE === "true" ? 5 : Number(process.env.DB_POOL_MAX ?? 10);
  const sql = postgres(env.databaseUrl(), { max: maxConnections ?? defaultMax, onnotice: () => {} });
  // Postgres may still be starting when containers come up together.
  for (let i = 0; ; i++) {
    try {
      await migrate(sql);
      return sql;
    } catch (e) {
      if (i >= 30) throw e;
      await Bun.sleep(1000);
    }
  }
}
