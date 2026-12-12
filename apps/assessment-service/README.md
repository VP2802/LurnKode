# LurnKode – Assessment Microservice (M3)

Autonomous Assessment Microservice for the **LurnKode** AI-Assisted Learning Platform (CO3103).  
Responsible for instructor assessment authoring, question banking, learner anti-cheating payload sanitization, synchronous MCQ grading, asynchronous programming submission dispatching to the M6 Judge Service, transactional idempotent result ingestion, and domain event publishing.

---

## Architecture Overview

The Assessment Service runs as an independent, containerized microservice following the **Database-per-Service** pattern:

- **Runtime:** TypeScript on [Bun](https://bun.com) (`1.3.14` in Docker/CI)
- **Framework:** ElysiaJS REST API (`:4003`)
- **Persistence:** Dedicated PostgreSQL 16 database managed via **Drizzle ORM** (`postgres.js` driver) with automatic SQL migrations on startup (advisory-locked) and `InMemoryAssessmentRepository` kept for fast offline unit tests
- **Identity & Auth:** RS256 M1 JWT verification via M1 JWKS (`M1_JWKS_URL`) or public key (`JWT_PUBLIC_KEY`), strict RBAC, and constant-time SHA-256 token verification (`timingSafeEqual`) for internal callbacks
- **Inter-Service Integration:**
  - **M1 (`api:8000`):** Proxies `/api/v1/assessments/*` to M3 and serves `/.well-known/jwks.json`
  - **M2 (`api:8000`):** Verifies course ownership (`GET /api/v1/courses/:id`) and learner enrollment (`GET /api/v1/my/enrollments`) using the caller's M1 access token
  - **M6 (`judge-api:4000`):** Asynchronous code execution (`POST /internal/v1/judge-submissions`) with durable callbacks to M3 (`POST /internal/v1/judge-results`), serialized via PostgreSQL `SELECT ... FOR UPDATE` row locking
- **Domain Events:** Emits `assessment.attempt.completed` exactly once per attempt via atomic status transition (`WHERE status IN ('submitted', 'grading')`)

```text
  Web UI (M5) ──► API Gateway (M1:8000) ──► Assessment Service (M3:4003) ──► PostgreSQL (M3 DB:5433)
                                                  │
                                                  ├──► M1 JWKS (/.well-known/jwks.json)
                                                  ├──► M2 Course Service (Ownership & Enrollment RPC)
                                                  ├──► M6 Judge API (POST /internal/v1/judge-submissions)
                                                  ◄──  M6 Judge Dispatcher (POST /internal/v1/judge-results)
                                                  └──► Domain Event: assessment.attempt.completed
```

---

## Directory Structure

```text
apps/assessment-service/
├── Dockerfile                         # Multi-stage Bun 1.3.14 Alpine image (dev & production runner + HEALTHCHECK)
├── .dockerignore                      # Excludes host node_modules/.env from Docker build context
├── docker-compose.yml                 # M3 service + dedicated PostgreSQL (:5433) + Redis (:6380)
├── drizzle.config.ts                  # Drizzle Kit PostgreSQL migration configuration
├── bunfig.toml                        # Bun test runner & coverage exclusion configuration
├── package.json                       # Scripts (dev, start, typecheck, test, test:db, test:e2e, db:*)
├── report_work_m3.md                  # Final acceptance & verification report
├── scripts/
│   ├── fake-judge.ts                  # Local mock judge CLI for offline development
│   └── seed-assessment.ts             # Idempotent development demo assessment seeder
└── src/
    ├── config/env.ts                  # Zod env validation + production security guards
    ├── db/
    │   ├── schema.ts                  # 6 PostgreSQL tables (assessments, items, attempts, answers, code_submissions, test_results)
    │   ├── index.ts                   # Lazy postgres.js pool, Drizzle client, URL normalizer & health check
    │   ├── migrate.ts                 # Advisory-locked startup & CLI migration runner
    │   └── migrations/                # Versioned Drizzle SQL migration files
    ├── repositories/
    │   ├── assessment.repository.interface.ts
    │   ├── drizzle.assessment.repository.ts   # PostgreSQL + Drizzle repository (transactions & FOR UPDATE locking)
    │   ├── in-memory.assessment.repository.ts # Fast Map-backed repository for offline unit tests
    │   └── assessment.repository.ts           # Runtime repository factory (postgres vs memory)
    ├── clients/                       # M2 CourseServiceClient & M6 JudgeServiceClient
    ├── events/                        # assessment.attempt.completed domain event publisher
    ├── mappers/                       # Learner payload sanitizer (strips answer keys, solutions, hidden tests)
    ├── middlewares/                   # M1 JWT/JWKS auth, RBAC, internal token verification, ServiceError
    ├── routes/                        # Health (/health/live, /health/ready), Instructor, Learner, Internal Judge
    ├── schemas/                       # Domain TypeScript types & Zod request/callback schemas
    ├── services/                      # Assessment, Attempt, Callback, MCQ & Programming Grading, Queue
    ├── tests/
    │   ├── unit/                      # Grading math, auth/RBAC, M6 contract, env/routes unit tests
    │   ├── integration/               # HTTP security/lifecycle, M1/M2/M6 contracts, real PostgreSQL Drizzle tests
    │   └── e2e/full-stack.e2e.test.ts # Live M1 + M2 + M3 (PostgreSQL) + M6 (Python & C++ sandboxes) E2E
    ├── app.ts                         # Injectable Elysia app factory (`createApp`)
    └── index.ts                       # Startup auto-migration, idempotent seeding, HTTP listen & graceful shutdown
```

---

## Getting Started

### Prerequisites

- [Bun](https://bun.com) v1.3+
- Docker & Docker Compose (for PostgreSQL, Redis, and full-stack M1/M2/M6 integration)

### 1. Install Dependencies

```bash
cd apps/assessment-service
bun install --frozen-lockfile
```

### 2. Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Key variables:

| Variable | Default | Description |
|---|---|---|
| `ASSESSMENT_STORAGE` | `postgres` (`memory` in `NODE_ENV=test`) | Repository backend (`production` strictly requires `postgres`) |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5433/lurnkode_assessment` | Dedicated PostgreSQL connection URL |
| `M1_JWKS_URL` | `http://localhost:8000/.well-known/jwks.json` | M1 RS256 JWKS endpoint for Bearer JWT verification |
| `M2_COURSE_SERVICE_URL` | `http://localhost:8000` | M2 Course Service base URL |
| `JUDGE_API_URL` | `http://judge-api:4000` (Compose) | M6 Judge API URL; set to `""` (empty) to use local `fake-judge.ts` |
| `JUDGE_API_TOKEN` | `dev-m3-token` | Service token with M6 `submit` scope |
| `JUDGE_CALLBACK_TOKEN` | `dev-callback-token` | Shared Bearer token verified on `POST /internal/v1/judge-results` |

### 3. Database Migrations (Drizzle ORM)

Migrations in `src/db/migrations/` run **automatically on startup** when `ASSESSMENT_STORAGE=postgres` (protected by PostgreSQL advisory lock `3030303` and startup retry loop).

You can also run Drizzle commands manually:

```bash
# Start only M3's PostgreSQL container:
docker compose up -d postgres-assessment

# Apply pending migrations:
bun run db:migrate

# Generate a new migration after editing src/db/schema.ts:
bun run db:generate

# Open Drizzle Studio to inspect tables:
bun run db:studio

# Seed the idempotent development demo assessment:
bun run seed
```

### 4. Running Standalone vs. Full Integration Stack (M1 + M2 + M3 + M6)

#### Option A: Full Integrated Stack (Recommended for Demo & E2E)

Run from the **repository root** (`LurnKode/`), starting Root first so `lurnkode-network` exists:

```bash
# 1. Start Root stack (M1 Auth/Gateway + M2 Courses on :8000, creates lurnkode-network)
docker compose up -d --build postgres redis api

# 2. Start M3 Assessment Service (PostgreSQL :5433, Redis :6380, HTTP :4003)
docker compose -f apps/assessment-service/docker-compose.yml up -d --build

# 3. Start M6 Judge Service with integration overlay (Judge API :4000 -> callbacks to M3 :4003)
docker compose -f m6-judge/docker-compose.yml -f m6-judge/docker-compose.integration.yml up -d --build
```

Verify readiness:

```bash
curl http://localhost:4003/health/live
curl http://localhost:4003/health/ready   # -> { "status": "ready", "storage": "postgres", "database": "connected" }
```

#### Option B: Offline Local Development (Without M6)

Set `JUDGE_API_URL=""` to use the local stub queue and simulate judge callbacks with `scripts/fake-judge.ts`:

```bash
# Start M3 connected to local Postgres without M6:
JUDGE_API_URL="" bun run dev

# Or without Postgres (fast in-memory dev mode):
ASSESSMENT_STORAGE=memory JUDGE_API_URL="" bun run dev

# Simulate an M6 callback for a queued submission:
bun run fake-judge <submissionId> AC
bun run fake-judge <submissionId> WA
bun run fake-judge <submissionId> --fail
```

---

## Testing & Verification

```bash
# 1. Strict TypeScript check (0 errors)
bun run typecheck

# 2. Unit & offline contract tests + coverage report (uses InMemoryAssessmentRepository)
bun run test:coverage

# 3. Real PostgreSQL + Drizzle integration tests (persistence across restart + concurrent callback locking)
docker compose up -d postgres-assessment
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/lurnkode_assessment bun run test:db

# 4. Combined full test suite + coverage (unit + contract + PostgreSQL integration)
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/lurnkode_assessment bun test --coverage

# 5. Live Full-Stack E2E (requires Root M1/M2 + M3 + M6 running in Docker; zero dev fallbacks)
bun run test:e2e
```

You can also run M6's cross-module E2E test from `m6-judge/`:

```bash
cd ../../m6-judge
M3_E2E_URL=http://localhost:4003 JUDGE_API_URL=http://localhost:4000 bun test tests/e2e/m3-m6.e2e.test.ts
```

---

## Authentication & Security

- **Bearer JWT (Production & Integration):** Callers send an M1 RS256 access token (`Authorization: Bearer <token>`). M3 validates signature, `iss`, `aud`, expiry, `sub`, and `role` (`Learner`/`Instructor`/`Admin`, case-insensitive) via `M1_JWKS_URL` or `JWT_PUBLIC_KEY`, and forwards the token to M2 for course ownership and enrollment checks.
- **Gateway Headers (Dev/Test Only):** `X-User-Id` / `X-User-Role` headers are only accepted when `TRUST_GATEWAY_HEADERS=true` (default outside production, strictly `false` in production).
- **Anti-Cheating Boundary:** `mapItemForLearner` strips `mcqPayload.correctOptionIds`, `programmingPayload.solution`, and all hidden test cases (`hidden: true`) before responses reach learners.
- **Production Startup Guards:** In `NODE_ENV=production`, M3 refuses to boot with in-memory storage, default secrets, default DB URL, development judge callback tokens, or missing M1 identity config.

---

## API Endpoints

| Role | Method | Endpoint | Description |
|---|---|---|---|
| **System** | `GET` | `/health/live` | Liveness probe |
| **System** | `GET` | `/health/ready` | Readiness probe (verifies PostgreSQL connectivity via `SELECT 1`) |
| **Instructor** | `POST` | `/instructor/assessments` | Create draft assessment (verifies M2 course ownership with JWT) |
| **Instructor** | `GET` | `/instructor/assessments/:id` | View full assessment including answer keys and hidden test cases |
| **Instructor** | `GET` | `/instructor/assessments/:id/attempts` | Review all learner attempts and scores for a managed assessment |
| **Instructor** | `POST` | `/instructor/assessments/:id/items` | Add MCQ or Programming item (`python` / `cpp`, M6 limit ceilings enforced) |
| **Instructor** | `POST` | `/instructor/assessments/:id/publish` | Validate (`>= 1` item) and publish assessment |
| **Learner** | `GET` | `/learner/assessments/course/:courseId` | List assessments for a course |
| **Learner** | `GET` | `/learner/assessments/:id` | View sanitized assessment details (no answer keys/hidden tests) |
| **Learner** | `GET` | `/learner/assessments/:id/active-attempt` | Resume an existing active attempt with sanitized items |
| **Learner** | `GET` | `/learner/assessments/:id/attempts` | View the learner's attempt history for an assessment |
| **Learner** | `POST` | `/learner/assessments/:id/attempts` | Start attempt (checks M2 enrollment, enforces `maxAttempts`, returns sanitized items) |
| **Learner** | `GET` | `/learner/attempts/:attemptId` | Fetch attempt status, score, MCQ answers, and code submissions |
| **Learner** | `POST` | `/learner/attempts/:attemptId/answers` | Submit MCQ answer (atomic upsert + instant synchronous score) |
| **Learner** | `POST` | `/learner/attempts/:attemptId/code-submissions` | Dispatch code to M6 Judge (`202 Accepted`) |
| **Learner** | `POST` | `/learner/attempts/:attemptId/finish` | Finish attempt (`grading` if judge jobs pending, otherwise `completed` + event) |
| **Internal (M6)** | `POST` | `/internal/v1/judge-results` | M6 v1.0 judge result callback (`Authorization: Bearer <JUDGE_CALLBACK_TOKEN>`) |
| **Internal (Dev)** | `POST` | `/internal/judge/callback` | Legacy/dev callback used by `scripts/fake-judge.ts` (`X-Internal-Token`) |
