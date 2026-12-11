# M6 Contract Review Checklist for M1 and M3

**Purpose:** Capture alignment and remaining decisions for M6 contracts v1.0 across M1, M3, and M6.  
**Last updated:** 2026-12-02 (after merging M2, M3 `0a90a77`, M4, M5, and M6 into `develop` and running cross-module contract tests).

## A. M3 — Assessment and grading

| ID | Decision to confirm | M6 proposal & implemented behavior | Status |
|---|---|---|---|
| M3-01 | Stable identifier for a logical code submission/revision | M3 provides `clientSubmissionId` UUID; retries reuse the same identity (`Idempotency-Key`) | **ALIGNED** (`m6-contract.test.ts` pass) |
| M3-02 | How to provide hidden tests/config | Request contains immutable `judgePackage` snapshot (Option A) | **ALIGNED** (`queue.service.ts` + `validate.ts`) |
| M3-03 | Runtime limits | M6 enforces proposal baseline ceilings: `1 CPU`, `128 MB`, `3000 ms` | **ALIGNED** (`executionLimitsSchema` in M3) |
| M3-04 | Output comparison | Supports `exact`, `normalize_line_endings`, `trim_trailing_whitespace` | **ALIGNED** (`judge.client.ts` + `compare.ts`) |
| M3-05 | C++ compile failure | Returns `verdict: "CE"` with redacted/bounded `compileMessage` | **ALIGNED** (`m6JudgeResultSchema` accepts `CE`) |
| M3-06 | Memory-limit verdict | Returns `verdict: "RTE"` + emits technical event `memory_limit_exceeded` (queryable via `/events`); avoids false-positive `MLE` and matches M3 Zod enum | **DECIDED (v1.0)** |
| M3-07 | Result delivery | Internal REST callback from M6 `judge-dispatcher` to M3 with exponential backoff + jitter and stable `eventId` | **ALIGNED** (`dispatch.ts` + `internal.judge.routes.ts`) |
| M3-08 | Callback route/authentication | `POST /internal/v1/judge-results` authenticated with `Authorization: Bearer <JUDGE_CALLBACK_TOKEN>` | **ALIGNED** (`verifyJudgeCallbackToken`) |
| M3-09 | Data ownership | M3 owns attempts/final scores; M6 owns execution records, snapshots, outbox, and technical events | **ALIGNED** |
| M3-10 | Retention | Snapshot & event retention period before production purge | **OPEN (pre-prod)** |
| M3-11 | Result meaning | `executionStatus` (`completed` / `failed`) is separate from learner `verdict`; infra failures never map to `WA` | **ALIGNED** (`fromM6JudgeResult`) |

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
