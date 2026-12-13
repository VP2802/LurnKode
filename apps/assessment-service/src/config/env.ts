import { z } from "zod";

const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5433/lurnkode_assessment";
const DEFAULT_INTERNAL_TOKEN = "m3-internal-secret-token";
/** M6's development callback token (m6-judge/docker-compose.yml). Never accepted in production. */
const DEV_JUDGE_CALLBACK_TOKEN = "dev-callback-token";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());

const booleanFlag = z.preprocess(
  emptyToUndefined,
  z
    .enum(["true", "false", "1", "0"])
    .transform((value) => value === "true" || value === "1")
    .optional()
);

const storageMode = z.preprocess(emptyToUndefined, z.enum(["postgres", "memory"]).optional());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4003),
  HOST: z.string().default("0.0.0.0"),
  ASSESSMENT_STORAGE: storageMode,
  DATABASE_URL: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_DATABASE_URL)),
  REDIS_URL: z.preprocess(emptyToUndefined, z.string().default("redis://localhost:6380")),
  M2_COURSE_SERVICE_URL: z.preprocess(emptyToUndefined, z.string().default("http://localhost:8000")),
  M2_REQUEST_TIMEOUT_MS: z.coerce.number().default(3000),
  M2_INTERNAL_SERVICE_KEY: optionalString,
  INTERNAL_SERVICE_TOKEN: z.preprocess(emptyToUndefined, z.string().default(DEFAULT_INTERNAL_TOKEN)),
  M1_JWKS_URL: optionalUrl,
  JWT_PUBLIC_KEY: optionalString,
  JWT_ISSUER: z.preprocess(emptyToUndefined, z.string().default("https://lurnkode.local/m1")),
  JWT_AUDIENCE: z.preprocess(emptyToUndefined, z.string().default("lurnkode-api")),
  TRUST_GATEWAY_HEADERS: booleanFlag,
  JUDGE_API_URL: optionalUrl,
  JUDGE_API_TOKEN: optionalString,
  JUDGE_REQUEST_TIMEOUT_MS: z.coerce.number().default(3000),
  JUDGE_CALLBACK_TOKEN: optionalString,
  DEMO_AUTO_SEED: booleanFlag,
  DEMO_FAKE_JUDGE: booleanFlag,
});

type RawEnv = z.infer<typeof envSchema>;
export type StorageBackend = "postgres" | "memory";

export type EnvConfig = Omit<
  RawEnv,
  | "ASSESSMENT_STORAGE"
  | "TRUST_GATEWAY_HEADERS"
  | "M2_INTERNAL_SERVICE_KEY"
  | "JUDGE_CALLBACK_TOKEN"
  | "DEMO_AUTO_SEED"
  | "DEMO_FAKE_JUDGE"
> & {
  ASSESSMENT_STORAGE: StorageBackend;
  TRUST_GATEWAY_HEADERS: boolean;
  M2_INTERNAL_SERVICE_KEY: string;
  JUDGE_CALLBACK_TOKEN: string | undefined;
  DEMO_AUTO_SEED: boolean;
  DEMO_FAKE_JUDGE: boolean;
};

export function parseEnv(source: Record<string, string | undefined> = process.env): EnvConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    console.error("❌ Invalid environment variables for Assessment Service:", result.error.format());
    throw new Error("Invalid service environment configuration");
  }

  const raw = result.data;
  const isProduction = raw.NODE_ENV === "production";
  const storage: StorageBackend =
    raw.ASSESSMENT_STORAGE ?? (raw.NODE_ENV === "test" ? "memory" : "postgres");

  const config: EnvConfig = {
    ...raw,
    ASSESSMENT_STORAGE: storage,
    TRUST_GATEWAY_HEADERS: raw.TRUST_GATEWAY_HEADERS ?? !isProduction,
    M2_INTERNAL_SERVICE_KEY: raw.M2_INTERNAL_SERVICE_KEY ?? raw.INTERNAL_SERVICE_TOKEN,
    JUDGE_CALLBACK_TOKEN:
      raw.JUDGE_CALLBACK_TOKEN ?? (isProduction ? undefined : DEV_JUDGE_CALLBACK_TOKEN),
    DEMO_AUTO_SEED: raw.DEMO_AUTO_SEED ?? !isProduction,
    DEMO_FAKE_JUDGE: raw.DEMO_FAKE_JUDGE ?? false,
  };

  if (config.JUDGE_API_URL && !config.JUDGE_API_TOKEN) {
    throw new Error("JUDGE_API_TOKEN is required when JUDGE_API_URL is set");
  }

  if (isProduction) {
    if (config.ASSESSMENT_STORAGE !== "postgres") {
      throw new Error("ASSESSMENT_STORAGE must be 'postgres' in production");
    }
    if (config.INTERNAL_SERVICE_TOKEN === DEFAULT_INTERNAL_TOKEN) {
      throw new Error(
        "INTERNAL_SERVICE_TOKEN must be explicitly configured in production (default token is not allowed)"
      );
    }
    if (config.DATABASE_URL === DEFAULT_DATABASE_URL) {
      throw new Error(
        "DATABASE_URL must be explicitly configured in production (default local URL is not allowed)"
      );
    }
    if (!config.M1_JWKS_URL && !config.JWT_PUBLIC_KEY && !config.TRUST_GATEWAY_HEADERS) {
      throw new Error(
        "Set M1_JWKS_URL or JWT_PUBLIC_KEY in production so M3 can verify M1 access tokens " +
          "(or TRUST_GATEWAY_HEADERS=true when a gateway injects verified identity headers)"
      );
    }
    if (config.JUDGE_CALLBACK_TOKEN === DEV_JUDGE_CALLBACK_TOKEN) {
      throw new Error("JUDGE_CALLBACK_TOKEN must not use the M6 development token in production");
    }
  }

  return config;
}

export const env = parseEnv();
