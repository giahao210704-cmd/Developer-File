import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

from allocation.engine import DataError, calculate, demo, read_sources
from allocation.service import Conflict, PlanningService


class AllocationTests(unittest.TestCase):
    def setUp(self):
        self.data = demo()

    def test_base_plan_and_score_evidence(self):
        p = calculate(self.data)
        self.assertEqual(
            (p["demand"], p["allocated"], p["minimum"], p["gap"]), (13000, 10000, 6440, 3000)
        )
        first, partial = p["rows"][0], p["rows"][6]
        self.assertEqual(first["name"], "Meridian Health")
        self.assertEqual(
            first["points"], dict(strategic=30, revenue=24, sla=19, probability=14.4, urgency=9)
        )
        self.assertEqual(first["score"], 96.4)
        self.assertEqual(partial["allocated"], 600)
        self.assertIn("510 committed units plus 90", partial["reason"])
        self.assertEqual(p["regions"][0]["share"], 35.3)
        self.assertEqual(p["regions"][0]["priorShare"], 38.4)
        for row in p["rows"]:
            self.assertAlmostEqual(sum(row["points"].values()), row["score"])
            self.assertIn(f"#{row['rank']}", row["reason"])

    def test_rounding_and_conservation(self):
        for supply in [0, 1, 2, 31, 5300, 6439, 6440, 6441, 10000, 12999, 13000, 16000]:
            with self.subTest(supply=supply):
                p = calculate(self.data, supply)
                self.assertEqual(p["allocated"], min(supply, p["demand"]))
                self.assertEqual(sum(r["allocated"] for r in p["regions"]), p["allocated"])
                self.assertEqual(sum(r["risk"] for r in p["rows"]), max(6440 - supply, 0))
                for r in p["rows"]:
                    self.assertTrue(0 <= r["allocated"] <= r["demand"])
                    if supply < 6440:
                        self.assertLess(abs(r["minimum"] * supply / 6440 - r["allocated"]), 1)
                    else:
                        self.assertGreaterEqual(r["allocated"], r["minimum"])

    def test_equal_scores_order_by_id(self):
        for key in ["contracts", "sales", "orders", "accounts"]:
            row = self.data[key][0]
            self.data[key][1] = {**row, "id": self.data[key][1]["id"]}
            self.data[key].reverse()
        self.assertEqual(
            [r["id"] for r in calculate(self.data)["rows"][:2]], ["AC-1021", "AC-1022"]
        )

    def test_zero_demand(self):
        for r in self.data["orders"]:
            r["demand"] = 0
        for r in self.data["contracts"]:
            r["minimum"] = 0
        p = calculate(self.data, 999)
        self.assertEqual(p["surplus"], 999)
        self.assertEqual(p["coverage"], 0)
        self.assertTrue(p["warnings"])

    def test_missing_critical_and_conflicts(self):
        for source in ("accounts", "contracts", "stock", "orders"):
            with self.assertRaises(DataError):
                calculate({k: v for k, v in self.data.items() if k != source})
        for value in (-1, True, 3.2, "100", 10**11):
            with self.assertRaises(DataError):
                calculate(self.data, value)
        self.data["contracts"][0]["minimum"] = 999999
        with self.assertRaises(DataError):
            calculate(self.data)
        self.data = demo()
        self.data["orders"].append(self.data["orders"][0])
        with self.assertRaisesRegex(DataError, "Duplicate"):
            calculate(self.data)

    def test_timeout_fallback(self):
        def fetch(key):
            if key == "sales":
                raise TimeoutError
            return self.data[key]

        p = calculate(read_sources(fetch))
        self.assertTrue(p["warnings"])
        self.assertTrue(
            all(r["points"]["probability"] == r["points"]["revenue"] == 0 for r in p["rows"])
        )
        with self.assertRaises(DataError):
            read_sources(lambda _: (_ for _ in ()).throw(TimeoutError()))

    def test_negative_and_outlier_inputs(self):
        self.data["sales"][0]["revenue"] = 10**11
        self.assertEqual(calculate(self.data)["rows"][0]["points"]["revenue"], 25)
        self.data["sales"][0]["probability"] = 102
        with self.assertRaises(DataError):
            calculate(self.data)


class DecisionTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "plan.db"
        self.svc = PlanningService(self.db)
        self.svc.execute()
        self.approve = {"revision": 1, "action": "approve", "reason": "Covered."}

    def test_reject_or_approve_once(self):
        def decide(_):
            try:
                return self.svc.execute(self.approve)["status"]
            except Conflict:
                return "conflict"

        with ThreadPoolExecutor(2) as pool:
            self.assertCountEqual(pool.map(decide, range(2)), ["Approved", "conflict"])
        self.assertEqual(len(self.svc.execute()["history"]), 2)
        with self.assertRaises(Conflict):
            self.svc.execute({**self.approve, "revision": 2})

    def test_roles_and_redaction(self):
        for role in ("viewer", "planner"):
            with self.assertRaises(PermissionError):
                PlanningService(self.db, role).execute({**self.approve, "role": "admin"})
        p = PlanningService(self.db, "reviewer").execute(
            {**self.approve, "reason": "Reviewed me@example.com"}
        )
        self.assertNotIn("me@example.com", p["reason"])
        self.assertEqual(p["status"], "Approved")

    def test_recalculation_guard(self):
        p = self.svc.execute({"revision": 1, "action": "recalculate", "available": 6000})
        self.assertEqual(p["risk"], 440)
        with self.assertRaises(DataError):
            self.svc.execute({**self.approve, "revision": 2})
        result = self.svc.execute({**self.approve, "revision": 2, "action": "reject"})
        self.assertEqual(result["status"], "Rejected")
        self.assertEqual(len(result["history"]), 3)

    def test_unavailable_source_does_not_replace_current_plan(self):
        self.svc.loader = lambda: ({}, "Bad data")
        with self.assertRaises(DataError):
            self.svc.execute({"revision": 1, "action": "recalculate", "available": 1})
        self.assertEqual(self.svc.execute()["revision"], 1)
