# CS1QA mini: 20 low-cost cases

Legacy code dataset, retained for explicit runs. The default is now
[Python Theory Mini](../python-theory-mini/README.md).

Source: [CS1QA](https://github.com/cyoon47/CS1QA), pinned commit
`80e2bfc7426a75b4c672452216cfcd4d3028065d`.
Citation: Lee, Seonwoo and Oh, **CS1QA**, NAACL 2022,
https://aclanthology.org/2022.naacl-main.148/.
The upstream MIT notice is preserved in `LICENSE`.

- `dataset.json`: 12 answerable classroom questions and 8 derived refusal cases.
- `corpus.json`: only the 12 included source snippets as Markdown, about 8.5 KB.
- `provenance.json`: upstream split, zero-based JSONL row, source-code hashes,
  lab/task family, asker role, transformations, and upstream-file SHA-256 values.

Each split has exactly 10 cases: 6 answerable, 4 unsupported. Calibration sources
come from upstream `dev_cleaned.jsonl`; test sources come from `test_cleaned.jsonl`,
under `data/final/cleaned/equal/`. Lab/task families do not cross the two local
splits. This is a tiny curated convenience sample, not the official CS1QA score.
Questions remain English as distributed; no translation or model calls were used.
The original classroom questioners include students and teaching assistants;
this is not a claim that all 20 questions were independently written by learners.

## Refusal cases and labels

All questions are explicitly scoped to a snippet ID. For 8 negative cases the
requested snippet is withheld from the **entire** corpus, not just from a single
retrieved context. A similar function in another snippet is not a valid source.
These negative labels are our transformation, not an original CS1QA annotation.
This makes absence testable despite related Python examples elsewhere in the
corpus, but also makes the task more artificial than unrestricted student QA.

Positive code is copied as source evidence only; reference answers and questions
must never be indexed. References were manually clarified where the upstream
wording was inaccurate: return values are integers rather than literal Booleans;
`harvest2` picks rather than drops; the two distance formulas increase and
decrease respectively. Reference corrections are not a claim of independent
instructor review. The external cs1robots/world files are not bundled. Score only
behavior inferable from the included code, not unseen world layouts. No code is
executed, and the small selected text was inspected before inclusion.

## Check without API usage

From `apps/rag-service`:

```bash
bun run rag:check --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/dataset.json --out evaluation-results/cs1qa-mini
```

Checks require no provider key. Tests additionally verify that each document
produces one intact code chunk and all gold spans remain present. Thus the
corpus has 12 chunks to index, not a large external benchmark.

## Standalone evaluation

From `apps/rag-service`:

```bash
bun run rag:check --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/dataset.json
bun run rag:eval --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/dataset.json --out evaluation-results/cs1qa
```

Only `GEMINI_API_KEY` is needed for live requests. Corpus/index/cache are local;
there is no M1/M2 connection, learner token, material mapping or database server.
The corpus includes 12 code chunks; a cold run uses up to 12 document embeddings,
20 query embeddings and 20 generation calls. Embedding cache is retained across
runs, and replay makes no provider calls. Generation is not cached.

See the service [evaluation guide](../../EVALUATION.md) and
[standalone guide](../../README.md). Original `dataset.json`, source annotations,
references and provenance must never be indexed as course content. Use only the
12 code documents in `corpus.json`. Missing-source negatives remain absent from
that corpus. No official CS1QA score is claimed for this derived tiny subset.

## Questions without snippet IDs

`code-reading-probes.json` is an authored 10-case test set: 6 answerable code
questions and 4 questions that require evidence not present in the course
materials. Questions do not name a snippet ID. All cases stay in the test split;
do not use this set to tune the retrieval threshold. It reuses the 12-document
corpus, so it tests question phrasing and evidence boundaries rather than
generalization to unseen materials.

Check its schema and gold evidence without model calls:

```bash
bun run rag:check --corpus datasets/cs1qa-mini/corpus.json \
  --dataset datasets/cs1qa-mini/code-reading-probes.json
```

## Correction challenge

`correction-challenge-v1.json` is a separate, authored set of 10 answerable test
questions. Each question introduces a new mistaken name or assumption and has a
gold answer and source quote. It reuses snippets from the 12-document corpus, so
it tests generalization to new question phrasing, not to unseen course material.
All cases are in the test split; keep the retrieval threshold fixed rather than
tuning it on this set. The existing 20-case baseline is unchanged.

Check the dataset and evidence against the corpus without model calls:

```bash
bun run integration:eval --check \
  --dataset datasets/cs1qa-mini/correction-challenge-v1.json \
  --corpus datasets/cs1qa-mini/corpus.json \
  --out evaluation-results/cs1qa-correction-challenge-check
```

For a live M2/Gemini run, start the local stack and configure the required
environment as described in the [M2 evaluation guide](../../../../docs/reports/rag-ai-m2-database.md),
then run:

```bash
bun run integration:eval --live --m2-only \
  --dataset datasets/cs1qa-mini/correction-challenge-v1.json \
  --corpus datasets/cs1qa-mini/corpus.json \
  --out evaluation-results/cs1qa-correction-challenge-live
```

This makes 10 live answer-generation requests and can consume Gemini quota.
The report's calibration threshold is unavailable because this challenge set
contains no calibration cases; evaluation uses the configured current threshold.
