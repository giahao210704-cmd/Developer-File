"""Authenticated read models, transactional replay and stock review invariants."""

import json
import time
import unittest
from unittest.mock import patch

import test_pillars
from control import workspace_events as events
from control.operating import Access
from control.storage import Conflict
from control.widget_ingest import ingest


class WorkspaceSync(unittest.TestCase):
    def setUp(self):
        api = test_pillars.BusinessRuns()
        api.setUp()
        self.addCleanup(api.doCleanups)
        self.call, self.store = api.call, api.store
        self.item = "CM65061"
        self.stock = "scm.inventory.stock_level"

    def wait_for_count(self):
        ask = self.call(
            "advise", locale="vi-VN", recordId="CM53068", question="Sửa tồn kho CM65061 thành 12"
        )
        self.assertEqual(ask["recordId"], self.item)
        self.assertEqual(ask["change"], dict(field="stock", before=4, after=12, stateRevision=0))
        self.call("start", change=ask["change"], recordId=self.item)
        self.call("advance", revision=1)
        return self.call("advance", revision=2)

    def test_stock_to_advisor_summary_priority_and_widget(self):
        waiting = self.wait_for_count()
        self.assertEqual(waiting["status"], "waiting")
        self.assertGreater(waiting["approvalExpiresAt"], time.time())
        self.assertEqual(self.call("load")["records"][1]["stock"], 4)
        with self.assertRaises(PermissionError):
            self.call("approve", revision=3)
        receipt = self.call("approve", revision=3, role="Approver")
        self.assertTrue(receipt["transactionId"].startswith("DEV-COUNT-"))
        duplicate = self.call("approve", revision=3, role="Approver")
        self.assertEqual(receipt, duplicate)
        answer = self.call(
            "widgets", widgetId=self.stock, recordId=self.item, operation="analysis", locale="vi-VN"
        )
        msg = answer["text"]
        self.assertIn("Tồn kho 12", msg)
        self.assertIn(self.item, msg)
        self.assertEqual(answer["widget"]["points"][1]["value"], 12)
        blocks = self.call("blocks", recordId=self.item)["blocks"]
        row = blocks["sections"]["record"]
        self.assertEqual(row["quantity"], row["target"] - 12)
        self.assertEqual(row, blocks["communications"]["record"])
        snapshot = self.call("load")
        self.assertEqual(blocks["summary"]["total"], sum(r["quantity"] for r in snapshot["records"]))
        self.assertEqual(snapshot["stateRevision"], 1)
        self.assertEqual(self.call("load", owner="other")["records"][1]["stock"], 4)
        self.assertEqual(self.call("load", site=1)["stateRevision"], 0)
        # Purchasing later doesn't increase stock or resurrect a previously adjusted gap.
        key = "b" * 32
        self.call("start", runId=key, recordId=self.item)
        for rev in (1, 2):
            self.call("advance", runId=key, revision=rev)
        self.call("approve", runId=key, role="Approver", revision=3)
        row = self.call("load")["records"][1]
        self.assertEqual((row["stock"], row["quantity"], row["ordered"]), (12, 0, row["target"] - 12))

    def test_invalid_counts_and_stale_review(self):
        for value in [-1, False, 11.1, "23", 1000001]:
            with self.assertRaises(ValueError):
                self.call(
                    "start",
                    recordId=self.item,
                    change=dict(field="stock", before=4, after=value, stateRevision=0),
                )
        waiting = self.wait_for_count()
        with patch("control.pillars.time.time", return_value=waiting["approvalExpiresAt"]):
            with self.assertRaises(Conflict):
                self.call("approve", revision=3, role="Approver")
        self.call("dismissReminder", stateRevision=0, reminderId="review:" + self.item)
        with self.assertRaises(Conflict):
            self.call("approve", revision=3, role="Approver")
        self.assertEqual(self.call("load")["records"][1]["stock"], 4)
        self.assertEqual(self.call("reject", revision=3, role="Approver")["status"], "rejected")

    def test_coalesced_replay_isolation_and_rollback(self):
        def poll(last="", site=0, owner="manager", allowed=None):
            return events.frame(self.store, owner, "scm", site, allowed or [self.item], last, True)

        def append(cur, record):
            events.publish(cur, "manager", "scm", 0, "run", record)

        empty, _ = poll()
        with self.assertRaises(ValueError):
            with self.store.transaction() as cur:
                append(cur, self.item)
                raise ValueError("rollback")
        self.assertEqual(empty, poll()[0])
        with self.store.transaction() as cur:
            append(cur, "CM53068")
        self.assertEqual(empty, poll()[0])
        with self.store.transaction() as cur:
            append(cur, self.item)
        first, _ = poll()
        with self.store.transaction() as cur:
            for _ in range(3):
                append(cur, self.item)
        latest, frame = poll(first)
        self.assertIn(b'"reason":"replay"', frame)
        self.assertNotIn(self.item.encode(), frame)
        self.assertEqual(latest, poll(first)[0])
        self.assertEqual(latest, poll(latest)[0])
        self.assertIn(b'"reason":"reset"', poll(first, site=1)[1])
        self.assertIn(b'"reason":"reset"', poll(first, owner="another")[1])
        self.assertIn(b'"reason":"reset"', poll(first, allowed=["CM53068"])[1])
        self.assertIn(b'"reason":"reset"', poll(latest + "0000")[1])
        self.assertEqual(
            events.frame(self.store, "manager", "scm", 0, [self.item], latest)[1], b": keepalive\n\n"
        )
        with self.store.transaction() as cur:
            for _ in range(257):
                append(cur, self.item)
        self.assertIn(b'"reason":"reset"', poll(first)[1])
        self.assertEqual(
            self.store.db.execute("SELECT count(*) FROM studio_sync_event").fetchone()[0], 256
        )

    def test_subscription_rights_and_machine(self):
        for access in [
            Access(machine=True),
            Access(scope=frozenset()),
            Access(scope=frozenset(["1:CM53068"])),
        ]:
            with patch.object(events, "access_for", return_value=access):
                with self.assertRaises(PermissionError):
                    events.authorized({}, "scm", 0)
        with self.assertRaises(PermissionError):
            events.authorized({}, "scm", 99)

    def test_import_expiration_reordering_and_no_write_through(self):
        scope = dict(
            ownerId="e" * 64, site=0, widgetId=self.stock, recordId=self.item, unit="n", version="1.0.0"
        )
        record = dict(
            scope,
            revision=2,
            points=[dict(label="counted", value=18, baseline=23)],
            validUntil=int(time.time()) + 600,
        )
        ingest(self.store, [record])
        for rev in [2, 1]:
            with self.assertRaises(Conflict):
                ingest(self.store, [dict(record, revision=rev)])
        self.assertEqual(
            self.store.db.execute("SELECT count(*) FROM studio_sync_event").fetchone()[0], 1
        )

        def ask(op):
            return self.call(
                "widgets", widgetId=self.stock, owner=scope["ownerId"], operation=op, recordId=self.item
            )

        self.assertIn("Short by 5", ask("analysis")["text"])
        with self.assertRaises(Conflict):
            self.call(
                "start",
                owner=scope["ownerId"],
                recordId=self.item,
                change=dict(field="stock", before=4, after=11, stateRevision=0),
            )
        with patch("control.widgets.time.time", return_value=record["validUntil"]):
            widget = ask("analysis")["widget"]
            self.assertEqual(widget["source"], "stale")
            self.assertFalse(widget["points"])
            with self.assertRaises(Conflict):
                ask("export")

    def test_four_workspaces_scoped_projections(self):
        for d, w in [
            ("erp", "erp.risk.financial_exceptions"),
            ("scm", "scm.procurement.supplier_risk"),
            ("talent", "hcm.core.department_records"),
            ("cx", "cx.cpq.discount_analysis"),
        ]:
            p = self.call("widgets", domain=d, widgetId=w)["panels"][0]
            self.assertEqual(p["source"], "workspace")
            self.assertTrue(p["points"])
            if d == "talent":
                self.assertEqual(
                    sum(r["value"] for r in p["points"]), len(self.call("load", domain=d)["records"])
                )

    def test_snapshot_contract_and_permissions(self):
        from pathlib import Path
        from email.message import Message
        from control import snapshot_api as api

        self.assertEqual(
            api.create_app(None).openapi(),
            json.loads(Path("contracts/workspace-v1.openapi.json").read_text()),
        )
        payload = dict(site=0, recordId=self.item, stateRevision=0)
        for invalid in [
            dict(tenantId="unauthorized"),
            dict(owner="else"),
            dict(site=False),
            dict(operation="write"),
            dict(stateRevision="0"),
            dict(sql="query"),
        ]:
            with self.assertRaises(ValueError):
                api.Read.model_validate({**payload, **invalid})
        for d, key, total in [
            ("erp", "INV", 28),
            ("scm", self.item, 40),
            ("talent", "0", 40),
            ("cx", "0", 40),
        ]:
            q = api.Read(site=0, recordId=key, stateRevision=0)
            result, _ = api.read(self.store, Message(), d, q)
            self.assertEqual(len(result.panels), total)
        with self.assertRaises(Conflict):
            api.read(self.store, Message(), "scm", api.Read(**dict(payload, stateRevision=1)))
        for access in [
            Access(machine=True),
            Access(scope=frozenset(["0:CM53068"])),
            Access(scope=frozenset(["0:" + self.item])),
        ]:
            with patch.object(api, "access_for", return_value=access), self.assertRaises(
                PermissionError
            ):
                api.read(self.store, Message(), "scm", api.Read(**payload))

    def test_expiry_before_action_center_writes(self):
        from control import decisions, enterprise
        from control.pillars import records
        import datetime

        rid = "a" * 32
        rows = records("scm", 0)

        def call(op, **args):
            return decisions.handle(
                "scm",
                0,
                rows,
                dict(operation=op, runId=rid, **args),
                Access(start=True, approve=True),
                "operator",
                self.store,
            )

        args = dict(
            recordId=rows[0]["id"],
            topicId="scm.inventory-control",
            inputs=dict(subject="Count", a=10, b=5),
        )
        proposal = call("preview", **args)
        saved = call("submit", stamp=proposal["stamp"], **args)
        with patch.object(decisions, "datetime") as clock:
            clock.now.return_value = datetime.datetime.fromtimestamp(
                saved["approvalExpiresAt"], datetime.timezone.utc
            )
            with self.assertRaises(Conflict):
                call("approve", revision=saved["revision"])
        with self.store.transaction() as cur:
            self.assertFalse(enterprise.inbox(cur, "scm", 0, Access(), "operator")["objects"])

    def test_advisors_cannot_inject_actions(self):
        from control import advisor_providers as providers

        for model, method in [("gemini", "gemini"), ("oci", "oracle")]:
            with patch.dict(
                "os.environ", STUDIO_ADVISOR_MODEL=model, STUDIO_PROXY_SECRET="local-test"
            ), patch.object(providers, method) as transport:
                response = dict(
                    layerId="inventory", kind="Bar Chart", advice="Check the delivery schedule."
                )
                transport.return_value = json.dumps(response)
                reply = self.call("advise", question="What should we order?", recordId=self.item)
                self.assertEqual(reply["provider"], model)
                for extra in [dict(tool="post"), dict(advice="Order 850"), dict(layerId="finance")]:
                    transport.return_value = json.dumps({**response, **extra})
                    with self.assertRaises(RuntimeError):
                        self.call("advise", question="What should we order?", recordId=self.item)
                self.assertEqual(self.call("history")["runs"], [])

    def test_advisor_endpoints_fail_closed(self):
        from control import advisor_providers as providers

        with patch.dict(
            "os.environ", dict(GEMINI_MODEL="https://invalid.example", WORKFLOW_STORE="adb"), clear=True
        ):
            with self.assertRaises(RuntimeError):
                providers.complete("gemini", "guide", "question")
            with self.assertRaises(ValueError):
                providers.credential("openai")
            with self.assertRaises(ValueError):
                providers.complete("unregistered", "guide", "question")
