# M1 — Auth, Identity, RBAC & Gateway Contract

**Version:** 1.0  
**Owner:** M1 (`apps/api`, port `8000`)  
**Consumers:** M2 (in-process), M3 (`apps/assessment-service`, `:4003`), M4 (`apps/rag-service`, `:4004`), M5 (`apps/web/lurnkode-ui`, `:3000/:3001`), M6 (`m6-judge`, `:4000`)

---

## 1. Public JWKS Endpoints

M1 is the sole issuer of user access tokens. All downstream services verify JWT signatures using M1's RS256 public key exposed via JWKS:

| Endpoint | Cache-Control | Purpose |
|---|---|---|
| `GET /.well-known/jwks.json` | `public, max-age=3600` | Standard OIDC/JWKS discovery URL (preferred by M3/M4) |
| `GET /api/v1/auth/jwks` | `public, max-age=3600` | Alias under `/api/v1/auth` |

- Public JWK fields returned: `kty: "RSA"`, `alg: "RS256"`, `use: "sig"`, `kid`, `n`, `e`.
- Private key parameters (`d`, `p`, `q`, `dp`, `dq`, `qi`) are never exposed.

---

## 2. Access Token (JWT RS256) Contract

### Protected Header

| Field | Value |
|---|---|
| `alg` | `RS256` (strictly enforced; `HS256`/`none` rejected) |
| `kid` | Matches `JWT_KEY_ID` (default: `m1-auth-key-v1`) |
| `typ` | `JWT` |

### Required Claims

| Claim | Type | Description |
|---|---|---|
| `sub` | UUID string | Canonical M1 user ID |
| `role` | `"Admin" \| "Instructor" \| "Learner"` | Global user role (exact Title Case) |
| `iss` | string | Fixed issuer (`JWT_ISSUER`, default: `https://lurnkode.local/m1`) |
| `aud` | string \| string[] | Target audience (`JWT_AUDIENCE`, default: `lurnkode-api`) |
| `iat` | integer (Unix seconds) | Issued-at timestamp |
| `exp` | integer (Unix seconds) | Expiration timestamp (`iat + JWT_ACCESS_TOKEN_TTL`, default 900s / 15m) |
| `jti` | UUID string | Unique token identifier for audit/tracing |

### Verification Rules for Consumers (M2, M3, M4)

1. Verify signature with RS256 only against `M1_JWKS_URL` (or pinned `JWT_PUBLIC_KEY`).
2. Validate `iss === JWT_ISSUER`, `aud === JWT_AUDIENCE`, and `exp > now`.
3. Validate `sub` is a non-empty UUID and `role` is one of `Admin`, `Instructor`, `Learner` (case-normalized only if consumer maps internally, e.g., M3).
4. Never trust user ID or role supplied in request body or unverified client headers.

---

## 3. Refresh Token & Session Policy

- Format: 64-byte CSPRNG opaque token (`base64url`), stored as SHA-256 hex digest in `refresh_sessions`.
- TTL: `JWT_REFRESH_TOKEN_TTL` (default `604800` seconds = 7 days).
- Transport: `HttpOnly; SameSite=Lax; Path=/api/v1/auth` cookie (`refresh_token`, with `Secure` in `NODE_ENV=production`); `POST /api/v1/auth/refresh` and `/logout` also accept `{ refreshToken }` in JSON body for non-browser clients.
- Rotation & Reuse Detection: Every `POST /api/v1/auth/refresh` atomically marks the old session `consumedAt` and issues a replacement in the same `familyId`. Presenting an already-consumed or revoked refresh token immediately revokes the entire `familyId` (`refresh_token_reuse`).
- Password change (`PATCH /api/v1/auth/password`) and account lock (`PATCH /api/v1/users/:id/status`) revoke all active refresh sessions for the user.

---

## 4. Global RBAC Matrix

| Global Role | Scope in M1 | Resource-Level Authorization |
|---|---|---|
| `Admin` | Manage all users (`GET/POST /api/v1/users`, `PATCH /:id/role`, `PATCH /:id/status`), query integrity events (`GET /api/v1/admin/integrity-events`). Last active Admin cannot be demoted or locked (`409 LAST_ADMIN`). | Checked by each owning service |
| `Instructor` | Self profile (`GET/PATCH /api/v1/users/me`), auth endpoints | M2 checks course ownership; M3 checks assessment ownership |
| `Learner` | Self registration (`POST /api/v1/auth/register`), self profile (`GET/PATCH /api/v1/users/me`), auth endpoints | M2 checks enrollment & sequential lesson unlock; M3 checks attempt ownership; M4 checks course access |

---

## 5. Gateway Proxy & CORS Conventions

### CORS

- Configured via `ALLOWED_ORIGINS` (comma-separated allowlist, never `*`), with `credentials: true`.
- Standard local dev/compose origins: `http://localhost:3000,http://localhost:3001`.

### Gateway Proxy Routes (`apps/api/src/routes/gateway.routes.ts`)

| Public Gateway Path | Upstream Service | Target Path | Auth Policy |
|---|---|---|---|
| `/api/v1/assessments/*` | M3 (`M3_ASSESSMENT_SERVICE_URL`, `:4003`) | `/*` (prefix stripped) | M1 RS256 Bearer JWT required (except `/health*`) |
| `/api/v1/rag/*` | M4 (`M4_RAG_SERVICE_URL`, `:4004`) | `/*` (prefix stripped) | M1 RS256 Bearer JWT required (except `/health*`) |

Security enforcement at the M1 Gateway:
1. Any path targeting `internal` or `internal/*` is rejected with `403 FORBIDDEN`.
2. Client-supplied `X-User-Id`, `X-User-Role`, `X-Internal-Service-Key`, and `X-Internal-Token` headers are **stripped** before forwarding.
3. On authenticated requests, M1 injects verified headers:
   - `X-User-Id`: verified `principal.userId`
   - `X-User-Role`: verified `principal.role` (`Admin` | `Instructor` | `Learner`)
   - `X-Correlation-Id`: incoming correlation ID (max 128 chars) or newly generated UUID (also echoed in response)
   - `Authorization`: original Bearer token forwarded so M3/M4 can verify JWT directly or call M2 on the caller's behalf.
4. Upstream network errors return `502 BAD_GATEWAY` with standard error envelope.

---

## 6. Internal Service-to-Service Auth Headers

Machine-to-machine endpoints under `/internal/v1/*` MUST NOT reuse learner cookies or user JWTs.

| Header | Consumer / Producer | Verification |
|---|---|---|
| `X-Internal-Service-Key` | M1/M2 internal routes (`/internal/v1/integrity-events`, M2 RAG material sync, M2 enrollment check) | Constant-time SHA-256 comparison against `INTERNAL_SERVICE_KEY` |
| `X-Correlation-Id` | All services (M1/M2/M3/M4/M6) | Propagated for distributed request tracing |

---

## 7. Integrity & Operational Events (M6 → M1, M1-06)

- **Ingestion:** `POST /internal/v1/integrity-events` (requires `X-Internal-Service-Key`).
  - Validates schema version `"1.0"`, UUID `eventId`, allowlisted `sourceService` (`m6-judge`, `m3-assessment`, `m1-api`), allowlisted `eventType`, ISO-8601 `occurredAt`, severity (`info | warning | high | critical`), and bounded non-sensitive `metadata` (keys matching `password|secret|token|cookie|sourceCode|stdin|expectedOutput|authorization` are rejected with `422 VALIDATION_ERROR`).
  - Idempotent on `eventId`: first delivery returns `202 Accepted` (`duplicate: false`); retries with the same `eventId` return `200 OK` (`duplicate: true`).
- **Admin Query:** `GET /api/v1/admin/integrity-events` (requires M1 RS256 Bearer JWT with role `Admin`). Supports pagination (`page`, `limit`) and filters (`severity`, `eventType`, `sourceService`, `attemptId`, `traceId`).

---

## 8. Standard Response Envelopes

- **Success:** `{ "success": true, "data": ... }`
- **Paginated:** `{ "success": true, "data": [...], "meta": { "page": 1, "limit": 20, "totalItems": 0, "totalPages": 0 } }`
- **Error:** `{ "success": false, "error": { "code": "STABLE_CODE", "message": "...", "details": ... } }`
- **Public User (`PublicUser`):** `{ id, email, fullName, avatarUrl, role, status, createdAt }` (never includes `passwordHash`).
