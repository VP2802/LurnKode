# Mixed Tutor v2

The suite has 40 English questions with English reference answers. Each split
(calibration and test) has six Python theory questions, six code-reading
questions and eight out-of-scope questions. The 32 translated cases retain
their v1 IDs for comparison. Each split adds two theory and two code questions.

The suite uses the [v1 corpus](../mixed-tutor-v1/corpus.json). The theory
materials are in Vietnamese and evidence quotes preserve the source language.
This exercises English answers grounded in Vietnamese theory or Python code.

Validate the dataset from `apps/rag-service`:

```bash
bun run rag:check --corpus datasets/mixed-tutor-v1/corpus.json --dataset datasets/mixed-tutor-v2/dataset.json
```

Run all 40 cases with automatic resume in a new output directory:

```bash
mkdir -p evaluation-results
run_dir=$(mktemp -d evaluation-results/mixed-tutor-v2-XXXXXX)
RAG_TOP_K=5 RAG_MIN_SCORE=0.55 bun run rag:eval:mixed:until-complete --out "$run_dir/result"
```
