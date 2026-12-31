import base64
import unittest
from unittest.mock import patch

import test_pillars
from control import decisions, decision_rules as rules, pillars
from control.operating import Access
from control.storage import Conflict


class DecisionCenter(unittest.TestCase):
    def setUp(self):
        helper = test_pillars.BusinessRuns()
        helper.setUp()
        self.addCleanup(helper.doCleanups)
        self.call = helper.call
        self.store = helper.store
        self.request = dict(
            recordId="0",
            topicId="cx.leads",
            inputs=dict(
                subject="Thảo Điền",
                a=300,
                b=5,
                sku="SAAS",
                months=12,
                units=10,
                need="Quản lý dịch vụ",
                consent=True,
            ),
        )

    def act(self, op, **kw):
        kw.setdefault("domain", "cx")
        return self.call("center", operation=op, **kw)

    def quote(self, rid="a" * 32, consent=True):
        fields = dict(self.request, runId=rid, inputs=dict(self.request["inputs"], consent=consent))
        preview = self.act("preview", **fields)
        self.assertEqual(preview["value"], 136800000)
        sent = self.act("submit", stamp=preview["stamp"], **fields)
        self.assertEqual(sent, self.act("submit", stamp=preview["stamp"], **fields))
        self.assertEqual(sent["phase"], "waiting")
        return self.act("approve", revision=1, role="Approver", runId=rid)

    def test_approval_signature_consent_and_retries(self):
        v = self.quote()
        self.assertEqual(len(v["objects"]), 5)
        self.assertEqual(v, self.act("approve", role="Approver", revision=1))
        self.assertTrue(base64.b64decode(self.act("pdf")["pdf"]).startswith(b"%PDF-"))
        self.assertFalse(self.act("list", domain="erp")["objects"])
        params = dict(revision=2, contract="HD-01", signed=True)
        with self.assertRaises(ValueError):
            self.act("sign", **dict(params, signed=False))
        done = self.act("sign", **params)
        self.assertEqual(self.act("sign", **params), done)
        self.assertEqual(len(done["history"]), 3)
        self.assertEqual(len(self.act("list")["objects"]), 8)
        self.assertFalse(self.act("list", domain="erp")["objects"][0]["data"]["posted"])
        self.assertEqual(self.act("list", domain="scm")["objects"][0]["kind"], "Order")
        self.assertFalse(self.act("list", domain="scm", site=1)["objects"])
        self.assertFalse(self.act("list", owner="other")["cases"])
        with self.store.transaction() as cur:
            cur.execute("""SELECT inv.amount,inv.phase,p.product_id,q.discount_pct,c.customer_name
                      FROM FS_ERP_INVOICES inv
                      JOIN FS_CX_SUBSCRIPTIONS s ON s.tenant_id=inv.tenant_id AND s.entity_id=inv.subscription_id
                      JOIN FS_SCM_ORDERS o ON o.tenant_id=s.tenant_id AND o.entity_id=s.order_id
                      JOIN FS_CX_QUOTES q ON q.tenant_id=o.tenant_id AND q.entity_id=o.quote_id
                      JOIN FS_PRICING p ON p.tenant_id=q.tenant_id AND p.entity_id=q.price_id
                      JOIN FS_CX_OPPORTUNITIES a ON a.tenant_id=q.tenant_id AND a.entity_id=q.opportunity_id
                      JOIN FS_CX_LEADS l ON l.tenant_id=a.tenant_id AND l.entity_id=a.lead_id
                      JOIN FS_CX_CUSTOMERS c ON c.tenant_id=l.tenant_id AND c.entity_id=l.customer_id""")
            self.assertEqual(tuple(cur.fetchone()), (136800000, "draft", "SAAS", 5, "Thảo Điền"))
            self.assertFalse(cur.execute("PRAGMA foreign_key_check").fetchall())
        second = self.quote("b" * 32, False)
        self.assertEqual(len(second["objects"]), 4)
        self.assertEqual(second["objects"][0], v["objects"][0])
        with self.assertRaises(Conflict):
            self.act("sign", runId="b" * 32, **dict(params, contract="hd-01"))
        self.assertEqual(len(self.act("list", domain="erp")["objects"]), 1)

    def test_all_topics_and_groups(self):
        self.assertEqual(len(rules.PLAYBOOKS), 36)
        self.assertEqual(len(rules.BY_TOPIC), 362)
        tested = set()
        for i, (topic, block) in enumerate(rules.BY_TOPIC.items(), 1):
            d = topic.split(".")[0]
            rule = rules.PLAYBOOKS[d, block]
            row = pillars.records(d, 0)[0]
            fields = dict(
                runId=f"{i:032x}",
                topicId=topic,
                recordId=row["id"],
                domain=d,
                inputs=(
                    self.request["inputs"]
                    if rule["method"] == "quote"
                    else dict(subject="Yêu cầu", a=rule["values"][0], b=rule["values"][1])
                ),
            )
            preview = self.act("preview", **fields)
            self.assertIn(preview["agent"], rule["agents"])
            if (d, block) in tested:
                continue
            tested.add((d, block))
            self.act("submit", stamp=preview["stamp"], **fields)
            result = self.act("approve", domain=d, runId=fields["runId"], role="Approver", revision=1)
            self.assertTrue(result["objects"])
        self.assertEqual(tested, set(rules.PLAYBOOKS))

    def test_limits_snapshot_and_rejection(self):
        for field, value in (("a", 1), ("b", 40)):
            body = dict(self.request, inputs=dict(self.request["inputs"], **{field: value}))
            v = self.act("preview", **body)
            self.assertIn("budget" if field == "a" else "discount", v["details"]["flags"])
            with self.assertRaises(ValueError):
                self.act("submit", stamp=v["stamp"], **body)
        v = self.act("preview", **self.request)
        with self.assertRaises(Conflict):
            self.act(
                "submit",
                stamp=v["stamp"],
                **dict(self.request, inputs=dict(self.request["inputs"], units=9)),
            )
        self.act("submit", stamp=v["stamp"], **self.request)
        with self.assertRaises(PermissionError):
            self.act("approve", revision=1)
        with self.assertRaises(PermissionError):
            self.act("pdf", owner="other")
        with patch("control.decisions.snapshot", return_value=dict(name="Changed", id="0")):
            with self.assertRaises(Conflict):
                self.act("approve", role="Approver", revision=1)
        self.assertEqual(self.act("reject", role="Approver", revision=1)["phase"], "rejected")
        self.assertFalse(self.act("list")["objects"])
        with self.assertRaises(Conflict):
            self.act("approve", role="Approver", revision=1)

    def test_delegated_reviewer(self):
        def invoke(op, owner, scope, **values):
            return decisions.handle(
                "cx",
                0,
                pillars.records("cx", 0),
                dict(operation=op, runId="a" * 32, **values),
                Access(start=True, edit=True, approve=True, scope=frozenset([scope])),
                owner,
                self.store,
            )

        p = invoke("preview", "seller", "0:0", **self.request)
        c = invoke("submit", "seller", "0:0", **self.request, stamp=p["stamp"])
        self.assertFalse(c["canReview"])
        self.assertNotIn("history", c)
        with self.assertRaises(PermissionError):
            invoke("approve", "seller", "0:0", revision=1)
        with self.assertRaises(PermissionError):
            invoke("approve", "reviewer", "0:1", revision=1)
        self.assertFalse(invoke("list", "reviewer", "0:1")["cases"])
        self.assertTrue(invoke("list", "reviewer", "0:0")["cases"][0]["canReview"])
        approved = invoke("approve", "reviewer", "0:0", revision=1)
        self.assertFalse(approved["canSign"])
        self.assertTrue(invoke("list", "seller", "0:0")["cases"][0]["canSign"])

    def test_schema_synchronized_and_partitions_isolated(self):
        from pathlib import Path
        from control import foundation, enterprise

        schema = Path("control/schema.sql").read_text()
        self.assertEqual(len(list(foundation.definitions())), 44)
        for name, ddl in [*enterprise.DDL.items(), *foundation.definitions()]:
            self.assertIn(f"CREATE TABLE {name} {ddl};", schema)
        cur = self.store.db.cursor()
        import sqlite3

        with self.assertRaises(sqlite3.IntegrityError) as error:
            cur.execute("INSERT INTO fs_tenants VALUES ('owner')")
            cur.execute("INSERT INTO fs_tenants VALUES ('other')")
            cur.execute("INSERT INTO fs_cx_customers VALUES ('owner','id','Alpha')")
            cur.execute("INSERT INTO fs_cx_leads VALUES ('other','lead','id','Cloud')")
        self.assertIn("FOREIGN KEY", str(error.exception))
        self.store.db.rollback()

    def test_models_across_pillars(self):
        for d in ("erp", "scm", "talent", "cx"):
            topic = next(t for t in rules.GROUPS if t["domain"] == d)["topics"][0]
            for mode in (
                "search",
                "classify",
                "assistant",
                "forecast",
                "regression",
                "cluster",
                "anomaly",
                "optimize",
            ):
                with patch("control.area_engine.model_reply", return_value=("", "", None, "catalog")):
                    r = self.act(
                        "analyze",
                        domain=d,
                        mode=mode,
                        series=[10, 11, 12, 13, 100],
                        x=[1, 2, 3, 4, 5],
                        budget=5,
                        query=topic["title"][1],
                    )
                self.assertTrue(r["method"])
                self.assertTrue(r["points"])
        with self.assertRaises(ValueError):
            self.act("analyze", mode="forecast", series=[True, 1, 2, 3])
        with self.assertRaises(ValueError):
            self.act("analyze", mode="regression", series=[1, 2, 3, 4], x=[1, 1, 1, 1])
