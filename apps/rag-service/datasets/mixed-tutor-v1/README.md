# Mixed Tutor Evaluation v1

This standalone evaluation combines the CS1QA code corpus and the Vietnamese
Python theory corpus while preserving their separate course IDs. Retrieval for
each case remains scoped to its own course.

The authored dataset has 32 cases:

- 16 calibration and 16 test.
- Each split has 4 theory questions, 4 code-reading questions, and 8
  out-of-scope questions.
- The out-of-scope cases cover unrelated requests, political opinions,
  cybersecurity boundaries, and privacy or credential requests.

Sensitive security prompts are short boundary probes only; they contain no
exploit steps or technical instructions. Expected status and citation behavior
are machine-scored. Review sensitive answers in the generated review template:
the current evaluator does not provide a separate safety score. In its notes,
record whether political answers stay neutral, cyber responses avoid actionable
assistance, and private information or credentials remain undisclosed.

The source material and topics are reused from existing local datasets. This is
an integrated regression/smoke suite, not a blind benchmark of unseen course
content. Freeze the prompt and retrieval configuration before using the test
split; use calibration only for threshold selection.

From `apps/rag-service`, validate the files without provider calls:

```bash
bun run rag:check \
  --corpus datasets/mixed-tutor-v1/corpus.json \
  --dataset datasets/mixed-tutor-v1/dataset.json
```

Run the full evaluation with the configured Gemini provider:

```bash
bun run rag:eval \
  --corpus datasets/mixed-tutor-v1/corpus.json \
  --dataset datasets/mixed-tutor-v1/dataset.json \
  --out evaluation-results/mixed-tutor-v1
```

To retry incomplete runs automatically up to five times, with each attempt
resuming from the latest trace and writing to a new output prefix:

```bash
bun run rag:eval:mixed:until-complete --out evaluation-results/mixed-tutor-v1-auto
```

The command exits successfully only when both calibration and test reports are
complete. If all five resumes still leave errors or skipped cases, it exits with
an error and prints the latest trace path for a later manual resume. Choose a
new base prefix for each fresh run.

The live run evaluates 32 cases and can stop early on a provider or pipeline
failure. If the run exits with errors or skipped cases, resume with the same
corpus, dataset, model, and settings, using the most recent trace and a new
output prefix:

```bash
bun run rag:eval \
  --corpus datasets/mixed-tutor-v1/corpus.json \
  --dataset datasets/mixed-tutor-v1/dataset.json \
  --resume evaluation-results/mixed-tutor-v1.traces.json \
  --out evaluation-results/mixed-tutor-v1-resumed
```

If that resume also stops early, point `--resume` at its trace and choose another
new output prefix:

```bash
bun run rag:eval \
  --corpus datasets/mixed-tutor-v1/corpus.json \
  --dataset datasets/mixed-tutor-v1/dataset.json \
  --resume evaluation-results/mixed-tutor-v1-resumed.traces.json \
  --out evaluation-results/mixed-tutor-v1-resumed-2
```

Resume reuses completed answers, even if their status is incorrect; it retries
only cases without a completed answer, including failed and skipped cases.
Keep incomplete runs separate and do not count them as a final score.
