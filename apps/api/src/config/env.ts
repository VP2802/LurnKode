function required(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (!value?.trim()) throw new Error(`Missing required environment variable: ${key}`);
  return value.trim();
}

const port = Number(required("PORT", "8000"));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

function normalizeServiceUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim().replace(/\/+$/, "");
  if (!trimmed) return fallback;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export const env = {
  PORT: port,
  HOST: process.env.HOST?.trim() || "0.0.0.0",
  NODE_ENV: required("NODE_ENV", "development"),
  DATABASE_URL: required("DATABASE_URL"),
  INTERNAL_SERVICE_KEY: process.env.INTERNAL_SERVICE_KEY?.trim() ?? "",
  ALLOWED_ORIGINS: required("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3001")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  M3_ASSESSMENT_SERVICE_URL: normalizeServiceUrl(process.env.M3_ASSESSMENT_SERVICE_URL, "http://localhost:4003"),
  M4_RAG_SERVICE_URL: normalizeServiceUrl(process.env.M4_RAG_SERVICE_URL, "http://localhost:4004"),
};
