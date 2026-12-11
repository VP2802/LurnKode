"""Leave one entire course out and compare the same frozen top-five candidates."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from train_reranker import features, fit, relevant

ROOT = Path(__file__).resolve().parents[2]
COURSES = ("cs1qa-mini", "python-theory-mini")


def frozen_trace(directory):
    snapshot = json.loads((directory / "reranker-candidates.json").read_text())
    corpus = (directory / "corpus.json").read_bytes()
    if sha256(corpus).hexdigest() != snapshot["corpusSHA256"]:
        raise ValueError("Frozen retrieval spans do not match this corpus")
    documents = {doc["materialId"]: doc for doc in json.loads(corpus)}
    chunks = {}
    for material_id, (start, end) in snapshot["spans"].items():
        doc = documents[material_id]
        chunks[material_id] = {
            "materialId": material_id,
            "courseId": doc["courseId"],
            "text": doc["textContent"][start:end],
        }
    observations = {
        case_id: [dict(chunks[material_id], score=score) for material_id, score in scores.items()]
        for case_id, scores in snapshot["scores"].items()
    }
    return snapshot["datasetId"], observations, snapshot["traceSHA256"]


def load(name, trace_path=None):
    directory = ROOT / "datasets" / name
    dataset = json.loads((directory / "dataset.json").read_text())
    if trace_path is None:
        dataset_id, observations, trace_hash = frozen_trace(directory)
    else:
        raw = trace_path.read_bytes()
        trace = json.loads(raw)
        dataset_id = trace["datasetId"]
        observations = {row["caseId"]: row["hits"] for row in trace["observations"]}
        trace_hash = sha256(raw).hexdigest()
    cases = dataset["cases"]
    if dataset_id != dataset["id"] or set(observations) != {q["id"] for q in cases}:
        raise ValueError("Dataset does not match trace")
    rows = []
    for case in cases:
        hits = sorted(observations[case["id"]], key=lambda h: -h["score"])
        if len(hits) != 5 or any(h["courseId"] != case["courseId"] for h in hits):
            raise ValueError("Expected five in-course candidates")
        if case["expectedStatus"] == "answered":
            rows.append((case, hits))
    return rows, trace_hash


def train(rows):
    pairs = []
    for case, hits in rows:
        positive = [features(case["question"], h) for h in hits if relevant(case, h)]
        negative = [features(case["question"], h) for h in hits if not relevant(case, h)]
        pairs.extend([a-b for a,b in zip(p,n)] for p in positive for n in negative)
    return fit(pairs), len(pairs)


def evaluate(rows, weights):
    ranks = []
    for case, hits in rows:
        def score(hit):
            return sum(x*w for x,w in zip(features(case["question"], hit), weights))
        def rank(order):
            return next((i for i,h in enumerate(order,1) if relevant(case,h)), None)
        ranks.append({"case": case["id"], "vector": rank(hits),
                      "reranked": rank(sorted(hits, key=score, reverse=True))})
    metrics = {key: {"top1": sum(r[key] == 1 for r in ranks),
                     "mrr": sum(1/r[key] for r in ranks if r[key])/len(ranks)}
               for key in ("vector", "reranked")}
    return {"questions": len(rows), "metrics": metrics, "ranks": ranks}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--cs1qa-trace", type=Path, help="Use a fresh CS1QA evaluation trace")
    parser.add_argument("--python-theory-trace", type=Path, help="Use a fresh Python Theory evaluation trace")
    args = parser.parse_args()
    data = {
        "cs1qa-mini": load("cs1qa-mini", args.cs1qa_trace),
        "python-theory-mini": load("python-theory-mini", args.python_theory_trace),
    }
    report = {"features": ["vector cosine", "query token coverage", "identifier coverage"],
              "traceSHA256": {name: value[1] for name,value in data.items()}, "folds": []}
    for train_course, test_course in [tuple(COURSES), tuple(reversed(COURSES))]:
        training, testing = data[train_course][0], data[test_course][0]
        if {c["courseId"] for c,_ in training} & {c["courseId"] for c,_ in testing}:
            raise ValueError("Course shared across train and evaluation")
        weights, pairs = train(training)
        fold = {"train": train_course, "test": test_course, "trainingPairs": pairs,
                "weights": weights, **evaluate(testing, weights)}
        report["folds"].append(fold)
        print(train_course, "->", test_course, pairs, fold["metrics"])
    args.output.write_text(json.dumps(report, indent=2) + "\n")
