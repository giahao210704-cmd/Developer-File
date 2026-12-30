"""Exercise policy and projection together. Only the Fusion GET is stubbed."""
import json
import tempfile
import unittest
from email.message import Message
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from control.http import identity
from control.operating import TEAMS
from control.personas import BATCH, app_access
from control.pillars import handle, records
from control.storage import RunStore


class BusinessPolicy(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.store = RunStore()
        self.addCleanup(self.store.db.close)
        env = patch.dict("os.environ", STUDIO_PROXY_SECRET="test", STUDIO_BUSINESS_POLICY_DIR=tmp.name,
                         STUDIO_FUSION_ORIGIN="https://tenant.example")
        env.start()
        self.addCleanup(env.stop)
        api = patch("control.operating.upstream", side_effect=self.fusion)
        self.get = api.start()
        self.addCleanup(api.stop)
        self.scope = {"manager": ["1", "2"], "employee": ["2"], "reviewer": ["1"],
                      "observer": ["1"], "job": ["1"]}
        for domain, team in TEAMS.items():
            plan = json.loads(Path("control/personas.json").read_text())
            plan["team"] = team
            plan["run"]["Manager"] = True
            plan["builder"]["pillars"] = [team]
            plan["builder"]["visibility"] = "All runs"
            plan["service"] = dict(enabled=True, subject="job", triggers=["Schedule","Email","REST"], schedule=True)
            (self.root / (team+".json")).write_text(json.dumps(plan))
            mapping = {"0:" + r["id"]: str(i+1) for i,r in enumerate(records(domain,0)[:2])}
            resource = dict(path="/hcmRestApi/resources/11.13.18.05/workers", field="PersonNumber", records=mapping)
            (self.root / (team+".resource.json")).write_text(json.dumps(resource))

    def fusion(self, url, token):
        self.assertTrue(url.startswith("https://tenant.example/hcmRestApi/resources/"))
        self.assertIn("fields=PersonNumber", url)
        return {"items": [{"PersonNumber": n, "unused": "private"} for n in self.scope[token]]}

    def headers(self, subject, role, team, **options):
        h = Message()
        for name, value in {
            "X-Studio-Secret":"test", "X-Studio-Subject":subject, "X-Studio-Teams":"Studio,"+team,
            "X-Studio-Roles":role, "X-Fusion-User-Token":subject, "X-Fusion-Token-Subject":subject,
            **options
        }.items():
            h[name] = value
        return h

    def call(self, command, subject="manager", role=None, domain="scm", extra=None, **data):
        team = TEAMS.get(domain,"SCM")
        h = self.headers(subject, role or team+" Manager", team, **(extra or {}))
        owner, _ = identity(h, workspace=True, business=True)
        body = json.dumps(dict(command=command, runId="1"*32, **data)).encode()
        h["Content-Type"] = "application/json"
        h["Content-Length"] = str(len(body))
        return handle(SimpleNamespace(headers=h, command="POST", rfile=BytesIO(body)), owner, self.store, domain)

    def test_priority_grouping_uses_only_permitted_rows(self):
        queue = self.call("load","employee","SCM Employee")["priority"]
        self.assertEqual([v["recordId"] for v in queue["items"]],["CM65061"])
        self.assertNotIn("Consolidated Electric",str(queue))
        restricted = self.call("load","employee","CX Employee",domain="cx")
        self.assertNotIn("Peter Branch",str(restricted["priority"]))
        hcm = self.call("load","employee","HCM Employee",domain="talent")
        self.assertNotIn("Michael",hcm["priority"]["items"][0]["message"][0])
        self.assertIn("0 of 1",hcm["priority"]["items"][0]["link"][0])

    def test_edits_use_subject_grants_then_independent_reviewer(self):
        args=dict(domain="cx",recordId="0")
        extra={"X-Fusion-Privileges":"CX_WORKSPACE_EDIT"}
        self.assertFalse(self.call("load",domain="cx")["canEdit"])
        change=self.call("advise",**args,extra=extra,question="set discount to 5%")["change"]
        for h in [None,{"X-Fusion-Privileges":"HCM_WORKSPACE_EDIT"}]:
            with self.assertRaises(PermissionError):
                self.call("start",**args,change=change,extra=h)
        self.call("start",**args,change=change,extra=extra)
        for rev in [1,2]:
            self.call("advance",domain="cx",revision=rev,extra=extra)
        with self.assertRaises(PermissionError):
            self.call("approve",domain="cx",role="CX Approver, CX Manager",revision=3,extra=extra)
        self.call("approve","reviewer","CX Approver",domain="cx",revision=3)
        self.assertEqual(self.call("load",domain="cx")["records"][0]["discount"],5)
        self.assertEqual(self.call("load","reviewer","CX Approver",domain="cx")["records"][0]["discount"],0)

    def test_same_question_filtered_by_caller_across_blocks(self):
        for d, team in TEAMS.items():
            with self.subTest(domain=d):
                key, second = [x["id"] for x in records(d,0)[:2]]
                args = dict(domain=d, question="Tất cả", recordId=second)
                manager = self.call("ask", **args)["blocks"]
                user = self.call("ask","employee", team+" Employee", **args)["blocks"]
                self.assertEqual(manager["summary"]["count"], 2)
                self.assertEqual(user["summary"]["count"], 1)
                self.assertEqual(user["summary"]["total"],user["widgets"]["series"][0]["value"])
                self.assertEqual(user["ask"]["records"], [user["communications"]["record"]])
                self.assertNotIn("private", json.dumps(user))
                for cmd in ("ask","blocks","start","advise","evaluate"):
                    with self.assertRaises(PermissionError):
                        self.call(cmd,"employee",team+" Employee",domain=d,recordId=key,question="all")
        with self.assertRaises(PermissionError):
            self.call("place","employee","HCM Employee","talent",people=["0"],stateRevision=0,tab=0,group=3)
        with self.assertRaises(PermissionError):
            self.call("load",site=1)

    def test_advisor_only_projects_fusion_permitted_rows(self):
        first, second = [r["id"] for r in records("scm",0)[:2]]
        req = dict(recordId=second, question="Tồn kho", locale="vi-VN")
        manager = self.call("advise", **req)
        employee = self.call("advise", "employee", "SCM Employee", **req)
        self.assertEqual(len(manager["widget"]["series"]), 2)
        self.assertEqual(len(employee["widget"]["series"]), 1)
        self.assertNotIn(first, json.dumps(employee))
        self.assertFalse(employee["canDesign"])
        self.assertNotIn("maintenance", self.call("load")["layers"])
        with self.assertRaises(PermissionError):
            self.call("advise", layerId="maintenance", **req)
        with self.assertRaises(PermissionError):
            self.call("advise", topicId="scm.asset-management", **req)
        with self.assertRaises(PermissionError):
            self.call("advise", question="What next?", previousTopicId="scm.asset-management", recordId=second)

    def test_separate_design_and_resource_grants(self):
        h = self.headers("manager","Studio Designer","SCM")
        app = dict(business="scm", widgets=[{"agent":"Inventory"}],nodes=[])
        app_access(h,app,"Read")
        for operation in ["Update","Delete"]:
            with self.assertRaises(PermissionError):
                app_access(h,app,operation)
        for delta in (dict(business="cx"),dict(comms=[{}]),dict(nodes=[{"type":"Navigate"}])):
            with self.assertRaises(PermissionError):
                app_access(h,{**app,**delta},"Read")
        for role in ["Studio Designer","SCM Administrator","ERP Employee","Business Operator"]:
            with self.assertRaises(PermissionError):
                self.call("load",role=role)
        with self.assertRaises(PermissionError):
            self.call("start",role="SCM Viewer",recordId="CM53068")
        for options in ({"X-Fusion-Token-Subject":"other"}, {"X-Fusion-User-Token":""},
                        {"X-Studio-Secret":"other"}, {"X-Studio-Teams":"Studio"}):
            with self.assertRaises(PermissionError):
                self.call("load",extra=options)

    def test_approval_and_evidence_are_scoped_and_rechecked(self):
        key = records("scm",0)[0]["id"]
        self.call("start",recordId=key)
        self.call("advance",revision=1)
        self.call("advance",revision=2)
        self.assertEqual(len(self.call("status")["history"]),1)
        with self.assertRaises(PermissionError):
            self.call("approve",role="SCM Approver, SCM Manager",revision=3)
        self.assertEqual(self.call("history","observer","SCM Monitor")["runs"],[])
        role = "Studio Designer,SCM Monitor"
        visible = self.call("history","observer",role)["runs"][0]
        self.assertTrue(visible["readOnly"])
        self.assertEqual(len(visible["history"]),3)
        with self.assertRaises(PermissionError):
            self.call("approve","observer",role,revision=3)
        def review(cmd, **opts):
            return self.call(cmd,"reviewer","SCM Approver",**opts)
        self.assertTrue(review("status")["canReview"])
        self.assertFalse(review("history",domain="all",queue=True)["runs"][0]["readOnly"])
        self.scope["reviewer"] = ["2"]
        self.assertFalse(review("history",queue=True)["runs"])
        with self.assertRaises(PermissionError):
            review("approve", revision=3)
        self.scope["reviewer"] = ["1"]
        receipt = review("approve",revision=3)
        self.assertEqual(receipt,review("approve",revision=3))
        self.assertEqual(self.call("load")["records"][0]["transactionId"],receipt["transactionId"])
        self.assertNotIn("transactionId",review("load")["records"][0])
        self.scope["manager"] = ["2"]
        with self.assertRaises(PermissionError):
            self.call("status")

    def test_service_account_separation(self):
        def invoke(cmd="start", trigger="Schedule", privilege="", role="SCM Automation"):
            return self.call(cmd,"job",role, recordId=records("scm",0)[0]["id"], revision=3,
                             extra={"X-Studio-Actor":"Service","X-Studio-Trigger":trigger,
                                    "X-Fusion-Privileges":privilege})
        for params in ({},dict(trigger="Manual"),dict(cmd="approve",privilege=BATCH),
                       dict(privilege=BATCH,role="SCM Automation,SCM Manager")):
            with self.assertRaises(PermissionError):
                invoke(**params)
        self.assertEqual(invoke(privilege=BATCH)["trigger"],"Schedule")
        for trigger in ["REST","Email"]:
            self.assertEqual(invoke("status",trigger)["status"],"read")
        with self.assertRaises(PermissionError):
            self.call("load","job","SCM Manager")

    def test_deny_if_missing_mapping_or_unexpected_rows(self):
        self.scope["manager"] = ["1","999"]
        with self.assertRaises(PermissionError):
            self.call("load")
        (self.root/"SCM.resource.json").unlink()
        with self.assertRaises(PermissionError):
            self.call("load")
        with patch.dict("os.environ", STUDIO_PROXY_SECRET=""):
            with self.assertRaises(PermissionError):
                self.call("load")
