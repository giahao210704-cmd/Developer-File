"""Proxy identity, session isolation and negative cases for the role matrix."""

import json
import os
import tempfile
import unittest
from email.message import Message
from pathlib import Path
from unittest.mock import patch

from control import personas
from control.engine import CAT
from control.http import authorize, identity
from control.storage import RunStore


class PersonaTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name, "access.json")
        self.plan = json.loads(Path("control/personas.json").read_text())
        self.headers = {
            "X-Studio-Secret": "test",
            "X-Studio-Subject": "tester",
            "X-Studio-Teams": "Payables",
            "X-Studio-Roles": "Payables Designer",
        }
        self.run = {"graph": CAT["graph"], "command": "run"}
        env = patch.dict(
            os.environ,
            {
                "STUDIO_ACCESS_POLICY": str(self.path),
                "STUDIO_PROXY_SECRET": "test",
            },
            clear=True,
        )
        env.start()
        self.addCleanup(env.stop)
        self.write()

    def write(self):
        self.path.write_text(json.dumps(self.plan))

    def test_duplicate_claim_is_rejected(self):
        headers = Message()
        for key, value in self.headers.items():
            headers[key] = value
        headers["x-studio-actor"] = "User"
        headers["X-Studio-Actor"] = "Service"
        with self.assertRaises(PermissionError):
            identity(headers)

    def test_builder_needs_independent_team_grant(self):
        identity(self.headers)
        authorize(self.headers, {"command": "validate"})
        with self.assertRaises(PermissionError):
            authorize(self.headers, self.run)
        for role in ("Administrator", "Manager", "Employee"):
            caller = self.headers | {"X-Studio-Roles": personas.PEOPLE[role]}
            if role != "Employee":
                with self.assertRaises(PermissionError):
                    identity(caller)
            self.plan["run"][role] = True
            self.write()
            identity(caller)
            authorize(caller, self.run)
            with self.assertRaises(PermissionError):
                authorize(caller, {"command": "step"})
            with self.assertRaises(PermissionError):
                authorize(caller, {"command": "validate"})
        self.plan["builder"]["pillars"] = ["SCM"]
        self.write()
        with self.assertRaises(PermissionError):
            authorize(self.headers, {"command": "validate"})

    def test_resource_bits_do_not_imply_each_other(self):
        h = self.headers | {"X-Studio-Roles": "Studio Designer"}
        for item in personas.RESOURCES:
            self.plan["builder"]["resources"][item] = ["Update"]
            self.write()
            personas.resource(h, item, "Update")
            for other in ("Read", "Delete"):
                with self.assertRaises(PermissionError):
                    personas.resource(h, item, other)
        draft = {"widgets": [{"agent": "Sales"}], "nodes": []}
        with self.assertRaises(PermissionError):
            personas.app_access(h, draft, "Update")
        draft["widgets"][0]["agent"] = "Budget"
        personas.app_access(h, draft, "Update")

    def test_machine_identity_is_not_an_employee(self):
        h = self.headers | {
            "X-Studio-Roles": "Payables Automation",
            "X-Studio-Actor": "Service",
            "X-Studio-Trigger": "REST",
            "X-Studio-Subject": "svc-test",
        }
        with self.assertRaises(PermissionError):
            identity(h)
        self.plan["service"].update(
            enabled=True,
            subject="svc-test",
            triggers=["REST", "Schedule"],
            schedule=True,
        )
        self.write()
        identity(h)
        authorize(h, self.run)
        for change in (
            {"X-Studio-Actor": "User"},
            {"X-Studio-Subject": "other"},
            {"X-Studio-Trigger": "Email"},
            {"X-Studio-Trigger": "Schedule"},
            {"X-Studio-Roles": "Payables Automation, Payables Designer"},
        ):
            with self.assertRaises(PermissionError):
                authorize(h | change, self.run)
        authorize(
            h | {"X-Studio-Trigger": "Schedule", "X-Fusion-Privileges": personas.BATCH},
            self.run,
        )
        with self.assertRaises(PermissionError):
            authorize(h, {"command": "approve", "id": "1"})
        with self.assertRaises(PermissionError):
            identity(self.headers | {"X-Studio-Subject": "svc-test"})

    def test_team_monitor_has_aggregates_only(self):
        self.plan["builder"]["visibility"] = "All runs"
        self.write()
        self.assertFalse(personas.all_metrics(self.headers))
        self.assertTrue(
            personas.all_metrics(
                self.headers | {"X-Studio-Roles": "Payables Designer, Payables Monitor"}
            )
        )
        store = RunStore()
        self.addCleanup(store.db.close)
        store.save("A", self.run | {"question": "Invoice INV-1042"})
        self.assertEqual(store.latest("B"), [])
        self.assertEqual(store.team_metrics()["total"], 1)
        self.assertNotIn("INV-1042", json.dumps(store.team_metrics()))

    def test_malformed_or_missing_policy_denies(self):
        self.plan["run"]["Manager"] = "yes"
        self.write()
        with self.assertRaises(PermissionError):
            identity(self.headers)
        self.path.unlink()
        with self.assertRaises(PermissionError):
            identity(self.headers)
