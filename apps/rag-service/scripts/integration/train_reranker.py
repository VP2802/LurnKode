"""Fit and evaluate a pairwise linear reranker on saved M2 retrieval candidates."""
import argparse
import json
import math
from pathlib import Path
import re
import unicodedata


def tokens(text):
    clean = re.sub(r"cs1qa-(test|dev)-\d+", "", unicodedata.normalize("NFC", text).casefold())
    return set(re.findall(r"[^\W\d_]\w*", clean))


def features(question, hit):
    # CS1QA prepends a document selector to each learner question.
    question = question.split("\n\n", 1)[1] if question.startswith("Use only snippet ") else question
    words = tokens(question)
    identifiers = {w for w in words if "_" in w}
    source = tokens(hit["text"])
    return [hit["score"], len(words & source) / max(1, len(words)),
            len(identifiers & source) / max(1, len(identifiers))]


def fit(differences):
    if not differences:
        raise ValueError("No positive/negative training pairs")
    weights = [0.0] * 3
    for _ in range(500):
        gradient = [-0.02*w for w in weights]
        for diff in differences:
            margin = sum(w*x for w, x in zip(weights, diff))
            factor = 1 / (1 + math.exp(margin))
            for i, x in enumerate(diff):
                gradient[i] += factor*x / len(differences)
        weights = [w + 0.2*g for w, g in zip(weights, gradient)]
    return weights


def relevant(item, hit):
    return any(g["materialId"] == hit["materialId"] and g["quote"] in hit["text"]
               for g in item["evidence"])


def run(dataset, trace):
    if trace["datasetId"] != dataset["id"]:
        raise ValueError("Trace and dataset differ")
    hits = {r["caseId"]: r["hits"] for r in trace["observations"]}
    splits = {split: [c for c in dataset["cases"] if c["split"] == split]
              for split in ("calibration", "test")}
    if {c["group"] for c in splits["calibration"]} & {c["group"] for c in splits["test"]}:
        raise ValueError("Group shared across training and test")
    pairs = []
    for case in splits["calibration"]:
        candidates = hits[case["id"]]
        positives = [features(case["question"], h) for h in candidates if relevant(case, h)]
        negatives = [features(case["question"], h) for h in candidates if not relevant(case, h)]
        pairs.extend([a-b for a, b in zip(p, n)] for p in positives for n in negatives)
    weights = fit(pairs)
    rows = []
    for case in splits["test"]:
        if case["expectedStatus"] != "answered":
            continue
        candidates = hits[case["id"]]
        ranked = sorted(candidates, key=lambda h: sum(w*x for w, x in zip(weights, features(case["question"], h))), reverse=True)
        def rank(items):
            return next((i for i, h in enumerate(items, 1) if relevant(case, h)), None)
        rows.append({"id": case["id"], "baseline": rank(sorted(candidates,key=lambda h:-h["score"])), "trained": rank(ranked)})
    metrics = {method: {"top1": sum(r[method] == 1 for r in rows),
                        "mrr": sum(1/r[method] for r in rows if r[method]) / len(rows)}
               for method in ("baseline","trained")}
    return {"dataset": dataset["id"], "traceCreatedAt": trace["createdAt"], "pairs": len(pairs),
            "features": ["cosine", "query_term_coverage", "identifier_coverage"], "weights": weights,
            "testSupported": len(rows), "metrics": metrics, "cases": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("trace", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = run(json.loads(args.dataset.read_text()), json.loads(args.trace.read_text()))
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
