# LurnKode — AI-Assisted Programming Learning Platform

> **CO3103 · Programming Integration Project · Semester 261 (HK261) · HCMUT (Fifty Fifty)**  
> **Architecture:** Modular Microservices — Next.js 16 · Bun + ElysiaJS · PostgreSQL 16 (`pgvector`) · Redis 7 (`BullMQ`) · Isolated Code Judge  
> **Live Production App:** https://lurnkode-ui.onrender.com  
> **Core API & OpenAPI Docs:** https://lurnkode-api.onrender.com/docs  
> **Final Report (PDF):** [`docs/Final report - DATH/main.pdf`](./docs/Final%20report%20-%20DATH/main.pdf)

**LurnKode** is a course-centered programming learning platform (LMS) that unifies structured curriculum progression (**Sequential Lock**), an evidence-grounded AI Tutor (**Course-Scoped RAG** with verifiable citations and out-of-scope refusal), automated MCQ and programming assessment (**Isolated Code Judge** with hidden test cases and sample pre-checks), manual assignment grading, and execution-integrity monitoring.

---

## Live Deployment & Key Artifacts

| Resource                                  | Link / Reference                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Production Web App (M5 UI)**            | https://lurnkode-ui.onrender.com                                                               |
| **Core API Gateway (M1 + M2)**            | https://lurnkode-api.onrender.com                                                              |
| **Interactive OpenAPI / Swagger Docs**    | https://lurnkode-api.onrender.com/docs                                                         |
| **Supporting Services (Render)**          | `lurnkode-assessment.onrender.com`, `lurnkode-rag.onrender.com`, `lurnkode-judge.onrender.com` |
| **Final Report (PDF)**                    | [`docs/Final report - DATH/main.pdf`](./docs/Final%20report%20-%20DATH/main.pdf)               |
| **System Test & Production Smoke Report** | [`docs/testing/cnpm-system-test-report.md`](./docs/testing/cnpm-system-test-report.md)         |
| **M6 Readiness Scorecard & Benchmarks**   | [`docs/M6/system-readiness-scorecard.md`](./docs/M6/system-readiness-scorecard.md)             |

---

## Core Capabilities by Module (M1 – M6)

| Module                           | Domain                  | Implemented Capabilities                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 — Auth & Security Gateway** | Identity & Security     | **RS256 JWT + JWKS** (`/.well-known/jwks.json`), Argon2id password hashing, `HttpOnly` refresh-token rotation with reuse family revocation, 3-role RBAC (**Learner**, **Instructor**, **Admin**), last-admin advisory lock, anti-spoofing gateway proxy, and operational integrity-event ingestion.                                                                                                     |
| **M2 — LMS Core**                | Courses & Learning      | Categories (`ON DELETE SET NULL`), course lifecycle (`Draft → Published`), prerequisites, cover image upload (`<= 1 MB` + category defaults), `Course → Chapter → Lesson → Material` hierarchy, idempotent enrollment, **Sequential Lock** & monotonic progress (`nextLessonId`), threaded discussions, notifications, polymorphic `content_reports`, and admin statistics.                             |
| **M3 — Assessment Service**      | Quizzes & Assignments   | PostgreSQL persistence (Drizzle ORM), single/multiple-choice & Python/C++20 programming items, **`Run Sample Tests`** pre-check endpoint (public cases only, no attempt consumed), three-tier grading (`Correct`, `Partially Correct`, `Incorrect`), manual instructor-graded assignments, server-anchored anti-cheat timers (`attempt.startedAt`), `maxAttempts`, Learner Preview, and Live Gradebook. |
| **M4 — AI Tutor (RAG)**          | Evidence-Based Tutoring | Indexes eligible published Markdown materials (`is_rag_source=true`) with source versioning; 768-dim **Gemini Embedding 2** + PostgreSQL **`pgvector`** cosine retrieval with code-identifier reranking; **Gemini 3.5 Flash Lite** grounded generation with post-generation citation validation; strict **Course Isolation**, out-of-scope refusal, conversation history, and helpfulness feedback.     |
| **M5 — Frontend Web UI**         | Role-Based Next.js App  | Next.js 16 (App Router) + Tailwind CSS v4 across 17 compiled routes with same-origin BFF proxy (`/api/backend/[...path]`), responsive mobile drawer, Learner Workspace (`MCQ + Code Lab`, `Assignment`, `AI Tutor`, `Resume Quiz`, visibility-aware **Smart Polling**), **Instructor Studio**, **Admin Console**, and two-way Admin $\leftrightarrow$ Studio navigation.                                |
| **M6 — Code Judge & Integrity**  | Isolated Code Execution | Transactional outbox + **Redis/BullMQ** queue; **Python 3** & **C++20 (`g++ -std=c++20 -O2`)**; per-test breakdown (public I/O visible, hidden I/O redacted); `AC`, `WA`, `TLE`, `MLE`, `CE`, `RTE` verdicts; **Docker Sandbox** (`--network none`, cgroups) and **Hardened Subprocess** (`prlimit`) modes; idempotent signed callbacks with exponential backoff; technical integrity events.           |

> **Out of MVP Scope:** Payment processing, native S3/MinIO object storage, live video streaming, and a dedicated Administrator Audit Log table/UI (documented transparently in Section 6.1 of the Final Report).

---

## System Architecture

```mermaid
graph TD
    UI["M5: Next.js Web UI<br/>(:3001 / BFF Proxy)"] -->|HTTPS / HttpOnly Cookie| API["M1+M2: Auth Gateway & LMS API<br/>Bun + ElysiaJS (:8000)"]
    API -->|Proxy + JWKS| M3["M3: Assessment Service<br/>Bun + ElysiaJS (:4003)"]
    API -->|Proxy + Materials| M4["M4: RAG AI Tutor<br/>Bun + ElysiaJS (:4004)"]

    API --> PG[("PostgreSQL 16 + pgvector<br/>(Drizzle ORM)")]
    M3 --> PG
    M4 --> PG
    M4 -->|Gemini API| LLM["Gemini Embedding 2 &<br/>Gemini 3.5 Flash Lite"]

    M3 -->|Idempotent Submit| M6API["M6: Judge API / Dispatcher / Worker<br/>Outbox + BullMQ (:4000)"]
    M6API --> REDIS[("Redis 7<br/>BullMQ Queue")]
    M6API -->|Isolated Execution| SBX["Sandbox<br/>Docker (--network none) / prlimit"]
    SBX -->|Verdicts & Metrics| M6API
    M6API -.->|Signed Callback + Backoff| M3
    M6API -.->|Integrity Events| API
    M3 -.->|Unlock Lesson Progress| API
```

### Key Architectural & Security Boundaries

- **No Direct DB Access from UI:** `apps/web/lurnkode-ui` communicates exclusively via its same-origin Next.js BFF proxy, keeping `HttpOnly` cookies intact and internal hosts unexposed.
- **Defense-in-Depth Auth (JWKS):** M1 strips spoofed `X-User-*` / `X-Internal-*` headers at the gateway, while M3 and M4 independently verify RS256 JWTs against M1's JWKS (`M1_JWKS_URL`) on user-facing routes and require constant-time `X-Internal-Service-Key` on internal routes.
- **Decoupled Asynchronous Judging:** M3 returns immediately (`202 Accepted`) via M6's transactional outbox; M5 smart-polls M3's database state (`2s → 4s`, 60s window, `"Still grading..."` + manual refresh) while M6 pushes signed webhook callbacks on completion.
- **Untrusted Code Isolation:** Learner code never runs inside API processes, never sees service environment variables, and runs under strict CPU/RAM/process/time limits.

---

## Monorepo Structure

```text
LurnKode/
├── apps/
│   ├── api/                    # M1 (Auth/RBAC/JWKS/Gateway) & M2 (LMS Core) — Bun + ElysiaJS
│   ├── assessment-service/     # M3 (Assessments, Precheck, Attempts, Gradebook) — Bun + Drizzle
│   ├── rag-service/            # M4 (Chunking, pgvector Retrieval, AI Tutor, Eval) — Bun + ElysiaJS
│   └── web/lurnkode-ui/        # M5 (Frontend Web Application) — Next.js 16 + Tailwind CSS v4
├── m6-judge/                   # M6 (Judge API, Outbox Dispatcher, BullMQ Worker, Sandbox)
├── packages/                   # Shared schemas and utilities
├── scripts/
│   └── seed-production-demo.ts # Idempotent production-like seeder + RAG indexing
├── docs/
│   ├── Final report - DATH/    # LaTeX source & compiled Final Report (main.pdf)
│   ├── guides/                 # Local setup, .env, demo seed, and Render deployment guides
│   ├── testing/                # CNPM System Test Report, Production Smoke Test & RAG eval metrics
│   ├── M6/                     # M6 architecture, integration runbook & readiness scorecard
│   ├── architecture/           # M4 RAG architecture documentation
│   └── contracts/              # Cross-module API contracts
├── .github/workflows/          # GitHub Actions CI (ci.yml, m6-judge.yml)
├── docker-compose.yml          # Full local stack (PostgreSQL, Redis, M1/M2, M3, M4, M5)
├── render.yaml                 # Render Blueprint (5 services + managed PostgreSQL & Redis)
└── DEVELOPER_GUIDE.md          # Detailed developer setup & workflow guide
```

---

## Quick Start (Local Docker Reproduction)

### Prerequisites

- **Docker Desktop** (running)
- **Bun** `>= 1.3` (for running the idempotent seeder and local test suites)
- _(Optional for live M4 LLM generation)_ **Google Gemini API Key** in `apps/rag-service/.env`

### 1. Configure Environment & Launch All Services

```bash
# Copy sample environment files
cp apps/api/.env.example apps/api/.env

# Start PostgreSQL (pgvector), Redis, M1+M2 API, M3 Assessment, M4 RAG, and M5 UI
docker compose --profile assess --profile rag up -d --build

# Start M6 Code Judge attached to lurnkode-network
docker compose -f m6-judge/docker-compose.yml \
               -f m6-judge/docker-compose.integration.yml up -d --build
```

The `api` container automatically applies Drizzle SQL migrations (`0000`–`0003`) before binding port `8000`.

### 2. Seed Demo Data & Verify Health

```bash
bun run scripts/seed-production-demo.ts
curl http://localhost:8000/health && curl http://localhost:4000/ready
```

### 3. Local Service Endpoints

| Service                        | Local URL                            | Notes                                          |
| ------------------------------ | ------------------------------------ | ---------------------------------------------- |
| **Web UI (M5)**                | `http://localhost:3001`              | Learner, Instructor Studio, and Admin Console  |
| **Core API & OpenAPI (M1/M2)** | `http://localhost:8000` / `/docs`    | Auth, JWKS (`/.well-known/jwks.json`), LMS API |
| **Assessment Service (M3)**    | `http://localhost:4003/health/ready` | Reports `storage: postgres`                    |
| **RAG AI Tutor (M4)**          | `http://localhost:4004/health`       | Course-scoped RAG & Material Indexing          |
| **Code Judge (M6)**            | `http://localhost:4000/ready`        | Outbox + BullMQ + Sandbox Worker               |

See [`docs/guides/e2e-demo-seed.md`](./docs/guides/e2e-demo-seed.md) and [`docs/guides/environment-setup.md`](./docs/guides/environment-setup.md) for demo account roles and environment variables.

---

## Testing & Verification

### Run Automated Suites Locally

```bash
# M1 & M2 Core API (typecheck + unit, integration, and M2 learning tests)
cd apps/api && bun run typecheck
bun test tests/unit tests/integration tests/m2-learning --coverage

# M3 Assessment Service (unit + PostgreSQL integration)
cd ../../apps/assessment-service && bun test

# M4 RAG Service (typecheck + 29 test files)
cd ../rag-service && bun run typecheck && bun test

# M5 Frontend UI (unit tests + production build across 17 routes)
cd ../web/lurnkode-ui && bun test && bun run build

# M6 Code Judge (typecheck + unit tests with coverage)
cd ../../m6-judge && bun run typecheck && bun test tests/unit --coverage
```

### Verified Quality Summary (`develop`)

| Module   | Suite                                | Result              | Highlights                                                                                                          |
| -------- | ------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **M1**   | Unit & HTTP Integration (19 files)   | **243 / 243 PASS**  | RS256/JWKS, Argon2id, refresh reuse revocation, RBAC, Gateway, integrity events (94–100% security coverage)         |
| **M2**   | Full-Flow Integration (`m2.test.ts`) | **14 / 14 PASS**    | Categories, prerequisites, sequential unlock, monotonic progress, discussions, reports, admin stats                 |
| **M3**   | Unit & PostgreSQL DB Integration     | **81 / 81 PASS**    | 77 unit (`PrecheckService`, `partially_correct`, timers) + 4 real PostgreSQL Drizzle tests                          |
| **M4**   | Unit & Regression (29 files) + Eval  | **106 / 106 PASS**  | **Mixed Tutor v2** (40 English cases): `Hit@5 = 24/24`, `MRR@5 = 0.951`, `16/16` OOS refusals (0 citations)         |
| **M5**   | UI Unit + Playwright E2E             | **40 / 40 + 5 E2E** | `0` TS errors, `0` ESLint errors, `next build` 17/17 routes, `Resume Quiz`, `Run Sample Tests` & soft-advisory prerequisites |
| **M6**   | Judge Unit + Cross-Module E2E        | **101 / 101 + E2E** | 100% Python/C++ verdict agreement; Render Free stress test (`0.1 vCPU / 512 MiB`): 10/10 jobs, `147.2 MiB` peak RAM |
| **Prod** | Live Render Smoke Test               | **5/5 Services OK** | Warm latency `208–236 ms`, full M1–M6 end-to-end verified on `lurnkode-ui.onrender.com` with `0` console/5xx errors |

---

## Cloud Deployment (Render Free Tier)

LurnKode ships [`render.yaml`](./render.yaml) provisioning 5 Dockerized web services (`lurnkode-ui`, `lurnkode-api`, `lurnkode-assessment`, `lurnkode-rag`, `lurnkode-judge` in `M6_COMBINED_MODE=true` + `M6_SANDBOX_MODE=subprocess`) backed by managed PostgreSQL 16 (`pgvector`) and Redis.

Step-by-step deployment instructions (environment variables, RS256 keys, CORS, and post-deploy smoke testing) are documented in [`docs/guides/deploy-render.md`](./docs/guides/deploy-render.md).

---

## Team & Module Ownership (Fifty Fifty — HCMUT)

| No. | Full Name                    | Student ID | Module & Primary Ownership                                                          |
| --- | ---------------------------- | ---------- | ----------------------------------------------------------------------------------- |
| 1   | Bui Vu Thien Dang _(Leader)_ | 2252151    | **M5** — Next.js Frontend UI/UX, role-based flows, responsive & usability testing   |
| 2   | Dinh Phuc Khang              | 2452453    | **M2** — Courses, materials, enrollment, sequential progress, discussions & reports |
| 3   | Nguyen Tat Dat               | 2452248    | **M3** — Question bank, assessments, pre-check, attempts & automated grading        |
| 4   | Vo Luu Thien Phu             | 2412693    | **M6** — Judge API/worker/outbox, Docker & `prlimit` sandboxes, integrity & CI/CD   |
| 5   | Nguyen Hong Phuc             | 2412732    | **M4** — RAG pipeline, embeddings, `pgvector` retrieval, citations & AI evaluation  |
| 6   | Tran Minh Thuat              | 2413393    | **M1** — Backend/API gateway architecture, RS256 auth, RBAC, security & deployment  |

---

## Documentation Index

| Document                                                                               | Purpose                                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [`docs/Final report - DATH/main.pdf`](./docs/Final%20report%20-%20DATH/main.pdf)       | Compiled CO3103 Final Report (24 pages)                                              |
| [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md)                                           | Comprehensive developer setup, architecture, migrations, and workflow guide          |
| [`docs/README.md`](./docs/README.md)                                                   | Complete project documentation index                                                 |
| [`docs/guides/deploy-render.md`](./docs/guides/deploy-render.md)                       | Render Free Tier deployment & post-deploy verification guide                         |
| [`docs/guides/getting-started.md`](./docs/guides/getting-started.md)                   | Local environment setup from scratch                                                 |
| [`docs/guides/environment-setup.md`](./docs/guides/environment-setup.md)               | Service `.env` variable reference                                                    |
| [`docs/guides/e2e-demo-seed.md`](./docs/guides/e2e-demo-seed.md)                       | Demo dataset seeding & test account reference                                        |
| [`docs/testing/verification-plan.md`](./docs/testing/verification-plan.md)             | System Verification Plan (test pyramid, RTM, security & production smoke checklists) |
| [`docs/testing/cnpm-system-test-report.md`](./docs/testing/cnpm-system-test-report.md) | Full CNPM System Test Report & Production Smoke Test log                             |
| [`docs/M6/system-readiness-scorecard.md`](./docs/M6/system-readiness-scorecard.md)     | System Readiness Scorecard & M6 `0.1 vCPU / 512 MiB` stress benchmarks               |
| [`docs/architecture/m4-rag.md`](./docs/architecture/m4-rag.md)                         | M4 RAG architecture & safety rules                                                   |
| [`docs/M6/architecture.md`](./docs/M6/architecture.md)                                 | M6 Code Judge & sandbox architecture                                                 |
