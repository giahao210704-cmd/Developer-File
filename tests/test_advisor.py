import json
import unittest

from allocation.advisor import check
from allocation.engine import calculate, demo
from tools.benchmark import recommend, run


class AdvisorTests(unittest.TestCase):
    def test_timeout_or_bad_quantity_falls_back(self):
        plan = calculate(demo(), 6000)
        for fn in (
            lambda _: '{"action":"REVIEW","units":0}',
            lambda _: "not json",
            lambda _: (_ for _ in ()).throw(TimeoutError()),
        ):
            result = check(plan, fn)
            self.assertEqual((result["action"], result["units"]), ("RESTORE_MINIMUMS", 440))
            self.assertIn("Policy", result["source"])

    def test_verified_and_anonymous(self):
        def ask(prompt):
            self.assertNotIn("Meridian", prompt)
            return json.dumps({"action": "REPLENISH", "units": 3000})

        self.assertIn("verified", check(calculate(demo()), ask)["source"])

    def test_benchmark(self):
        def fake(model, prompt):
            rows = json.loads(prompt.split("Data: ")[1])
            return json.dumps({"contract_gap": sum(max(0, x - y) for x, y in rows)}), 100, 10

        output = run(
            "contract risk", "fixture", 1, fake, {"inputPerMillion": 1, "outputPerMillion": 2}
        )
        self.assertEqual((output["correct"], output["tokens"]), (4, 440))
        self.assertAlmostEqual(output["usd"], 0.00048)
        self.assertEqual(
            recommend([output, {**output, "model": "cheap", "exactMatch": 0.5, "usd": 0}]),
            "fixture",
        )
        self.assertIsNone(recommend([{**output, "usd": None}]))
