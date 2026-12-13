"""Offline course-transfer pilot, using the existing pairwise ranker."""
import json
import math
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "scripts/integration"))
from train_reranker import fit


def load_courses():
    return json.loads((HERE / "courses.json").read_text())


def words(text):
    return re.findall(r"\w+", unicodedata.normalize("NFC", text).casefold())


def candidates(course, question):
    documents = [Counter(words(row["text"])) for row in course["lessons"]]
    query = Counter(words(question))
    def weight(token):
        df = sum(token in doc for doc in documents)
        return 1 + math.log((1 + len(documents)) / (1 + df))
    def norm(vector):
        return math.sqrt(sum((v * weight(k))**2 for k, v in vector.items()))
    result = []
    for lesson, doc in zip(course["lessons"], documents):
        shared = doc.keys() & query.keys()
        dot = sum(doc[k] * query[k] * weight(k)**2 for k in shared)
        cosine = dot / max(1e-12, norm(doc) * norm(query))
        bigrams = set(zip(words(question), words(question)[1:]))
        tokens = words(lesson["text"])
        phrases = set(zip(tokens, tokens[1:]))
        result.append((lesson["id"], [cosine, len(shared)/max(1,len(query)),
                                      len(bigrams & phrases)/max(1,len(bigrams))]))
    return result


def train(courses):
    seen_docs, seen_questions, names = set(), set(), set()
    pairs = []
    for course in courses:
        if course["course"] in names:
            raise ValueError("Duplicate course")
        names.add(course["course"])
        for lesson in course["lessons"]:
            key = tuple(words(lesson["text"]))
            if key in seen_docs:
                raise ValueError("Duplicate material")
            seen_docs.add(key)
            for question in lesson["questions"]:
                key = tuple(words(question))
                if key in seen_questions:
                    raise ValueError("Duplicate question")
                seen_questions.add(key)
                if course["split"] == "train":
                    items = dict(candidates(course, question))
                    positive = items.pop(lesson["id"])
                    pairs.extend([a-b for a,b in zip(positive,negative)]
                                 for negative in items.values())
    return fit(pairs), len(pairs)


def evaluate(course, weights):
    ranks = []
    for lesson in course["lessons"]:
        for question in lesson["questions"]:
            items = candidates(course, question)
            items.sort(key=lambda row: (-sum(a*b for a,b in zip(row[1],weights)), row[0]))
            ranks.append(next(i for i,(key,_) in enumerate(items,1) if key == lesson["id"]))
    return {"questions": len(ranks), "top1": ranks.count(1),
            "mrr": round(sum(1/r for r in ranks)/len(ranks),4), "ranks": ranks}


if __name__ == "__main__":
    courses = load_courses()
    weights, pairs = train(courses)
    result = {"features": ["tfidf_cosine","query_token_coverage","query_bigram_coverage"],
              "weights": weights, "training_pairs": pairs, "courses": {}}
    for course in courses:
        result["courses"][course["course"]] = {
            "split": course["split"], "tfidf": evaluate(course,[1,0,0]),
            "trained": evaluate(course,weights)}
    (HERE / "result.json").write_text(json.dumps(result,indent=2)+"\n")
    for name,row in result["courses"].items():
        print(name,row["split"], row["tfidf"]["top1"],row["trained"]["top1"],row["trained"]["mrr"])
