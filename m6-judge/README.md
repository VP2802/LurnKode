# M6 Judge Service

Microservice chấm code sandbox cho LurnKode (xem thiết kế chi tiết tại [`docs/M6`](../docs/M6)):

```
M3 Assessment (or Mock M3) ──POST──► judge-api ──► Postgres (submission + private snapshot + outbox)
                                                      │
                                          judge-dispatcher (outbox → BullMQ, result outbox → callback)
                                                      │
                                               Redis / BullMQ (ids only)
                                                      │
                                                judge-worker ──► Docker sandbox (python / cpp runner)
                                                      │
                                              result + callback outbox ──► M3 /internal/v1/judge-results
```

## Run it

### 1. Standalone mode (M6 + Mock M3 UI)

```bash
cd m6-judge
docker compose up -d --build     # postgres (5434), redis (6381), runner images, api, dispatcher, worker, mock-m3
open http://localhost:3000       # UI: submit Python / C++ and watch verdicts arrive via callback
bun run smoke                    # CLI smoke test (Python AC/WA, C++ CE, /ready, /events, /ops/summary)
```

### 2. Integration mode (alongside Root stack + M3 Assessment Service)

Xem chi tiết tại [`docs/M6/integration-runbook.md`](../docs/M6/integration-runbook.md):

```bash
docker compose -f m6-judge/docker-compose.yml -f m6-judge/docker-compose.integration.yml up -d --build
```

| Service | Host Port | Notes |
|---|---|---|
| `judge-api` | `4000` | Internal REST API + `/health` + `/ready` |
| `mock-m3` (standalone only) | `3000` | Disabled in integration overlay |
| `postgres` / `redis` | `5434` / `6381` | Configurable via `M6_PG_PORT` / `M6_REDIS_PORT` (avoids colliding with Root `5432`/`6379` and M3 `5433`/`6380`) |

Dev credentials (compose only): `dev-m3-token` (`submit,read`), `dev-ops-token` (`read`), callback `dev-callback-token`.

## API Endpoints

| Method | Path | Auth / Scope | Purpose |
|---|---|---|---|
| `GET` | `/health` | None | Liveness probe |
| `GET` | `/ready` | None | Readiness probe (verifies Postgres connectivity) |
| `POST` | `/internal/v1/judge-submissions` | Bearer (`submit`) | Submit Python/C++ code asynchronously (`202` / `200` replay / `409`) |
| `GET` | `/internal/v1/judge-submissions/:id` | Bearer (`read`) | Poll submission status and final verdict |
| `GET` | `/internal/v1/judge-submissions/:id/events` | Bearer (`read`) | Query technical integrity events (`timeout_enforced`, `memory_limit_exceeded`, …) |
| `GET` | `/internal/v1/ops/summary` | Bearer (`read`) | Aggregate submission counts and outbox/dead-letter backlog |

## Tests (TDD)

```bash
bun install
bun run typecheck
bun test tests/unit                        # pure logic + API observability + fake sandbox
bun run test:cov                           # unit coverage
docker compose up -d postgres redis
DATABASE_URL=postgres://judge:judge@localhost:5434/judge REDIS_URL=redis://localhost:6381 bun test tests/integration
docker compose up -d --build
bun run smoke
bun test tests/e2e/e2e.test.ts             # standalone E2E via mock-m3
M3_E2E_URL=http://localhost:4003 bun test tests/e2e/m3-m6.e2e.test.ts   # live M3 <-> M6 E2E
```

## What is implemented

- **Async submission** with `Idempotency-Key` (202 / 200 + `Idempotent-Replay` / 409), `clientSubmissionId` uniqueness, server-side limit ceilings (`1 CPU`, `128 MB`, `3000 ms`), size limits, error envelope, no source/test echo.
- **Transactional outbox** for enqueue and for result callbacks; leased rows, retry with backoff + jitter, dead-letter rows (never deleted), reconciler for stuck submissions.
- **At-least-once safe worker**: atomic claim, no second final result/callback, retryable infra failures requeue, exhausted → `failed/RETRY_EXHAUSTED` (never `WA`).
- **Docker sandbox**: `--network none`, non-root, read-only rootfs, bounded exec tmpfs, CPU/memory/pids/output limits, caps dropped, `no-new-privileges`, argv arrays only, nothing mounted, container removed on every path. Code is passed over stdin (no bind mounts).
- **C++ & Python**: separate compile step for C++ → `CE` with redacted/bounded message; OOM exit 137 maps to `RTE` + technical event `memory_limit_exceeded` (aligned with M3 contract v1.0).
- **Observability & Integrity**: `/ready`, `/internal/v1/judge-submissions/:id/events`, `/internal/v1/ops/summary`, and `scripts/smoke.ts`.
