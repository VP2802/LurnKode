# LurnKode — Documentation Index

> **CO3103 · Semester 261 (HK261) · HCMUT (Fifty Fifty)**  
> Modular LMS + Evidence-Based RAG AI Tutor + Automated Code Assessment

---

## 1. Final Submission & Reports

| Document | Description |
|---|---|
| [`Final report - DATH/main.pdf`](./Final%20report%20-%20DATH/main.pdf) | Compiled Final Report PDF (24 pages) covering requirements, architecture, EERD, M4/M6 evaluation, testing, security, and deployment |
| [`testing/verification-plan.md`](./testing/verification-plan.md) | System Verification Plan (4-tier test pyramid, RTM, M4/M6 eval, security & Render smoke checklists) |
| [`testing/cnpm-system-test-report.md`](./testing/cnpm-system-test-report.md) | Full CNPM System Test Report (E2E, Integration, Security, Non-Functional, Bug Log, and Live Render Production Smoke Test) |
| [`M6/system-readiness-scorecard.md`](./M6/system-readiness-scorecard.md) | System readiness evaluation and M6 Render Free Tier (`0.1 vCPU / 512 MiB`) stress benchmarks |

---

## 2. Setup, Configuration & Deployment Guides

| Document | Description |
|---|---|
| [`../DEVELOPER_GUIDE.md`](../DEVELOPER_GUIDE.md) | End-to-end developer guide (architecture, monorepo layout, local Docker/hybrid workflows, migrations, testing) |
| [`guides/getting-started.md`](./guides/getting-started.md) | Local development environment setup from scratch |
| [`guides/environment-setup.md`](./guides/environment-setup.md) | Environment variable reference across M1–M6 |
| [`guides/e2e-demo-seed.md`](./guides/e2e-demo-seed.md) | Idempotent demo data seeding (`scripts/seed-production-demo.ts`) and demo account roles |
| [`guides/deploy-render.md`](./guides/deploy-render.md) | Step-by-step deployment guide for Render Free Tier (`render.yaml`) |
| [`guides/m1-admin-bootstrap.md`](./guides/m1-admin-bootstrap.md) | One-time Admin account bootstrap and last-admin protection |
| [`guides/tech-stack.md`](./guides/tech-stack.md) | Core technology stack decisions and rationale |

---

## 3. Architecture & API Contracts

| Document | Description |
|---|---|
| [`architecture/m4-rag.md`](./architecture/m4-rag.md) | M4 RAG ingestion, chunking, `pgvector` retrieval, citation validation, and refusal rules |
| [`contracts/m4-rag-api.md`](./contracts/m4-rag-api.md) | M4 RAG HTTP & internal material-export contracts |
| [`M6/architecture.md`](./M6/architecture.md) | M6 Code Judge transactional outbox, BullMQ queue, Docker & `prlimit` sandbox architecture |
| [`M6/integration-runbook.md`](./M6/integration-runbook.md) | M3 $\leftrightarrow$ M6 submission and callback integration runbook |

---

## 4. Confirmed Technology Stack

| Layer | Technology |
|---|---|
| **Frontend (M5)** | Next.js 16 (App Router), React, TypeScript, Tailwind CSS v4 |
| **Backend Services (M1–M4, M6)** | Bun `>= 1.3`, ElysiaJS, TypeScript |
| **Database & Vector Store** | PostgreSQL 16, Drizzle ORM, `pgvector` (768-dim cosine search) |
| **Queue & Cache** | Redis 7, BullMQ (`concurrency=1`, `lockDuration=180s`) |
| **AI / RAG (M4)** | Google Gemini API (`gemini-embedding-2`, `gemini-3.5-flash-lite`) |
| **Code Execution (M6)** | Docker Sandbox (`--network none`) / Hardened Subprocess (`prlimit`) for Python 3 & C++20 |
| **CI/CD & Cloud** | GitHub Actions (`ci.yml`, `m6-judge.yml`), Docker Compose, Render Blueprint (`render.yaml`) |

---

## 5. Finalized Scope & Boundaries

- **Core LMS (M1 + M2):** RS256 JWT + JWKS, Argon2id, 3-role RBAC, categories, prerequisites, `Course → Chapter → Lesson → Material`, idempotent enrollment, sequential unlocking (`nextLessonId`), threaded discussions, notifications, polymorphic `content_reports`, and admin statistics.
- **Assessment & Code Judge (M3 + M6):** Single/multiple-choice & Python/C++20 programming items, `Run Sample Tests` pre-checks, three-tier grading (`Correct`, `Partially Correct`, `Incorrect`), manual instructor-graded assignments, server-anchored timers, BullMQ/outbox code execution (`AC`/`WA`/`TLE`/`MLE`/`CE`/`RTE`), and technical integrity events.
- **Evidence-Based AI Tutor (M4):** Course-scoped retrieval over published Markdown (`is_rag_source=true`), code-identifier reranking, validated source citations, out-of-scope refusal, and helpfulness feedback.
- **Explicitly Out of MVP Scope:** Payment processing, native S3/MinIO object storage, live video streaming, and a dedicated Administrator Audit Log table/UI.

---

## 6. AI Agent Workspace Reference

| Document | Description |
|---|---|
| [`agents/agents-overview.md`](./agents/agents-overview.md) | Overview of the `.agents/` workspace configuration |
| [`agents/how-to-use-skills.md`](./agents/how-to-use-skills.md) | Using project skills during development |
| [`agents/skill-reference.md`](./agents/skill-reference.md) | Available skills reference |
