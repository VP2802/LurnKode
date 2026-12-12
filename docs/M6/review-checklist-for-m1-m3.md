# M6 Contract Review Checklist for M1 and M3

**Purpose:** Capture alignment and final contract decisions for M6 contracts v1.0 across M1, M3, and M6.  
**Last updated:** 2026-12-11 (after completing M3 PostgreSQL/Drizzle persistence, concurrent idempotent callback locking, and live M1 + M2 + M3 + M6 E2E verification across Python & C++ verdicts).

## A. M3 — Assessment and grading

| ID | Decision to confirm | M6 proposal & implemented behavior | Status |
|---|---|---|---|
| M3-01 | Stable identifier for a logical code submission/revision | M3 provides `clientSubmissionId` UUID; retries reuse the same identity (`Idempotency-Key`) | **APPROVED** (`m6-contract.test.ts` + live E2E) |
| M3-02 | How to provide hidden tests/config | Request contains immutable `judgePackage` snapshot (Option A) | **APPROVED** (`queue.service.ts` + `validate.ts`) |
| M3-03 | Runtime limits | M6 enforces proposal baseline ceilings: `1 CPU`, `128 MB`, `3000 ms` | **APPROVED** (`executionLimitsSchema` in M3) |
| M3-04 | Output comparison | Supports `exact`, `normalize_line_endings`, `trim_trailing_whitespace` (M3 defaults to `trim_trailing_whitespace`) | **APPROVED** (`judge.client.ts` + `compare.ts`) |
| M3-05 | C++ compile failure | Returns `verdict: "CE"` with redacted/bounded `compileMessage`; M3 preserves `CE` with 0 per-test results | **APPROVED** (`m6JudgeResultSchema` + live C++ CE E2E) |
| M3-06 | Memory-limit verdict | Returns `verdict: "RTE"` + emits technical event `memory_limit_exceeded` (queryable via `/events`); avoids false-positive `MLE` and matches M3 Zod enum | **APPROVED (v1.0)** |
| M3-07 | Result delivery | Internal REST callback from M6 `judge-dispatcher` to M3 with exponential backoff + jitter and stable `eventId`; M3 serializes concurrent deliveries via PostgreSQL `FOR UPDATE` row locking | **APPROVED** (`dispatch.ts` + `drizzle.assessment.repository.ts`) |
| M3-08 | Callback route/authentication | `POST /internal/v1/judge-results` authenticated with `Authorization: Bearer <JUDGE_CALLBACK_TOKEN>` (constant-time SHA-256 comparison) | **APPROVED** (`verifyJudgeCallbackToken` + live E2E) |
| M3-09 | Data ownership | M3 owns attempts, answers, submissions, test results, and final scores in its dedicated PostgreSQL DB; M6 owns execution records, snapshots, outbox, and technical events | **APPROVED** |
| M3-10 | Retention | M6 retains private execution snapshots and technical integrity events for **90 days** in production before scheduled purge; M3 retains graded attempt/submission summaries permanently in M3 PostgreSQL | **APPROVED (v1.0)** |
| M3-11 | Result meaning | `executionStatus` (`completed` / `failed`) is separate from learner `verdict`; infra failures never map to `WA` | **APPROVED** (`fromM6JudgeResult` + `CallbackService`) |

## B. M1 — Backend, security, integration, audit

| ID | Decision to confirm | M6 proposal & current state | Status |
|---|---|---|---|
| M1-01 | Monorepo path | Currently `m6-judge/` at repository root (preserved for minimal churn across CI/Docker) | **ALIGNED (MVP)** |
| M1-02 | Internal API version/path | `/internal/v1/judge-submissions`, `/internal/v1/judge-submissions/:id`, `/internal/v1/judge-submissions/:id/events`, `/internal/v1/ops/summary` | **ALIGNED (MVP)** |
| M1-03 | Service-to-service auth | Dedicated Bearer service tokens (`SERVICE_TOKENS` with scopes `submit`, `read`); never reuses learner JWTs/cookies | **ALIGNED** |
| M1-04 | PostgreSQL isolation | Dedicated Postgres container for M6 (host port `5434` by default, private Docker network); M6 never touches M1/M2/M3 tables | **ALIGNED** |
| M1-05 | Redis isolation | Dedicated Redis container for M6 (host port `6381` by default, private Docker network) for BullMQ queue isolation | **ALIGNED** |
| M1-06 | Central integrity events | M6 persists technical events in `judge_events` and exposes `GET /internal/v1/judge-submissions/:id/events` for M1/Ops; push webhook to M1 remains optional | **PARTIAL (pull API ready; M1 push TBD)** |
| M1-07 | Logging/trace ID | Structured JSON logs with `x-trace-id` propagation across API, worker, and callback | **ALIGNED** |
| M1-08 | Local Compose boundary | Standalone `m6-judge/docker-compose.yml` + integration overlay `m6-judge/docker-compose.integration.yml` joining `lurnkode-network` | **ALIGNED** |
| M1-09 | CI/branch rules | `.github/workflows/ci.yml` (monorepo) + `.github/workflows/m6-judge.yml` (sandbox/integration) on `develop` & `main` | **ALIGNED** |

## C. Approval Record

| Module | Reviewer | Decision | Date | Verification Evidence |
|---|---|---|---|---|
| **M3** | Nguyen Tat Dat | **Approved (`M3-01`–`M3-11`)** | 2026-12-11 | `m6-contract.test.ts`, `drizzle.repository.integration.test.ts` (concurrent callback locking), `full-stack.e2e.test.ts` (Python AC/WA/TLE/RTE + C++ AC/CE/RTE), and `m6-judge/tests/e2e/m3-m6.e2e.test.ts` (`callbackDead: 0`). |
| **M6** | Judge Owner | Aligned (`v1.0`) | 2026-12-02 | Unit, sandbox isolation, outbox dispatcher, and `m3-m6.e2e.test.ts`. |
| **M1** | Auth/Gateway Owner | Aligned (MVP) | 2026-12-02 | Gateway proxy & integrity-event routes merged on `develop`. |
