import json
import unittest
from collections import Counter
from unittest.mock import patch

from control import widgets
from control.operating import TEAMS, Access
from control.pillars import records
import test_pillars


class WidgetEngine(unittest.TestCase):
    def setUp(self):
        self.api = test_pillars.BusinessRuns()
        self.api.setUp()
        self.addCleanup(self.api.doCleanups)

    def test_all_contracts_renderable(self):
        self.assertEqual(
            Counter(g["domain"] for g in widgets.GROUPS), dict(erp=7, scm=10, talent=10, cx=10)
        )
        self.assertTrue(all(len(g["widgets"]) == 4 for g in widgets.GROUPS))
        self.assertEqual(set(widgets.REGISTRY), set(widgets.SAMPLES))
        self.assertEqual(len(widgets.REGISTRY), 148)
        for domain, team in TEAMS.items():
            panels = self.api.call("widgets", domain=domain)["panels"]
            self.assertEqual(panels, widgets.offline_snapshot(domain, 0)["panels"])
            self.assertEqual(len(panels), 28 if team == "ERP" else 40)
            self.assertEqual({p["patternId"] for p in panels}, widgets.KINDS)
            for p in panels:
                self.assertTrue(p["widgetId"].startswith(team.lower() + "."))
                self.assertNotIn(p["source"], ["missing", "invalid"])
                result = self.api.call(
                    "widgets", domain=domain, operation="analysis", widgetId=p["widgetId"]
                )
                self.assertEqual(result["widget"], p)
                self.assertTrue(result["text"])

    def test_revenue_cost_and_site_consistency(self):
        r = self.api.call(
            "widgets",
            domain="erp",
            operation="analysis",
            widgetId="erp.overview.revenue",
            locale="vi-VN",
        )
        self.assertIn("8,4 tỷ ₫", r["text"])
        self.assertIn("6,3 tỷ ₫", r["text"])
        for site in (0, 1):
            data = self.api.call("widgets", site=site, widgetId="scm.inventory.stock_level")["panels"][0]
            self.assertEqual(
                [p["value"] for p in data["points"]], [r["stock"] for r in records("scm", site)]
            )
        self.assertEqual(
            self.api.store.db.execute("select count(*) from studio_widget_access").fetchone()[0], 3
        )
        self.assertFalse(self.api.call("history")["runs"])

    def test_read_cannot_invoke_tool_or_cross_pillars(self):
        for bad in [
            dict(widgetId="erp.overview.revenue"),
            dict(widgetId="scm.unknown"),
            dict(recordId="other"),
            dict(tool="foreign"),
            dict(sql="SELECT 1"),
            dict(operation="approve"),
            dict(patternId="custom"),
            dict(operation="export"),
        ]:
            with self.assertRaises((PermissionError, ValueError)):
                self.api.call("widgets", **bad)
        self.assertEqual(
            self.api.store.db.execute("select count(*) from studio_widget_access").fetchone()[0], 0
        )

    def test_scoped_facts_never_fall_back_to_samples(self):
        r = records("scm", 0)[0]
        other = records("scm", 0)[1]
        key = "scm.overview.inventory_value"

        def call(owner="owner", scope=r["id"], machine=False, grants=frozenset({"SCM_WIDGET_READ"})):
            with self.api.store.transaction() as cur:
                access = Access(scope=frozenset(["0:" + scope]), machine=machine)
                return widgets.handle(
                    cur, owner, access, "scm", 0, [r], 3, {"recordId": r["id"]}, grants
                )["panels"]

        with self.api.store.transaction() as cur:
            for name, record, amount in (
                ("owner", r["id"], 43),
                ("owner", other["id"], 44),
                ("second", r["id"], 91),
            ):
                cur.execute(
                    "INSERT INTO studio_widget_fact VALUES(?,?,?,?,?,?,?)",
                    (
                        name,
                        "scm",
                        0,
                        key,
                        record,
                        1,
                        json.dumps(
                            dict(version="1.0.0", unit="M", points=[dict(label="T1", value=amount)])
                        ),
                    ),
                )
        self.assertTrue(all(not p["points"] for p in call("third")))
        self.assertEqual(len(call(grants={key + ".read"})), 1)
        with self.assertRaises(PermissionError):
            call(grants={"ERP_WIDGET_READ"})
        self.assertEqual(call()[0]["points"][0]["value"], 43)
        self.assertEqual(call("second")[0]["points"][0]["value"], 91)
        for bad in [dict(scope=other["id"]), dict(machine=True)]:
            with self.assertRaises(PermissionError):
                call(**bad)
        with self.api.store.transaction() as cur:
            cur.execute("UPDATE studio_widget_fact SET payload='{}'")
        self.assertEqual(call()[0]["source"], "invalid")

    def test_invalid_points_isolated(self):
        def edge(a, b):
            return dict(label=a, target=b, value=1)

        bad = [edge("one", "two"), edge("two", "one")]
        with patch.dict(widgets.SAMPLES, {"cx.sales.sales_pipeline": bad}):
            panels = self.api.call("widgets", domain="cx")["panels"]
            self.assertEqual(
                [p["widgetId"] for p in panels if p["source"] == "invalid"], ["cx.sales.sales_pipeline"]
            )
        for point in [
            dict(label="Q1", value=float("nan")),
            dict(label="x", value=True),
            dict(label="x", value=1, command="start"),
        ]:
            with self.assertRaises(ValueError):
                widgets.validate_points("erp.overview.revenue", [point])

    def test_etl_scope_versions_and_rollback(self):
        from control.widget_ingest import ingest
        from control.storage import Conflict

        owner = "e" * 64
        store = self.api.store
        row = dict(
            ownerId=owner,
            site=0,
            widgetId="erp.overview.revenue",
            revision=1,
            recordId="INV",
            unit="M",
            version="1.0.0",
            points=[dict(label="T3", value=44)],
        )
        ingest(store, [row])
        with self.assertRaises(Conflict):
            ingest(store, [dict(row, widgetId="erp.overview.operating_profit"), row])
        self.assertEqual(store.db.execute("SELECT COUNT(*) FROM studio_widget_fact").fetchone()[0], 1)
        with self.assertRaises(ValueError):
            ingest(store, [dict(row, revision=2, points=[dict(label="T1", value=77, recordId="COST")])])
        ingest(store, [dict(row, revision=2, points=[dict(label="T4", value=120)])])
        p = self.api.call(
            "widgets", owner=owner, domain="erp", recordId="INV", widgetId=row["widgetId"]
        )["panels"][0]
        self.assertEqual(p["source"], "database")
        self.assertEqual(p["points"], [dict(label="T4", value=120)])
