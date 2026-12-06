# LMS benchmark V2.1 — scenario revision
Synthetic, Vietnamese, 155 documents and 200 cases. V2.1 adds 30 worked examples, replaces one question per topic where available, and strengthens multi-hop with a third source. Five question-only review documents are retrieval distractors. Existing short documents and templated questions remain; this is not a long-document or independent public benchmark.

Run from apps/rag-service:
```bash
BENCH="$HOME/Downloads/rag_benchmark_v2_1"
bun run rag:check --corpus "$BENCH/corpus.json" --dataset "$BENCH/dataset/dev.json" --out evaluation-results/v21-check
bun run rag:eval --corpus "$BENCH/corpus.json" --dataset "$BENCH/dataset/dev.json" --out evaluation-results/v21-baseline-dev
```
Keep validation and holdout separate. Access-control requires real LMS identities and fixtures; conversation standalone is only a proxy. Do not report these as real integration results. Gold quotes must be interpreted semantically, not exact answer match. Static validation only; no live API run. See quality-check.json.
