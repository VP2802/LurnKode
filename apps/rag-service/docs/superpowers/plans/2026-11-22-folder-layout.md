# RAG folder layout implementation plan

**Goal:** Make standalone entrypoints, HTTP, local indexing and LMS-only auth easy to find while preserving behavior.
**Spec:** [Structure research](../../../RESEARCH-STRUCTURE.md), approved by user “di chuyển đi”.
**Architecture:** Keep domain/services/ports. Put transport code in cli/http, local index adapters in infra/index, shared corpus validation in services. Keep local composition in standalone and add a shared server bootstrap.
**Tech stack:** Bun, TypeScript, Elysia, local SQLite.

## Constraints

Only apps/rag-service. Preserve CLI flags/scripts, HTTP routes/schemas, local data paths, embedding cache/index fingerprints, corpus and model configuration. No Gemini requests, commits, or changes to M2. Leave validation/port naming and test-folder regrouping for a separate change.

## Tasks

- [x] Run baseline tests.
- [x] Move standalone cli.ts/cliOptions.ts to cli/run.ts and cli/options.ts; move help text to cli/help.ts.
- [x] Move app.ts and standalone/chatRoutes.ts/server.ts to http/app.ts/chatRoutes.ts/server.ts.
- [x] Move standalone/fileIndex.ts/localVectorIndex.ts to infra/index/.
- [x] Move standalone/corpus.ts to services/corpus.ts, keeping validation imports inward to services/domain.
- [x] Move LMS app/routes and http/authentication.ts to integrations/lms/http/; split LMS conversation/course schemas from shared http/schemas.ts.
- [x] Rewrite relative imports in source, scripts and tests according to actual old/new paths; do not leave compatibility wrappers.
- [x] Add standalone/bootstrap.ts for runtime startup/cleanup. index.ts and CLI --serve call it; index.ts no longer invokes CLI orchestration.
- [x] Move evaluation thresholds constant to evaluation/config.ts so CLI options do not import file writers.
- [x] Update README, INTEGRATION/EVALUATION/research links and reading path.
- [x] Verify all imports and docs resolve, tests/typecheck/check pass, and saved trace replays without Gemini.
- [x] Smoke-test actual HTTP startup/health/shutdown with a copy of the warm index and an empty provider key.

## Validation

Use the existing behavior suite for this movement-only refactor. Run Bun test and TypeScript, rag:check, CLI/server help and invalid-port handling, and replay existing multi-quote traces to /tmp. Smoke test a temporary SQLite data directory with a copied warm index; never change the user's stored conversations or make paid requests.

## Verification results

- RAG suite: 92 passed, 4 PostgreSQL tests skipped; TypeScript passed.
- Dataset check: 12 documents/chunks, 20 cases, zero model calls.
- Existing multi-quote trace replayed to /tmp without provider calls.
- Both HTTP entrypoints served /health with 12 chunks and shut down cleanly using a copied index, temporary SQLite data and an empty Gemini key.
- Both --help entrypoints and invalid-port handling verified.
- All documentation links resolve. Static runtime import audit found no cycles, no LMS imports from the server entrypoint, and no concrete adapter imports from core services.
