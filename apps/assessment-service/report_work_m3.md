# M3 Assessment Service — Final Acceptance & Verification Report

**Module:** M3 — Assessment & Grading Microservice (`apps/assessment-service`)  
**Owner:** Nguyen Tat Dat (`2452248`)  
**Branch:** `feature/m3-assessment`  
**Status:** Completed & Verified End-to-End (PostgreSQL + Drizzle ORM + M1/M2/M6 Live Integration)

---

## 1. Key Deliverables Completed

1. **PostgreSQL + Drizzle ORM Persistence (P0 Resolved):**
   - Implemented `DrizzleAssessmentRepository` backed by the 6 dedicated PostgreSQL tables defined in `src/db/schema.ts` (`assessments`, `assessment_items`, `attempts`, `answers`, `code_submissions`, `test_results`), preserving `InMemoryAssessmentRepository` for fast offline unit testing.
   - Generated versioned Drizzle SQL migrations (`src/db/migrations/0000_glorious_the_leader.sql`) via `drizzle-kit` and wired automatic startup migration execution (`src/db/migrate.ts`) protected by a PostgreSQL advisory lock (`pg_advisory_lock(3030303)`) and startup connection retry loop.
   - Upgraded `GET /health/ready` to execute live PostgreSQL connectivity checks (`SELECT 1`), returning HTTP `200` when connected and `503` when unreachable.
2. **Transactional Concurrency & Idempotency:**
   - Implemented `recordJudgeResult()` inside a single PostgreSQL transaction with `SELECT ... FOR UPDATE` row locking on `code_submissions`, guaranteeing concurrent M6 callbacks for the same submission are serialized without duplicating `test_results` rows or double-applying scores.
   - Implemented `completeAttemptAtomically()` using conditional SQL update (`WHERE status IN ('submitted', 'grading')`), ensuring the `assessment.attempt.completed` domain event is emitted at most once even when multiple code submissions finish simultaneously.
   - Used PostgreSQL `ON CONFLICT DO UPDATE` on `unique_attempt_item_answer_idx (attempt_id, item_id)` for atomic MCQ answer updates.
3. **Anti-Cheating Data Sanitization & Security:**
   - `mapItemForLearner` strips `correctOptionIds`, reference `solution`, and all hidden test cases before responses reach learners.
   - Full M1 RS256 JWT verification via JWKS (`M1_JWKS_URL`) or static PEM (`JWT_PUBLIC_KEY`), strict RBAC (401/403), constant-time SHA-256 internal token comparison (`timingSafeEqual`), and production startup guardrails refusing in-memory storage or default secrets.
4. **Live M1 / M2 / M6 Integration & Build Hygiene:**
   - Fixed `package.json` `"typecheck": "tsc --noEmit"`, added `postgres`, `drizzle-kit`, and `typescript`, and synchronized `bun.lock` (`lockfileVersion: 1`) with Bun `1.3.14` so `bun install --frozen-lockfile` succeeds cleanly in Docker and GitHub Actions CI.
   - Enabled live M6 judge environment variables (`JUDGE_API_URL`, `JUDGE_API_TOKEN`, `JUDGE_CALLBACK_TOKEN`) in `apps/assessment-service/docker-compose.yml` with empty-string override support (`JUDGE_API_URL=""`) to retain offline `fake-judge.ts` development.
   - Added `.dockerignore` and updated `Dockerfile` to `oven/bun:1.3.14-alpine` with container `HEALTHCHECK`.
   - Upgraded `.github/workflows/ci.yml` (`assessment-m3` job) to run `bun install --frozen-lockfile`, `bun run typecheck`, `bun test --coverage`, and live PostgreSQL integration tests (`bun run test:db`) against a `postgres:16-alpine` service container.
5. **M6 Contract Sign-Off (`M3-01`–`M3-11`):**
   - Finalized retention decision (`M3-10`: 90-day retention for M6 execution snapshots/events in production) and updated all Section A items (`M3-01`–`M3-11`) in `docs/M6/review-checklist-for-m1-m3.md` to **APPROVED**.

---

## 2. Automated Test, Coverage & Live E2E Verification Evidence

### A. Static Typecheck, Unit, Contract & PostgreSQL Integration Tests

```text
$ bun run typecheck
tsc --noEmit -> 0 errors

$ TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/lurnkode_assessment bun test --coverage
✅ 78 pass, 0 fail (293 expect() calls across 10 test files)
📊 Code Coverage (M3 src/): 89.15% Functions | 95.08% Lines
```

**PostgreSQL Drizzle Integration Proofs (`drizzle.repository.integration.test.ts`):**
- Idempotent re-execution of Drizzle SQL migrations with advisory locking.
- Full data survival across closed/reopened PostgreSQL pools (simulated container restart) for assessments, JSONB items, attempts, upserted MCQ answers, code submissions, and test results.
- **8 concurrent judge callbacks** fired simultaneously via `Promise.all`: strictly `1` applied (`idempotent: false`), `7` deduplicated (`idempotent: true`), exact `test_results` row count (no duplicates), and `1` `assessment.attempt.completed` event emitted.
- **Dual programming item race test**: 2 submissions completing concurrently emit `assessment.attempt.completed` strictly once with the exact summed score.
- Safe non-UUID input handling (returns `404`/`null` cleanly without PostgreSQL `22P02` errors).

### B. Live Full-Stack E2E (M1 + M2 + M3 PostgreSQL + M6 Docker Sandboxes — Zero Dev Fallback)

```text
$ LIVE_E2E=1 bun test src/tests/e2e/full-stack.e2e.test.ts
✅ 3 pass, 0 fail (221 expect() calls) [55.14s]
  ✓ All live services ready (M1 JWKS :8000, M3 Postgres :4003, M6 Judge :4000)
  ✓ Real M1 RS256 JWT + M1 Gateway (/api/v1/assessments/*) + M2 course ownership (403 non-owner)
    + M2 enrollment enforcement (403 unenrolled learner) + sanitized learner payload
    + MCQ synchronous grading (10/10) + Python AC (20/20) + C++ AC (20/20) -> attempt completed (50/50)
  ✓ Live M6 sandbox verdict matrix:
      - Python WA  (partial credit: 1/2 tests passed -> 10/20)
      - Python TLE (infinite loop enforced by M6 timeout -> 0/20)
      - Python RTE (ZeroDivisionError -> 0/20)
      - C++ CE     (g++ compilation failure preserved as CE -> 0/20)
      - C++ RTE    (std::abort runtime crash -> 0/20)

$ cd m6-judge && M3_E2E_URL=http://localhost:4003 JUDGE_API_URL=http://localhost:4000 bun test tests/e2e/m3-m6.e2e.test.ts
✅ 1 pass, 0 fail (11 expect() calls) [4.94s]
```

**M6 Operations & Container Restart Persistence Check:**
- `GET http://localhost:4000/internal/v1/ops/summary`: `completed: 8, failed: 0, enqueuePending: 0, callbackPending: 0, callbackDead: 0`.
- Executed `docker restart lurnkode-assessment-service` -> `/health/ready` returned `200 { status: "ready", storage: "postgres", database: "connected" }` and PostgreSQL retained all 8 assessments, 13 items, 10 attempts, 2 answers, 12 code submissions, and 20 test results intact.

---

## 3. API Surface & Cross-Module Contract Alignment

| Role | Method | Endpoint | Purpose |
|---|---|---|---|
| **System** | `GET` | `/health/live`, `/health/ready` | Liveness and live PostgreSQL readiness probes |
| **Instructor** | `POST` | `/instructor/assessments` | Create draft assessment (M2 ownership checked via M1 JWT) |
| | `POST` | `/instructor/assessments/:id/items` | Add MCQ or Python/C++ programming item (M6 limit ceilings validated) |
| | `POST` | `/instructor/assessments/:id/publish` | Validate and publish assessment |
| | `GET` | `/instructor/assessments/:id` | View full assessment including answer keys and hidden test cases |
| | `GET` | `/instructor/assessments/:id/attempts` | Review learner attempts and grading results for a managed assessment |
| **Learner** | `GET` | `/learner/assessments/course/:courseId` | List assessments for a course |
| | `GET` | `/learner/assessments/:id` | View sanitized assessment items |
| | `GET` | `/learner/assessments/:id/active-attempt` | Resume an active in-progress attempt after reload |
| | `GET` | `/learner/assessments/:id/attempts` | List learner's own attempt history for an assessment |
| | `POST` | `/learner/assessments/:id/attempts` | Start attempt (M2 enrollment verified, sanitized payload returned) |
| | `GET` | `/learner/attempts/:attemptId` | Inspect attempt status, score, MCQ answers, and code submissions |
| | `POST` | `/learner/attempts/:attemptId/answers` | Submit MCQ answer (atomic upsert + instant score) |
| | `POST` | `/learner/attempts/:attemptId/code-submissions` | Dispatch code to M6 Judge (`202 Accepted`) |
| | `POST` | `/learner/attempts/:attemptId/finish` | Finish attempt (`grading` → `completed` + domain event) |
| **Internal** | `POST` | `/internal/v1/judge-results` | M6 v1.0 callback (`Authorization: Bearer <JUDGE_CALLBACK_TOKEN>`) |
| | `POST` | `/internal/judge/callback` | Dev callback for `scripts/fake-judge.ts` (`X-Internal-Token`) |

---

## 4. Cross-Module Integration Status

- **M1 (Auth & API Gateway):** Verified RS256 JWT validation against `http://api:8000/.well-known/jwks.json` and gateway proxying via `/api/v1/assessments/*`.
- **M2 (Course Service):** Verified live course ownership (`GET /api/v1/courses/:id`) and learner enrollment (`GET /api/v1/my/enrollments`) without dev fallbacks; emits `assessment.attempt.completed`.
- **M5 (Frontend UI):** Connected via `apps/web/lurnkode-ui/lib/api/assessments.ts` with locked Zod schemas and polling support via `GET /learner/attempts/:attemptId`.
- **M6 (Code Judge):** Contract v1.0 (`M3-01`–`M3-11`) **APPROVED** and verified live across Python & C++ Docker sandboxes (`AC`, `WA`, `TLE`, `CE`, `RTE`, `callbackDead: 0`).
