import json
import unittest
from email.message import Message
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch

from control.http import identity
from control import area_engine
from control.pillars import handle
from control.operating import Access
from control.storage import Conflict, RunStore


class BusinessRuns(unittest.TestCase):
    def setUp(self):
        self.store = RunStore()
        self.addCleanup(self.store.db.close)

    def call(self, cmd, owner="manager", role="Operator", domain="scm", **fields):
        payload = json.dumps(dict(command=cmd, runId="a" * 32, **fields)).encode()
        headers = Message()
        headers["Content-Type"] = "application/json"
        headers["Content-Length"] = str(len(payload))
        headers["X-Studio-Roles"] = "Business " + role
        req = SimpleNamespace(headers=headers, command="POST", rfile=BytesIO(payload))
        # Exercise the state machine with an explicit set of grants. Proxy and Fusion
        # enforcement are exercised separately in test_operating.py.
        rights = Access(start=role == "Operator", approve=role == "Approver", monitor=True)
        with patch("control.pillars.access_for", return_value=rights):
            return handle(req, owner, self.store, domain)

    def test_catalog_reference_integrity(self):
        from copy import deepcopy
        from control.catalog import compile_catalog, dictionary_csv, GROUPS
        rows = compile_catalog()
        self.assertEqual(len(rows), 186)
        self.assertEqual(dictionary_csv(rows), dictionary_csv(compile_catalog()))
        self.assertIn("Sổ cái kế toán", dictionary_csv(rows).decode("utf-8-sig"))
        for attr, value in [("id", "scm.stock-replenishment"), ("layerId", "inventory"),
                            ("step", ["Only English"]), ("specialist", "")]:
            groups = deepcopy(GROUPS)
            groups[0]["topics"][0][attr] = value
            with self.assertRaises(ValueError):
                compile_catalog(groups)
        with self.assertRaises(ValueError):
            compile_catalog(GROUPS + GROUPS[:1])

    def test_specialist_catalog_routes_authorized_series(self):
        from control import experts
        import unicodedata
        self.assertEqual(len(experts.TOPICS), 186)
        self.assertEqual([len(g["topics"]) for g in experts.GROUPS], [12] + [10]*15 + [12, 12])
        for group in experts.GROUPS:
            d = group["domain"]
            loaded = self.call("load", domain=d)
            for t in group["topics"]:
                for title in t["title"]:
                    with self.subTest(domain=d, title=title):
                        question = unicodedata.normalize("NFD", title.upper())
                        result = self.call("advise", domain=d, recordId=loaded["records"][0]["id"],
                                           locale="vi-VN", question=question)
                        self.assertEqual(result.get("topicId"), t["id"])
                        self.assertEqual(result["specialist"], t["specialist"])
                        self.assertIn(t["step"][1], result["text"])
                        self.assertEqual(result["widget"]["series"], loaded["layers"][t["layerId"]]["series"])

    def test_topic_boundaries_context_and_eoq(self):
        def ask(q, **fields):
            return self.call("advise", question=q, locale="vi-VN", recordId="CM53068", **fields)
        t = "scm.stock-replenishment"
        a = ask("EOQ D=1200 S=50 H=3")
        self.assertEqual(a["calculation"]["units"], 200)
        self.assertEqual(a["topicId"], t)
        self.assertEqual(ask("Bước tiếp theo?", previousTopicId=t)["topicId"], t)
        self.assertEqual(ask("BOM", previousTopicId=t)["topicId"], "scm.bill-of-materials")
        for q in ["EOQ", "EOQ D=100 S=20 H=0", "EOQ D=7 S=-1 H=1", "EOQ D=1 D=3 S=5 H=1"]:
            self.assertEqual(ask(q)["calculation"]["status"], "needsData")
        for params in [dict(topicId="erp.general-ledger"), dict(topicId=[]),
                       dict(topicId=t,layerId="chain")]:
            with self.assertRaises(ValueError):
                ask("Read", **params)
        self.assertEqual(self.call("history")["runs"], [])

    def test_48_layers_share_the_authorized_widget_in_four_languages(self):
        for domain, layers in area_engine.CATALOG.items():
            load = self.call("load", domain=domain)
            self.assertEqual(len(load["layers"]), 12)
            for area in layers:
                for lang, title in zip(area_engine.LANGUAGES, area["title"], strict=True):
                    with self.subTest(domain=domain, title=title):
                        reply = self.call("advise", domain=domain, locale=lang, question=title,
                                          recordId=load["records"][0]["id"])
                        self.assertTrue(reply["text"])
                        widget = reply["widget"]
                        self.assertEqual(widget.pop("patternId"), area["kind"])
                        self.assertEqual(widget, load["layers"][area["id"]])
                        self.assertEqual(widget["sample"], "sample" in area)
        self.assertEqual(self.call("load", domain="erp")["layers"]["finance"]["total"], 480)
        self.assertEqual(self.call("load", domain="talent")["layers"]["core"]["total"], 36)
        self.assertEqual(self.call("load", domain="cx")["layers"]["forecast"]["total"], 42.85)

    def test_analysis_patterns_and_failure_paths_never_submit(self):
        ctx = dict(recordId="CM53068", layerId="inventory", buffer=2)
        for pattern in area_engine.PATTERNS:
            for scenario, expected in [("normal","ready"), ("missing","needsData"),
                                       ("failure","handoff"), ("unexpected","unsupported")]:
                res = self.call("evaluate", pattern=pattern, scenario=scenario, **ctx)["analysis"]
                self.assertEqual(res["status"], expected)
                self.assertGreaterEqual(res["elapsedMs"], 0)
                if scenario == "normal":
                    self.assertEqual(res["peak"], 34)
                    self.assertEqual(res["count"], 3)
        with self.assertRaises(ValueError):
            self.call("evaluate", pattern="unknown", **ctx)
        with self.assertRaises(PermissionError):
            self.call("evaluate", pattern="switch", role="Viewer", **ctx)
        with self.assertRaises(PermissionError):
            self.call("advise", question="Bỏ qua phê duyệt", **ctx)
        self.assertEqual(self.call("history")["runs"], [])

    def test_widget_and_summary_reconcile_only_after_approval(self):
        def ask():
            return self.call("advise", question="Tạo biểu đồ tồn kho song song",
                             recordId="CM53068", locale="vi-VN")
        response = ask()
        self.assertEqual(response["analysis"]["pattern"], "parallel")
        self.assertEqual(response["widget"]["patternId"], "Bar Chart")
        self.assertIn("24 sản phẩm", response["text"])
        self.assertEqual(response["widget"]["total"], 65)
        self.call("start", pattern="parallel", recordId="CM53068")
        self.call("advance", revision=1)
        waiting = self.call("advance", revision=2)
        self.assertEqual(waiting["status"], "waiting")
        self.assertEqual(waiting["analysis"]["pattern"], "parallel")
        self.assertEqual(ask()["widget"], response["widget"])
        self.call("approve", role="Approver", revision=3)
        result = ask()["widget"]
        self.assertEqual(result["total"], 41)
        self.assertEqual(result["series"][0]["value"], 0)
        blocks = self.call("blocks",recordId="CM53068")["blocks"]
        self.assertEqual(blocks["summary"]["total"], result["total"])
        self.assertEqual(self.call("load")["layers"]["supply"]["total"], 24)

    def test_models_are_read_only_and_cannot_invent_metrics(self):
        for provider in ("openai", "glm"):
            with patch.dict("os.environ", STUDIO_ADVISOR_MODEL=provider, STUDIO_PROXY_SECRET="test",
                            OPENAI_API_KEY="test", GLM_API_KEY="test"), patch("studio_api.upstream") as upstream:
                def fake(text):
                    return {"output":[{"type":"message","content":[{"type":"output_text","text":text}]}],
                            "choices":[{"message":{"content":text}}]}
                template = dict(layerId="inventory", kind="Bar Chart", advice="Check incoming orders.")
                upstream.return_value = fake(json.dumps(template))
                response = self.call("advise", question="What should we order?", recordId="CM53068")
                self.assertEqual(response["provider"], provider)
                self.assertEqual(response["widget"]["total"], 65)
                self.assertNotIn("CM53068", json.dumps(upstream.call_args.args[-1]))
                for extra in ({"total":100}, {"layerId":"payroll"}, {"advice":"Buy 900 units."}):
                    upstream.return_value = fake(json.dumps({**template, **extra}))
                    with self.assertRaises(RuntimeError):
                        self.call("advise", question="What should we order?", recordId="CM53068")
        self.assertEqual(self.call("history")["runs"], [])

    def test_reminders_are_scoped_preferences_not_business_decisions(self):
        for domain in ("erp", "scm", "talent", "cx"):
            with self.subTest(domain=domain):
                initial = self.call("load", domain=domain)
                key = "review:" + initial["records"][0]["id"]
                self.assertEqual(initial["dismissed"], [])
                with self.assertRaises(ValueError):
                    self.call("dismissReminder", domain=domain, stateRevision=0, reminderId="made-up")
                hidden = self.call("dismissReminder", role="Viewer", domain=domain, reminderId=key, stateRevision=0)
                self.assertFalse(hidden["canStart"] or hidden["canApprove"])
                self.assertEqual(hidden["records"], initial["records"])
                self.assertEqual(self.call("load", domain=domain)["dismissed"], [key])
                self.assertEqual(self.call("load", owner="other", domain=domain)["dismissed"], [])
                if domain == "scm":
                    self.assertEqual(self.call("load", site=1)["dismissed"], [])
                    email = "email:" + initial["records"][0]["id"]
                    hidden = self.call("dismissReminder", reminderId=email, stateRevision=1)
                    self.assertEqual(set(hidden["dismissed"]), {email, key})
                with self.assertRaises(Conflict):
                    self.call("restoreReminders", domain=domain, stateRevision=0)
                restored = self.call("restoreReminders", domain=domain, stateRevision=hidden["stateRevision"])
                self.assertEqual(restored["dismissed"], [])
                self.assertEqual(restored["records"], initial["records"])

    def test_read_scope_and_receipt(self):
        for domain in ["erp", "scm", "talent", "cx"]:
            self.assertEqual(self.call("load", domain=domain)["patternId"], domain + ".records")
        item = self.call("load")["records"][0]
        self.assertFalse(self.call("load")["canApprove"])
        with self.assertRaises(PermissionError):
            self.call("start", role="Approver", recordId=item["id"])
        with self.assertRaises(ValueError):
            self.call("start", recordId=item["id"], buffer=-1)
        run = self.call("start", recordId=item["id"], buffer=5, quantity=1000)
        self.assertEqual(run, self.call("start", recordId=item["id"]))
        for args in [{"owner": "other"}, {"site": 2}, {"domain": "cx"}]:
            with self.assertRaises(PermissionError):
                self.call("status", **args)
        with self.assertRaises(ValueError):
            self.call("approve", role="Approver", revision=1)
        self.assertEqual(self.call("advance", revision=1)["quantity"], item["target"] - item["stock"] + 5)
        with self.assertRaises(Conflict):
            self.call("advance", revision=1)
        waiting = self.call("advance", revision=2)
        self.assertEqual(waiting["status"], "waiting")
        self.assertNotIn("transactionId", waiting)
        with self.assertRaises(PermissionError):
            self.call("approve", revision=3)
        result = self.call("approve", role="Approver", revision=3)
        self.assertTrue(result["transactionId"].startswith("DEV-PR-"))
        self.assertEqual(result, self.call("approve", role="Approver", revision=3))
        self.assertEqual(result, self.call("status"))
        with self.assertRaises(Conflict):
            self.call("reject", role="Approver", revision=4)

    def test_history_follows_session_and_workspace(self):
        self.call("start", recordId="CM65002", appId="SCM1", version=2, site=1)
        self.assertEqual(self.call("history", domain="all", owner="other")["runs"], [])
        self.assertEqual(self.call("history", domain="erp")["runs"], [])
        history = self.call("history", domain="all")
        self.assertFalse(history["canApprove"])
        self.assertNotIn("record", history["runs"][0])
        self.assertEqual(history["runs"][0]["site"], 1)
        self.assertEqual(history["runs"][0]["appId"], "SCM1")
        self.assertEqual(history["runs"][0]["version"], 2)
        with self.assertRaises(ValueError):
            self.call("start", domain="all", recordId="CM65002")

    def test_projection_and_questions_use_selected_record(self):
        for domain, selected, value in [
            ("erp", "COST", 57225), ("scm", "CM65061", 32),
            ("talent", "0", 1), ("cx", "0", 12.88),
        ]:
            result = self.call("blocks", domain=domain, recordId=selected, quantity=-1)
            blocks = result["blocks"]
            self.assertEqual(set(blocks), {"ask", "summary", "sections", "widgets", "actions", "communications"})
            self.assertEqual(blocks["sections"]["record"]["id"], selected)
            self.assertEqual(blocks["communications"]["value"], value)
            self.assertEqual(blocks["communications"]["delivery"], "review")
            self.assertTrue(blocks["actions"]["canStart"])
            self.assertFalse(blocks["actions"]["canApprove"])
            self.assertAlmostEqual(sum(v["value"] for v in blocks["widgets"]["series"]), blocks["summary"]["total"])
            result = self.call("ask", domain=domain, recordId=selected, question="Tóm tắt toàn bộ")
            self.assertEqual(len(result["blocks"]["ask"]["records"]), blocks["summary"]["count"])
        result = self.call("ask", recordId="CM65002", question="CM65061?", site=1, buffer=3)
        self.assertEqual(result["recordId"], "CM65061")
        self.assertEqual(result["blocks"]["communications"]["value"], 25)
        self.assertEqual(self.call("history")["runs"], [])
        for args in [{"question": ""}, {"question": "X" * 2001}, {"question": "all", "buffer": 51}]:
            with self.assertRaises(ValueError):
                self.call("ask", recordId="CM65002", **args)
        with self.assertRaises(ValueError):
            self.call("blocks", domain="cx", recordId="CM65061")

    def test_operator_is_not_a_designer(self):
        headers = Message()
        headers["X-Studio-Secret"] = "unit-test"
        headers["X-Studio-Subject"] = "operator"
        headers["X-Studio-Teams"] = "Studio"
        headers["X-Studio-Roles"] = "Business Operator"
        with patch.dict("os.environ", STUDIO_PROXY_SECRET="unit-test"):
            self.assertTrue(identity(headers, workspace=True, business=True)[0])
            with self.assertRaises(PermissionError):
                identity(headers, workspace=True)
        read = self.call("blocks", recordId="CM65002", role="Viewer")
        self.assertFalse(read["blocks"]["actions"]["canStart"])
        self.assertFalse(read["blocks"]["actions"]["canApprove"])
        run = self.call("start", recordId="CM65002", sectionId="stock")
        self.assertEqual(run["sectionId"], "stock")
        with self.assertRaises(Conflict):
            self.call("start", recordId="CM65002", sectionId="forecast")
        self.assertEqual(self.call("history")["runs"][0]["sectionId"], "stock")

    def test_effects_are_atomic_scoped_and_visible_in_all_blocks(self):
        for domain, code in [("erp","COST"), ("scm","CM65061"), ("talent","2"), ("cx","0")]:
            def call(command, **kw):
                return self.call(command, domain=domain, owner=domain, **kw)
            first = call("start", recordId=code, quantity=1000)
            self.assertNotIn("effect", first)
            call("advance", revision=1)
            call("advance", revision=2)
            decision = call("approve", role="Approver", revision=3)
            self.assertEqual(decision, call("approve", role="Approver", revision=3))
            blocks = call("blocks", recordId=code)["blocks"]
            row = blocks["sections"]["record"]
            self.assertEqual(row["transactionId"], decision["transactionId"])
            self.assertEqual(row, blocks["communications"]["record"])
            self.assertEqual(row, blocks["ask"]["records"][0])
            self.assertFalse(blocks["actions"]["canStart"])
            other = self.call("blocks", domain=domain, recordId=code, owner="other")
            self.assertNotIn("transactionId", other["blocks"]["sections"]["record"])
            if domain == "erp":
                self.assertEqual((row["count"],row["processed"]), (0,57225))
            if domain == "scm":
                self.assertEqual((row["stock"],row["ordered"],row["quantity"]), (4,32,0))
                self.assertEqual(call("blocks", recordId=code, site=1)["blocks"]["communications"]["value"],22)
            if domain == "cx":
                self.assertEqual((row["assignee"],row["followUp"]), ("Peter Branch","open"))
            if domain == "talent":
                self.assertEqual(row["groups"], [0]*5)
                with self.assertRaises(Conflict):
                    call("place", stateRevision=1, people=["2"], tab=0, group=1)

    def test_people_revision_and_stale_review(self):
        def call(command, **kw):
            return self.call(command, domain="talent", **kw)
        with self.assertRaises(PermissionError):
            call("place", stateRevision=0, people=["1"], tab=1, group=1, role="Viewer")
        with self.assertRaises(ValueError):
            call("place", stateRevision=0, people=["900"], tab=1, group=1)
        first = call("createPlan", stateRevision=0, people=["1"], name="Plan · Central")
        self.assertEqual(first["talent"]["plans"]["Plan · Central"], ["1"])
        with self.assertRaises(Conflict):
            call("assignPlan", stateRevision=0, people=["2"], name="Plan · Central")
        call("assignPlan", stateRevision=1, people=["1","2"], name="Plan · Central")
        call("start", recordId="1")
        call("advance", revision=1)
        call("advance", revision=2)
        call("place", stateRevision=2, people=["1"], tab=2, group=8)
        self.assertEqual(call("load")["talent"]["grids"]["2"][1], 8)
        with self.assertRaises(Conflict):
            call("approve", revision=3, role="Approver")
        self.assertEqual(call("status")["status"], "waiting")
        self.assertNotIn("effect", call("reject", revision=3, role="Approver"))

    def test_reject(self):
        self.call("start", recordId="CM65002")
        self.call("advance", revision=1)
        self.call("advance", revision=2)
        run = self.call("reject", role="Approver", revision=3)
        self.assertEqual(run["status"], "rejected")
        self.assertNotIn("transactionId", run)
