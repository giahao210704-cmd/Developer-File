"""Reviewed file imports use the same owner, revision, run and observation paths as manual edits."""

import unittest
from unittest.mock import patch
import test_pillars
from control.pillars import records
from control.widgets import REGISTRY
from control.widget_ingest import ingest
from control.storage import Conflict

HEADER = "widgetId,site,recordId,unit,label,value,baseline,target,status,detail\n"
REV = "erp.overview.revenue"
STOCK = "scm.inventory.stock_level"


class WidgetImports(unittest.TestCase):
    def setUp(self):
        api = test_pillars.BusinessRuns()
        api.setUp()
        self.addCleanup(api.doCleanups)
        self.call, self.store = api.call, api.store

    def preview(self, key=REV, value="782", owner="manager", state=0, source=0, **args):
        group, widget = REGISTRY[key]
        domain = group["domain"]
        record = records(domain, 0)[0]["id"]
        unit = widget["config"]["unit"]
        target = "Sales" if widget["patternId"] == "sankeyWidget" else ""
        csv = HEADER + f'{key},0,{record},{unit},T1,{value},4,{target},ok,"Tháng một, đã kiểm"\n'
        params = dict(
            domain=domain,
            recordId=record,
            widgetId=key,
            csv=csv,
            sourceRevision=source,
            stateRevision=state,
        )
        return self.call("previewImport", owner=owner, **{**params, **args})["importData"]

    def issue(self, data, domain="erp", owner="manager", rid="a" * 32):
        def call(cmd, **fields):
            return self.call(cmd, domain=domain, owner=owner, runId=rid, **fields)

        request = dict(upload=data, recordId=data["recordId"])
        first = call("start", **request)
        self.assertEqual(call("start", **request), first)
        with self.assertRaises(Conflict):
            call("start", **dict(request, upload={}))
        call("advance", revision=1)
        pending = call("advance", revision=2)
        self.assertEqual(pending["status"], "waiting")
        self.assertNotIn("transactionId", pending)
        return lambda cmd="approve", role="Approver": call(cmd, role=role, revision=3)

    def test_all_patterns_and_authoritative_projections(self):
        count = 0
        patterns = set()
        for key, (_, w) in REGISTRY.items():
            with self.subTest(key=key):
                if key == STOCK:
                    continue
                try:
                    data = self.preview(key)
                except PermissionError:
                    continue
                self.assertEqual(data["points"][0]["detail"], "Tháng một, đã kiểm")
                count += 1
                patterns.add(w["patternId"])
        self.assertEqual((count, len(patterns)), (133, 7))
        self.assertEqual(self.call("history", domain="all")["runs"], [])

    def test_approve_refresh_analysis_reimport_and_isolation(self):
        for i, key in enumerate(
            (REV, "scm.overview.inventory_value", "hcm.overview.labor_cost", "cx.overview.revenue")
        ):
            domain = REGISTRY[key][0]["domain"]
            params = dict(domain=domain, widgetId=key)

            def panel(**extra):
                return self.call("widgets", **params, **extra)["panels"][0]

            data = self.preview(key)
            decide = self.issue(data, domain, rid=str(i) * 32)
            with self.assertRaises(PermissionError):
                decide(role="Operator")
            self.assertEqual(panel()["source"], "sample")
            receipt = decide()
            self.assertEqual(receipt, decide())
            self.assertTrue(receipt["transactionId"].startswith("DEV-DATA-"))
            self.assertEqual(receipt["stateRevision"], 1)
            self.assertEqual(panel()["source"], "database")
            self.assertTrue(panel()["reviewed"])
            self.assertEqual(panel()["points"], data["points"])
            self.assertIn("782", self.call("widgets", **params, operation="analysis")["text"])
            self.assertEqual(panel(owner="other")["source"], "sample")
            self.assertEqual(panel(recordId=records(domain, 0)[1]["id"])["source"], "sample")
            change = self.preview(key, "785", state=1, source=1)
            self.issue(change, domain, rid=str(i + 4) * 32)()
            self.assertEqual(panel()["revision"], 2)
            with self.assertRaises(Conflict):
                self.preview(key, state=2, source=1)
        with self.store.transaction() as cur:
            cur.execute("SELECT COUNT(*) FROM studio_widget_fact")
            self.assertEqual(cur.fetchone()[0], 4)

    def test_corrupt_scope_and_mutation_rejected(self):
        for value in ("1e42", "-Inf", "NaN", "@bad", "1,2", "1\n2", "=1+1", ""):
            with self.assertRaises(ValueError):
                self.preview(value=value)
        for kwargs in [
            dict(csv="a,a\n1,2"),
            dict(csv="a" * 4097),
            dict(csv=HEADER),
            dict(csv=HEADER + f"{REV},0,INV,n,T1,5,3,,ok,a\n"),
            dict(csv=HEADER + f"{REV},0,COST,M,T1,4,3,,ok,a\n"),
        ]:
            with self.assertRaises(ValueError):
                self.preview(**kwargs)
        with self.assertRaises(PermissionError):
            self.preview(role="Approver")
        with self.assertRaises(PermissionError):
            self.preview("erp.accounting.period_close")
        data = self.preview()
        for kwargs in [
            dict(points=[]),
            dict(site=True),
            dict(widgetId="cx.overview.revenue"),
            dict(points=[{"label": "=bad", "value": 32}]),
            dict(points=data["points"] * 2),
            dict(points=[dict(data["points"][0], recordId="INV")]),
        ]:
            with self.assertRaises((ValueError, PermissionError)):
                self.call("start", domain="erp", recordId="INV", upload=dict(data, **kwargs))
        self.assertEqual(self.call("history", domain="erp")["runs"], [])

    def test_concurrent_etl_and_expiry(self):
        owner = "e" * 64
        data = self.preview(owner=owner)
        decide = self.issue(data, owner=owner)
        with patch("control.pillars.time.time", return_value=2**36), self.assertRaises(Conflict):
            decide()
        ingest(
            self.store,
            [
                dict(
                    ownerId=owner,
                    site=0,
                    recordId="INV",
                    widgetId=REV,
                    version=REGISTRY[REV][1]["version"],
                    unit="M",
                    revision=2,
                    points=[dict(label="T1", value=340)],
                )
            ],
        )
        with self.assertRaises(Conflict):
            decide()
        with self.assertRaises(PermissionError):
            self.preview(owner=owner, source=2)
        self.assertEqual(decide("reject")["status"], "rejected")
        self.assertEqual(self.call("load", owner=owner, domain="erp")["stateRevision"], 0)

    def test_no_expired_or_mixed_baseline(self):
        from control.widgets import panels

        other = "erp.overview.operating_profit"
        facts = {REV: [{"label": "T1", "value": 120}], other: [{"label": "T1", "value": 45}]}
        for metadata, expected in [
            ({other: {"validUntil": 1}}, None),
            ({REV: {"reviewed": True}}, None),
            ({REV: {"reviewed": True}, other: {"reviewed": True}}, 75),
        ]:
            values = panels("erp", [], [], [], facts, False, metadata=metadata)
            actual = next(v for v in values if v["widgetId"] == REV)
            self.assertEqual(actual["points"][0].get("baseline"), expected)

    def test_dev_boundary(self):
        from control.operating import Access
        from control.widget_import import permit

        for access in [
            Access(start=True, machine=True),
            Access(start=True, scope=frozenset({"0:INV"}), edit=True),
            Access(approve=True),
        ]:
            with self.assertRaises(PermissionError):
                permit(self.store, access)
        with patch.object(self.store, "backend", "adb"), self.assertRaises(PermissionError):
            permit(self.store, Access(start=True))

    def test_count_matches_site_and_product(self):
        def check(row):
            return self.call(
                "previewImport",
                widgetId=STOCK,
                recordId="CM53068",
                stateRevision=0,
                csv="\ufeffwarehouse,sku,count\r\n" + row,
            )

        for row in [
            "SCMHN,CM53068,16",
            "SCMDISFM,CM65061,16",
            "SCMDISFM,CM53068,1.3",
            "SCMDISFM,CM53068,17\nSCMDISFM,CM53068,16",
        ]:
            with self.assertRaises(ValueError):
                check(row)
        data = check("SCMDISFM,CM53068,16")
        self.assertEqual((data["field"], data["after"]), ("stock", 16))
        self.assertEqual(self.call("load")["records"][0]["stock"], 0)
