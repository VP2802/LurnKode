/**
 * Standalone M1 Test Harness (preloaded via bunfig.toml).
 *
 * Automatically generates an ephemeral RS256 key pair and populates required
 * environment variables when no .env file is present (e.g. clean CI checkouts),
 * so jwks, auth, users, gateway, integrity-events, and admin-bootstrap tests
 * run deterministically without manual secret setup.
 */
import { generateKeyPairSync } from "node:crypto";

function isMissingOrPlaceholder(value: string | undefined): boolean {
  return !value || !value.trim() || value.trim().startsWith("<");
}

if (
  isMissingOrPlaceholder(process.env.JWT_PRIVATE_KEY_BASE64) ||
  isMissingOrPlaceholder(process.env.JWT_PUBLIC_KEY_BASE64)
) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  process.env.JWT_PRIVATE_KEY_BASE64 = Buffer.from(privateKey, "utf8").toString("base64");
  process.env.JWT_PUBLIC_KEY_BASE64 = Buffer.from(publicKey, "utf8").toString("base64");
}

process.env.NODE_ENV ||= "test";
process.env.PORT ||= "8000";
process.env.DATABASE_URL ||= "postgresql://lurnkode_user:lurnkode_password@localhost:5432/lurnkode_db";
process.env.ALLOWED_ORIGINS ||= "http://localhost:3000,http://localhost:3001";
process.env.INTERNAL_SERVICE_KEY ||= "test-internal-service-key-m1";
process.env.JWT_KEY_ID ||= "m1-test-key-v1";
process.env.JWT_ISSUER ||= "https://lurnkode.local/m1";
process.env.JWT_AUDIENCE ||= "lurnkode-api";
process.env.JWT_ACCESS_TOKEN_TTL ||= "900";
process.env.JWT_REFRESH_TOKEN_TTL ||= "604800";
process.env.M3_ASSESSMENT_SERVICE_URL ||= "http://localhost:4003";
process.env.M4_RAG_SERVICE_URL ||= "http://localhost:4004";
