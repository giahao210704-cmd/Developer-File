"""Workspace persistence and private OCI mirror. No connection to a real bucket."""
import json
import os
import unittest
from email.message import Message
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

from control import workspace
from control.storage import Conflict, RunStore


def request(data):
    body = json.dumps(data).encode()
    headers = Message()
    headers["Content-Type"] = "application/json"
    headers["Content-Length"] = str(len(body))
    return SimpleNamespace(command="POST", headers=headers, rfile=BytesIO(body))


class WorkspaceMemory(unittest.TestCase):
    def setUp(self):
        self.db = RunStore()
        self.addCleanup(self.db.db.close)

    def memory(self, op="load", owner="A", scope="workspace-01", **params):
        return workspace.memory(
            request(dict(operation=op, scope=scope, **params)), owner, self.db
        )

    def test_scoped_memory(self):
        turns = [["stock", "24 SKU", "ask_oracle"]]
        self.memory("save", turns=turns, revision=0)
        self.assertEqual(self.memory()["turns"], turns)
        self.assertEqual(self.memory(owner="B")["turns"], [])
        self.assertEqual(self.memory(scope="workspace-02")["turns"], [])
        self.memory("save", turns=turns, revision=1)
        with self.assertRaises(Conflict):
            self.memory("save", turns=turns, revision=1)
        self.memory("clear")
        self.assertEqual(self.memory()["turns"], [])
        with patch("control.workspace.time.time", return_value=1):
            self.memory("save", turns=turns, revision=0)
        self.assertEqual(self.memory()["turns"], [])

    def test_no_credentials_or_receipts(self):
        for turns in [[["secret: dummy", "reply", "build"]],
                      [["q", "a", "actions", {"decision": "approved"}]],
                      [["q", "a", "unknown"]], [["x", "y", "build"]] * 13]:
            with self.assertRaises(ValueError):
                self.memory("save", turns=turns, revision=0)

    def test_private_immutable_archive(self):
        sid = "a" * 32
        with self.db.transaction() as cur:
            cur.execute("INSERT INTO studio_application(snapshot_id,owner_id,app_id,title,payload)"
                        " VALUES (?, ?, ?, ?, ?)", (sid, "A", "app", "Demo", '{"title":"Demo"}'))
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(PermissionError):
            workspace.archive(request({}), "A", self.db, sid, Mock())
        env = dict(STUDIO_PROXY_SECRET="fixture", OCI_REGION="test",
                   STUDIO_OBJECT_NAMESPACE="test", STUDIO_OBJECT_BUCKET="test")
        with patch.dict(os.environ, env), patch("control.workspace.app_access") as check, \
                patch("control.workspace.object_client") as sdk:
            client = sdk.return_value
            with self.assertRaises(PermissionError):
                workspace.archive(request({}), "B", self.db, sid, Mock())
            sdk.assert_not_called()
            data = client.get_object.return_value.data
            data.raw.read.return_value = b'{"title":"Demo"}'
            self.assertEqual(workspace.archive(request({}), "A", self.db, sid, Mock()),
                             {"verified": sid})
            self.assertEqual(check.call_count, 2)
            self.assertEqual(client.put_object.call_args.kwargs["if_none_match"], "*")
            self.assertEqual(client.get_object.call_args.args[-1], "workspaces/A/"+sid+".json")
            get = request({})
            get.command = "GET"
            self.assertEqual(workspace.archive(get, "A", self.db, sid, Mock())["app"]["title"], "Demo")
            data.raw.read.return_value = b"unexpected"
            with self.assertRaises(RuntimeError):
                workspace.archive(get, "A", self.db, sid, Mock())


    def test_robotics_only_sanitized_readings(self):
        get = request({})
        get.command = "GET"
        with patch.dict(os.environ, {}, clear=True):
            self.assertTrue(workspace.robotics(get)["demo"])
            with self.assertRaises(PermissionError):
                workspace.robotics(request({}))
        with patch.dict(os.environ, {"STUDIO_ROBOTICS_SOURCE": "mount",
                                    "STUDIO_PROXY_SECRET": "fixture"}):
            with self.assertRaises(PermissionError):
                workspace.robotics(get)
            get.headers["X-Studio-Teams"] = "Studio, Robotics"
            frame = {"units": [{"id": "A", "zone": "P", "battery": 90, "state": "Ready"}],
                     "timestamp": 42}
            with patch("control.workspace.Path") as mount:
                mount.return_value.is_symlink.return_value = False
                stream = mount.return_value.open.return_value.__enter__.return_value
                stream.read.return_value = json.dumps(frame).encode()
                self.assertFalse(workspace.robotics(get)["demo"])
                frame["units"][0]["command"] = "move"
                stream.read.return_value = json.dumps(frame).encode()
                with self.assertRaises(ValueError):
                    workspace.robotics(get)
