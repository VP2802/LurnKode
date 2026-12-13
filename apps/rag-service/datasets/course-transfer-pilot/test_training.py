import unittest
from copy import deepcopy
from train import train, load_courses

class TransferTest(unittest.TestCase):
    def test_heldout_labels_do_not_change_weights(self):
        courses = load_courses()
        before = train(courses)
        edited = deepcopy(courses)
        for course in edited:
            if course["split"] != "train":
                course["lessons"].reverse()
                for lesson in course["lessons"]:
                    lesson["questions"] = ["Câu hỏi mới " + lesson["id"]]
        self.assertEqual(before, train(edited))

    def test_duplicate_material_is_rejected_across_courses(self):
        courses = load_courses()
        courses[-1]["lessons"][0]["text"] = courses[0]["lessons"][0]["text"]
        with self.assertRaises(ValueError):
            train(courses)
