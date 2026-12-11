# Shared RAG benchmarks

Run from `apps/rag-service` with Bun installed (original run used Bun 1.4.5).

```sh
bun install --frozen-lockfile
cp -n .env.example .env
bun run typecheck
bun test
BENCH=datasets/benchmark/lite
bun run rag:check --corpus "$BENCH/corpus.json" --dataset "$BENCH/dataset.json" --out evaluation-results/lite-check
```

Dataset check does not require a provider key. For live evaluation, set your own `GEMINI_API_KEY` in `.env` and ensure the configured generation and embedding models are available to your project. Never commit keys.

```sh
bun run rag:eval --corpus "$BENCH/corpus.json" --dataset "$BENCH/dataset.json" --out evaluation-results/lite-baseline
```

- `lite`: 20 standalone cases; start here to limit quota use.
- `v1`: 100 cases; historical baseline, synthetic and small.
- `v2.1`: 200 authored cases including integration cases; use `dataset/dev.json` for tuning, `dataset/validation.json` for selection and `dataset/holdout.json` only for final evaluation. Standalone does not test real LMS access control or real multi-turn behavior. Gold answers are visible in this repository: holdout is a procedural separation, not a blind test.
- For V2.1 use `--corpus datasets/benchmark/v2.1/corpus.json --dataset datasets/benchmark/v2.1/dataset/dev.json` with the same CLI. Do not compare Lite retrieval scores directly to full corpus scores.
- Generated traces, embeddings, indexes and conversations stay local. If quota fails, check provider access and wait for quota reset; do not repeatedly rerun. Judge is optional (`bun run rag:judge`), uses additional quota.
- The legacy `benchmark-offline.mts` is an experimental TF-IDF script requiring a separate JSONL corpus; it is not the supported live benchmark workflow.

Metrics: Recall@5, Precision@5, Correctness, Faithfulness, Relevance, Completeness, Citation Accuracy, Abstention Accuracy, Security Pass Rate, Latency P95. Not all are implemented by the standalone runner; human/LLM review and integration testing are required. Do not treat runner duration as request latency.
