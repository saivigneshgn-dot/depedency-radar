import unittest

from scheduling import Task, analyze, simulate_delay


class SchedulingTests(unittest.TestCase):
    def setUp(self):
        self.tasks = [
            Task("database", 2),
            Task("api", 4, ("database",)),
            Task("dashboard", 3, ("api",)),
            Task("checkout", 3, ("api",)),
            Task("testing", 2, ("dashboard", "checkout")),
            Task("launch", 1, ("testing",)),
            Task("help", 2, ("database",)),
        ]

    def test_parallel_critical_branches(self):
        result = analyze(self.tasks)
        self.assertEqual(result.duration, 12)
        self.assertTrue(result.timings["dashboard"].critical)
        self.assertTrue(result.timings["checkout"].critical)
        self.assertEqual(result.timings["help"].slack, 8)
        self.assertIn(("checkout", "testing"), result.critical_edges)

    def test_critical_delay(self):
        result = simulate_delay(self.tasks, "api", 2)
        self.assertEqual(result["project_delay"], 2)
        self.assertEqual(result["scenario"].duration, 14)
        self.assertEqual(set(result["affected_tasks"]), {"dashboard", "checkout", "testing", "launch"})
        self.assertEqual(self.tasks[1].duration, 4)

    def test_float_absorbs_delay(self):
        result = simulate_delay(self.tasks, "help", 5)
        self.assertEqual(result["project_delay"], 0)
        self.assertEqual(result["affected_tasks"], [])

    def test_cycle(self):
        with self.assertRaisesRegex(ValueError, "Circular"):
            analyze([Task("a", 1, ("b",)), Task("b", 1, ("a",))])

    def test_missing_and_duplicate_ids(self):
        with self.assertRaisesRegex(ValueError, "Unknown prerequisite"):
            analyze([Task("a", 1, ("missing",))])
        with self.assertRaisesRegex(ValueError, "Duplicate task ID"):
            analyze([Task("a", 1), Task("a", 2)])

    def test_milestone_and_empty_project(self):
        self.assertEqual(analyze([]).duration, 0)
        result = analyze([Task("work", 3), Task("milestone", 0, ("work",))])
        self.assertEqual(result.timings["milestone"].finish, 3)

    def test_invalid_duration_and_delay(self):
        with self.assertRaises(ValueError):
            analyze([Task("a", -1)])
        with self.assertRaises(ValueError):
            simulate_delay(self.tasks, "api", -1)
        with self.assertRaises(ValueError):
            simulate_delay(self.tasks, "missing", 1)


if __name__ == "__main__":
    unittest.main()
