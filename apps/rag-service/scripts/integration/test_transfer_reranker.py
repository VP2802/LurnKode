import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from train_reranker import tokens
from train_transfer_reranker import load, train, evaluate


class TokensTest(unittest.TestCase):
    def test_vietnamese_tokens_keep_accents_and_ignore_snippet_ids(self):
        self.assertEqual(tokens("Biến đổi CS1QA-test-000084"), {"biến", "đổi"})


class FrozenCandidatesTest(unittest.TestCase):
    def test_bundled_candidates_reproduce_recorded_transfer_metrics(self):
        root = Path(__file__).resolve().parents[4]
        report = json.loads((root / "docs/reports/m4-cross-course-reranker.json").read_text())
        for fold in report["folds"]:
            training, train_hash = load(fold["train"], trace_path=None)
            testing, test_hash = load(fold["test"], trace_path=None)
            weights, pairs = train(training)
            self.assertEqual(train_hash, report["traceSHA256"][fold["train"]])
            self.assertEqual(test_hash, report["traceSHA256"][fold["test"]])
            self.assertEqual(pairs, fold["trainingPairs"])
            self.assertEqual(evaluate(testing, weights)["ranks"], fold["ranks"])

    def test_custom_trace_must_match_selected_dataset(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "different.traces.json"
            path.write_text('{"datasetId":"other","observations":[]}')
            with self.assertRaisesRegex(ValueError, "Dataset does not match trace"):
                load("cs1qa-mini", trace_path=path)
