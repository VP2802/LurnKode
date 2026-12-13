# Developer Guide — LurnKode Platform

Welcome to **LurnKode** (CO3103 · Semester 261 · HCMUT). This guide explains how to set up the monorepo locally, understand the M1–M6 service boundaries, run database migrations and demo seeds, and execute all automated verification suites.

---

## 1. Architecture & Module Responsibilities

LurnKode is organized as a TypeScript/Bun monorepo with six functional modules running across five services:

| Module | Directory | Port (Local) | Responsibilities |
|---|---|---|---|
| **M1 — Auth & Gateway** | `apps/api/` | `:8000` | RS256 JWT issuer (`/.well-known/jwks.json`), Argon2id hashing, `HttpOnly` refresh rotation, 3-role RBAC, anti-spoofing gateway proxy (`/api/v1/assessments/*`, `/api/v1/rag/*`), and M1-06 integrity events. |
| **M2 — LMS Core** | `apps/api/` *(co-located with M1)* | `:8000` | Categories, courses, prerequisites, chapters, lessons, materials, enrollments, sequential progress (`nextLessonId`), threaded discussions, notifications, `content_reports`, and admin statistics. |
| **M3 — Assessment** | `apps/assessment-service/` | `:4003` | Question bank, MCQ/programming assessments, `Run Sample Tests` pre-checks (`PrecheckService`), timed attempts, three-tier grading (`Correct` / `Partially Correct` / `Incorrect`), manual assignments, and Live Gradebook. |
| **M4 — AI Tutor (RAG)** | `apps/rag-service/` | `:4004` | Markdown ingestion (`is_rag_source=true`), source versioning, `gemini-embedding-2` (768-dim) + `pgvector` cosine retrieval with code-identifier reranking, `gemini-3.5-flash-lite` grounded answers, citation validation, and OOS refusal. |
| **M5 — Web UI** | `apps/web/lurnkode-ui/` | `:3001` | Next.js 16 (App Router) + Tailwind CSS v4 frontend for Learner, Instructor Studio, and Admin Console via same-origin BFF proxy (`/api/backend/[...path]`). |
| **M6 — Code Judge** | `m6-judge/` | `:4000` | Transactional outbox (`judge_outbox`), Redis/BullMQ queue, isolated Python 3 / C++20 execution (Docker `--network none` or `prlimit` subprocess), signed callbacks to M3, and integrity events to M1. |

---

## 2. Prerequisites

1. **Docker & Docker Compose** (Docker Desktop on Windows/macOS or Docker Engine on Linux).
2. **Bun `>= 1.3`** — primary runtime for backend services, seed scripts, and test runners:
   - Windows (PowerShell): `powershell -c "irm bun.sh/install.ps1 | iex"`
   - macOS / Linux: `curl -fsSL https://bun.sh/install | bash`
3. **Node.js `>= 20 LTS`** — used for Next.js production builds.
4. **Git** — latest version.

---

## 3. Environment Configuration

No `.env` files or secrets are committed to Git. Copy the sample files before running locally:

```bash
cp apps/api/.env.example apps/api/.env
# Optional: set GEMINI_API_KEY in apps/rag-service/.env for live M4 LLM generation
```

Key environment variables across services:
- **M1/M2 (`apps/api/.env`):** `DATABASE_URL`, `ALLOWED_ORIGINS`, `JWT_PRIVATE_KEY_BASE64`, `JWT_PUBLIC_KEY_BASE64`, `JWT_ISSUER`, `INTERNAL_SERVICE_KEY`, `M3_ASSESSMENT_SERVICE_URL`, `M4_RAG_SERVICE_URL`.
- **M3 (`apps/assessment-service`):** `DATABASE_URL`, `M1_JWKS_URL`, `M2_COURSE_SERVICE_URL`, `INTERNAL_SERVICE_KEY`, `JUDGE_API_URL`, `JUDGE_API_TOKEN`, `JUDGE_CALLBACK_TOKEN`.
- **M4 (`apps/rag-service`):** `DATABASE_URL`, `M1_JWKS_URL`, `M2_BASE_URL`, `INTERNAL_SERVICE_KEY`, `GEMINI_API_KEY`.
- **M5 (`apps/web/lurnkode-ui`):** `INTERNAL_API_URL` (used server-side by the Next.js BFF proxy `/api/backend/[...path]`; no secrets are exposed via `NEXT_PUBLIC_*`).
- **M6 (`m6-judge`):** `DATABASE_URL`, `REDIS_URL`, `M6_SANDBOX_MODE` (`docker` locally, `subprocess` on Render Free Tier), `M6_COMPILE_TIMEOUT_MS=60000`, `SERVICE_TOKENS`, `CALLBACK_TOKEN`.

For the full reference, see [`docs/guides/environment-setup.md`](./docs/guides/environment-setup.md).

---

## 4. Running the Platform Locally

### Option A: Full Docker Compose Stack (Recommended)

```bash
# 1. Start PostgreSQL (pgvector), Redis, M1+M2 API, M3 Assessment, M4 RAG, and M5 UI
docker compose --profile assess --profile rag up -d --build

# 2. Start M6 Code Judge connected to lurnkode-network
docker compose -f m6-judge/docker-compose.yml \
               -f m6-judge/docker-compose.integration.yml up -d --build

# 3. Seed idempotent production-like demo data & trigger RAG indexing
bun run scripts/seed-production-demo.ts
```

Verify service readiness:
```bash
curl http://localhost:8000/health
curl http://localhost:4003/health/ready
curl http://localhost:4004/health
curl http://localhost:4000/ready
```

Open:
- **Web UI:** `http://localhost:3001`
- **OpenAPI / Swagger Docs:** `http://localhost:8000/docs`
- **Public JWKS:** `http://localhost:8000/.well-known/jwks.json`

Stop all containers:
```bash
docker compose --profile assess --profile rag down
docker compose -f m6-judge/docker-compose.yml -f m6-judge/docker-compose.integration.yml down
```

### Option B: Hybrid Local Development (Hot Reload)

```bash
# 1. Start infrastructure only
docker compose up -d postgres redis

# 2. Apply committed Drizzle SQL migrations (0000–0003)
cd apps/api && bun install && bun run db:migrate

# 3. Run services in separate terminals
cd apps/api && bun run dev                        # :8000
cd apps/assessment-service && bun run dev         # :4003
cd apps/rag-service && bun run dev                # :4004
cd apps/web/lurnkode-ui && bun install && bun run dev  # :3000 / :3001
```

> **Migration Discipline:** Always use committed SQL migrations (`bun run db:migrate`) rather than ad-hoc `drizzle-kit push` against shared Docker volumes.

---

## 5. Core Engineering & Security Invariants

1. **Zero-Trust Cross-Service Auth:** In production, M3 and M4 verify RS256 JWT signatures, issuer, and audience against M1's JWKS (`M1_JWKS_URL`) rather than trusting forwarded `X-User-*` headers alone. Internal endpoints enforce constant-time SHA-256 verification of `X-Internal-Service-Key`.
2. **Uniform API Envelope:** Public REST endpoints return `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? } }`.
3. **Sequential Learning Progress:** `enrollments.last_accessed_lesson_id` advances monotonically; `nextLessonId` is derived dynamically from the ordered curriculum.
4. **No Answer / Hidden-Test Leakage:** Learner assessment payloads strip `correctOptionIds` and `hiddenTestCases` before and after submission; `Run Sample Tests` executes public sample cases only.
5. **Untrusted Code Isolation:** M6 executes Python 3 and C++20 inside isolated containers (`--network none`) or `prlimit`-hardened subprocesses with stripped environment variables and deterministic `/tmp/judge-*` cleanup.

---

## 6. Running Automated Tests & CI Checks

GitHub Actions (`.github/workflows/ci.yml` and `m6-judge.yml`) runs these quality gates on every push and PR:

```bash
# M1 & M2 Core API (243 M1 + 14 M2 tests)
cd apps/api && bun run typecheck
bun test tests/unit tests/integration tests/m2-learning --coverage

# M3 Assessment Service (77 unit + 4 PostgreSQL DB integration = 81 tests)
cd ../../apps/assessment-service && bun test
# With PostgreSQL running:
# TEST_DATABASE_URL="postgresql://lurnkode_user:lurnkode_password@127.0.0.1:5432/lurnkode_db" bun run test:db

# M4 RAG Service (29 test files, 106 tests)
cd ../rag-service && bun run typecheck && bun test

# M5 Frontend UI (typecheck, ESLint, 38 unit tests, 17-route Next.js build)
cd ../web/lurnkode-ui && bunx tsc --noEmit && bun run lint && bun test && bun run build

# M6 Code Judge (101 unit tests with coverage)
cd ../../m6-judge && bun run typecheck && bun test tests/unit --coverage
```

---

## 7. Troubleshooting

- **M1 container fails on startup with migration conflict:** Ensure you did not mix `drizzle-kit push` with `db:migrate` on an existing volume; reset the local volume with `docker compose down -v` and start fresh.
- **C++ compilation timeout on low-CPU containers (`0.1 vCPU`):** Ensure `M6_COMPILE_TIMEOUT_MS=60000` and BullMQ `lockDuration=180000` are set, and avoid `<bits/stdc++.h>` in favor of targeted headers (`<iostream>`, `<vector>`).
- **CORS errors when deploying to Render:** Set `ALLOWED_ORIGINS` on `lurnkode-api` to the exact UI origin (`https://lurnkode-ui.onrender.com`) with no trailing slash. See [`docs/guides/deploy-render.md`](./docs/guides/deploy-render.md) for full cloud troubleshooting.
