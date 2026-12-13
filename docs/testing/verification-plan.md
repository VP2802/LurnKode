# LurnKode — System Verification Plan

> **CO3103 · Programming Integration Project · Semester 261 (HK261) · HCMUT (Fifty Fifty)**  
> **Scope:** Full-stack verification across M1 (Auth & Gateway), M2 (LMS Core), M3 (Assessment), M4 (RAG AI Tutor), M5 (Next.js UI), and M6 (Code Judge & Integrity)  
> **Related Evidence:** [`cnpm-system-test-report.md`](./cnpm-system-test-report.md) · [`../M6/system-readiness-scorecard.md`](../M6/system-readiness-scorecard.md) · [`../Final report - DATH/main.pdf`](../Final%20report%20-%20DATH/main.pdf)

---

## 1. Verification Objectives & Environments

This plan defines the verification strategy, test tiers, acceptance criteria, and exact reproduction procedures used to validate **LurnKode** prior to final submission and live demonstration.

| Environment                      | Topology & Constraints                                                                                                                              | Verification Purpose                                                                                                          |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **1. GitHub Actions CI**         | `ubuntu-24.04` (`.github/workflows/ci.yml`, `m6-judge.yml`)                                                                                         | Automated typecheck, lint, unit tests, DB integration, Next.js build (17 routes), and Docker runner tests on every push/PR.   |
| **2. Local Docker Compose**      | Full M1–M6 stack (`:3001`, `:8000`, `:4003`, `:4004`, `:4000`) + PostgreSQL 16 (`pgvector`) + Redis 7, seeded via `scripts/seed-production-demo.ts` | Cross-module integration, RBAC/IDOR checks, Playwright E2E suites, and local latency/memory profiling.                        |
| **3. Resource-Capped Container** | `m6-judge` constrained to `--cpus="0.1" --memory="512m"`, `M6_COMBINED_MODE=true`, `M6_SANDBOX_MODE=subprocess`                                     | Stress testing (Benchmarks B1 & B2), `cgroup memory.peak` profiling, and breaking-point validation matching Render Free Tier. |
| **4. Live Render Production**    | `https://lurnkode-ui.onrender.com` + 4 backend Render services + managed PostgreSQL & Redis                                                         | Post-deploy smoke testing across all 5 services, TLS/CORS, cold-start behavior, and live end-to-end demo readiness.           |

---

## 2. Four-Tier Testing Pyramid & Reproduction Commands

### Tier 1 — Static Analysis & Deterministic Unit Tests

Run locally without external secrets (M1's preload harness generates ephemeral 2048-bit RS256 keys automatically):

```bash
# M1 & M2 Core API (243 M1 unit/integration + 14 M2 integration tests)
cd apps/api && bun run typecheck
bun test tests/unit tests/integration tests/m2-learning --coverage

# M3 Assessment Service (77 unit tests incl. PrecheckService & partially_correct)
cd ../../apps/assessment-service && bunx tsc --noEmit && bun test

# M4 RAG Service (29 test files, 106 unit & regression tests)
cd ../rag-service && bun run typecheck && bun test

# M5 Frontend UI (TypeScript, ESLint, 40 unit tests, 17-route production build)
cd ../web/lurnkode-ui && bunx tsc --noEmit && bun run lint && bun test && bun run build

# M6 Code Judge (101 unit tests with coverage)
cd ../../m6-judge && bun run typecheck && bun test tests/unit --coverage
```

### Tier 2 — Service & PostgreSQL Integration Tests

- **M1/M2:** Drizzle SQL migrations (`0000`–`0003`), advisory lock (`641907321`) for last-admin protection, sequential lesson unlocking, monotonic progress, and `m2.test.ts` (14/14).
- **M3 PostgreSQL Persistence:** Real Drizzle repository tests against PostgreSQL (4/4):
  ```bash
  cd apps/assessment-service
  TEST_DATABASE_URL="postgresql://lurnkode_user:lurnkode_password@127.0.0.1:5432/lurnkode_db" bun run test:db
  ```
- **M6 Outbox & Queue Durability:** Transactional `judge_outbox` enqueueing, BullMQ worker claim/retry, and callback delivery recovery (`m6-judge.yml`).

### Tier 3 — Cross-Module Contract & E2E Tests

- **M1 Gateway ↔ M3/M4:** Verify spoofed `X-User-*` / `X-Internal-*` header stripping, `/internal/*` external blocking (`403`), independent RS256 JWKS verification in M3/M4, and constant-time `X-Internal-Service-Key` validation.
- **M3 ↔ M6 Asynchronous Judging:** `m3-m6.e2e.test.ts` validating `AC`, `WA`, `TLE`, `CE`, `RTE`, hidden test redaction (`hiddenLeaked = false`), and idempotent callback delivery.

### Tier 4 — Browser E2E Suites (Playwright)

Five end-to-end specs under `apps/web/lurnkode-ui/tests/e2e/`:

- `learner-core-flow.e2e.ts` (catalog, enroll, sequential lessons, progress)
- `instructor-studio-flow.e2e.ts` (course builder, materials, publishing, quizzes)
- `learner-assessment-judge-flow.e2e.ts` (timed quiz, F5 `Resume Quiz`, `Run Sample Tests`, code verdicts)
- `learner-ai-tutor-flow.e2e.ts` (course-scoped Q&A, clickable citations, OOS refusal)
- Route guards & role isolation (`route-guard.test.tsx` + Admin/Studio E2E verification)

---

## 3. Requirement-to-Verification Traceability

| ID        | User Story / Requirement                       | Target Modules | Verification Method                                                      | Verified Status |
| --------- | ---------------------------------------------- | -------------- | ------------------------------------------------------------------------ | --------------- |
| **Core**  | Auth, RBAC, curriculum hierarchy, progress     | M1, M2         | M1 (243/243) + M2 `m2.test.ts` (14/14)                                   | **PASS**        |
| **US-01** | Register and access an account                 | M1, M5         | M1 auth/session/token tests + `route-guard.test.tsx`                     | **PASS**        |
| **US-02** | Find and progress through a course             | M2, M5         | M2 `m2.test.ts` + `learner-core-flow.e2e.ts`                             | **PASS**        |
| **US-03** | Create and publish learning content            | M2, M3, M5     | M2 (14/14) + M3 (81/81) + `instructor-studio-flow.e2e.ts`                | **PASS**        |
| **US-04** | Complete assessments and receive code verdicts | M3, M6, M5     | M3 (81/81) + M6 (101/101 + E2E) + `learner-assessment-judge-flow.e2e.ts` | **PASS**        |
| **US-05** | Ask questions grounded in course materials     | M4, M2, M5     | M4 (106/106 + Mixed Tutor v2) + `learner-ai-tutor-flow.e2e.ts`           | **PASS**        |
| **US-06** | Discuss, report content, and monitor learning  | M2, M5         | M2 `m2.test.ts` + M5 Admin views & unit tests (40/40)                    | **PASS**        |
| **US-07** | Use workflows appropriate to one's role        | M1, M5         | M1 RBAC/gateway tests + M5 (40/40 + 5 Playwright E2E)                    | **PASS**        |

---

## 4. Advanced Components Verification

### 4.1 M4 Evidence-Based AI Tutor (RAG)

- **Dataset:** **Mixed Tutor v2** (`apps/rag-service/datasets/mixed-tutor-v2/dataset.json`) — 40 English cases split evenly into 20 calibration and 20 test cases (12 Python theory, 12 CS1QA code-reading, 8 missing-snippet refusals, 8 topical/policy refusals), plus historical comparison against **Mixed Tutor v1** (32 Vietnamese cases).
- **Criteria:** `Hit@5`, `Precision@5`, `Recall@5`, `MRR@5`, valid citation verification, `OOS passing retrieval gate`, `Correct refusal with zero citations`, and dual LLM-as-a-judge semantic grading (Gemini 3.1 Flash Lite & OpenAI Codex).
- **Verified Outcome:** `Hit@5 = 24/24`, `MRR@5 = 0.951`, `24/24` answered with valid citations, `16/16` OOS refusals with zero citations (`OOS passing retrieval gate` reduced from `15/16` in v1 to `2/16` in v2).

### 4.2 M6 Automated Code Assessment & Integrity

- **Functional & Adversarial Suite:** Verify 100% Python 3 & C++20 verdict accuracy (`AC`, `WA`, `TLE`, `CE`, `RTE`), secret isolation (`os.environ` probe returns zero service secrets), OOM/fork-bomb containment via `prlimit`/cgroups, and 100% `/tmp/judge-*` cleanup.
- **Render Free Tier Stress Benchmarks (`0.1 vCPU / 512 MiB`):**
  - **Benchmark B1 (5 concurrent heavy C++ `<bits/stdc++.h>` jobs):** Identified 325.2 MiB peak RAM / 41.2s compile bottleneck $\to$ tuned `M6_COMPILE_TIMEOUT_MS=60000` and `lockDuration=180000`.
  - **Benchmark B2 (10 concurrent users $\times$ 15 tests = 150 runs, standard headers):** `10/10` exact verdicts, `0` stalled jobs, `147.2 MiB` peak RAM (28.7%), `355/355` `/ready` healthchecks `200 OK`.

---

## 5. Security & Non-Functional Verification Checklist

| Category                   | Verification Case                                                              | Acceptance Criterion                                                                   | Result   |
| -------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | -------- |
| **RBAC**                   | Learner/Instructor accessing `/admin/*` or `/api/v1/admin/*`                   | UI redirects safely; API returns HTTP `403`                                            | **PASS** |
| **IDOR**                   | Instructor B mutating Instructor A's course or quiz                            | Backend rejects with HTTP `403`                                                        | **PASS** |
| **Data Redaction**         | Learner fetching active assessment payload                                     | `correctOptionIds` and `hiddenTestCases` stripped (`leaked = false`)                   | **PASS** |
| **Injection**              | XSS in search/discussion, SQLi in catalog search, Prompt Injection in AI Tutor | Escaped/parameterized safely; AI returns `out_of_scope` without leaking prompt         | **PASS** |
| **Usability & Responsive** | Desktop `1280×800` & Mobile `390×844` viewports across all 3 roles             | Sidebar collapses to mobile drawer, 100% English UI, `0 console.error` / `0 pageerror` | **PASS** |

---

## 6. Post-Deploy Production Smoke Test (Render)

Executed directly against `https://lurnkode-ui.onrender.com` and supporting Render services (full log in [`cnpm-system-test-report.md`](./cnpm-system-test-report.md), Section 5):

1. **Service Health:** All 5/5 Render services return `200 OK` (warm latency `208–236 ms`).
2. **Learner Flow:** Login $\to$ Catalog $\to$ Lesson $\to$ Quiz `Run Sample Tests` (`CE` caught + `AC` passed) $\to$ F5 `Resume Quiz` $\to$ Submit (`Incorrect`, `Partially Correct`, `Correct` + `Test Case Breakdown` redacting hidden I/O) $\to$ Auto-unlock next lesson $\to$ AI Tutor (citations + cross-course isolation + prompt-injection refusal).
3. **Admin & Studio Flow:** User management, category CRUD (`ON DELETE SET NULL`), moderation reports, Studio course/quiz management, two-way Admin $\leftrightarrow$ Studio navigation, and Live M3 Gradebook.
4. **Telemetry:** `0 console.error`, `0 pageerror`, `0` unexpected `4xx/5xx` responses.

---

## 7. Release Exit Criteria

A build is approved for final submission and live demo when:

- [x] **100% automated tests pass** (`M1: 243/243`, `M2: 14/14`, `M3: 81/81`, `M4: 106/106`, `M5: 40/40 + 5 E2E`, `M6: 101/101`) with `0` TypeScript errors and `0` ESLint errors.
- [x] **0 open Critical, Major, or Minor/UX defects** in the Bug Log.
- [x] **Live production deployment accessible** on Render with verified demo accounts across all three roles.
- [x] **All deliverables consistent** across code, Final Report PDF, README, and test evidence.
