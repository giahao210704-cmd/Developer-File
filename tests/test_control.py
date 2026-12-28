import copy
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from control.engine import CAT, KINDS, advance, begin, validate
from control.http import authorize, identity
from control.storage import Conflict, RunStore, adb_connect


def graph():
    return copy.deepcopy(CAT["graph"])


def step(g, node):
    return next(n for n in g["nodes"] if n["id"] == node)


class PayablesTest(unittest.TestCase):
    def test_invoice_results(self):
        self.assertEqual(len(KINDS), 25)
        for message, expected in zip(
            CAT["samples"],
            [
                "Scheduled",
                "Paid",
                "On hold",
                "No invoice",
                "Only invoice",
                "Provide one",
            ],
        ):
            with self.subTest(message=message):
                r = advance(begin(graph(), message), "run")
                self.assertIn(expected, r["answer"])
                self.assertEqual(r["status"], "Completed")
                if expected == "Scheduled":
                    self.assertEqual(
                        [t["kind"] for t in r["trace"]],
                        [
                            "Set Variable",
                            "Code",
                            "Switch",
                            "LLM",
                            "If Condition",
                            "Workflow",
                            "Code",
                            "Return",
                        ],
                    )
                if expected in ("Only invoice", "Provide one"):
                    self.assertNotIn("lookup", [t["id"] for t in r["trace"]])

    def test_ambiguous_and_override(self):
        g = graph()
        run = advance(begin(g, "Review INV-1042 and INV-1024"), "run")
        self.assertNotIn("An Phú", run["answer"])
        step(g, "gate")["mock"] = "yes"
        run = advance(begin(g, "Approve INV-1042"), "run")
        self.assertEqual(run["status"], "Blocked")
        self.assertNotIn("An Phú", json.dumps(run["trace"], ensure_ascii=False))

    def test_validation(self):
        for case in [
            "bad_link",
            "cycle",
            "unknown",
            "raw_code",
            "missing",
            "invalid_port",
            "duplicate",
        ]:
            g = graph()
            if case == "bad_link":
                g["links"][0]["target"] = "absent"
            if case == "cycle":
                g["links"][-1]["target"] = "route"
            if case == "unknown":
                g["nodes"][1]["kind"] = "Unknown"
            if case == "raw_code":
                g["nodes"][1]["setting"] = "new function"
            if case == "missing":
                g["links"].pop(2)
            if case == "invalid_port":
                g["links"][0]["port"] = "yes"
            if case == "duplicate":
                g["links"].append(g["links"][0])
            with self.subTest(case=case), self.assertRaises(ValueError):
                validate(g)

    def test_breakpoint_and_step(self):
        g = graph()
        step(g, "reason")["breakpoint"] = True
        step(g, "lookup")["mock"] = "Fixture 32"
        r = begin(g, CAT["samples"][0])
        advance(r, "run")
        self.assertEqual(
            (r["status"], r["cursor"], len(r["trace"])), ("Breakpoint", "reason", 3)
        )
        advance(r, "step")
        self.assertEqual(len(r["trace"]), 4)
        advance(r, "run")
        self.assertEqual(r["answer"], "Fixture 32")
        with self.assertRaises(ValueError):
            advance(r, "run")

    def test_human_approval_and_no_dispatch(self):
        g = graph()
        step(g, "lookup")["kind"] = "Human Approval"
        step(g, "format")["kind"] = "Send Email"
        for command in ("approve", "reject"):
            r = advance(begin(g, CAT["samples"][0]), "run")
            self.assertEqual(r["status"], "Approval")
            with self.assertRaises(ValueError):
                advance(r, "run")
            advance(r, command)
            if command == "reject":
                self.assertEqual(r["status"], "Rejected")
            else:
                self.assertIn("no external action", r["trace"][-2]["output"])
        step(g, "lookup")["kind"] = "Send Email"
        self.assertEqual(
            advance(begin(g, CAT["samples"][0]), "run")["status"], "Blocked"
        )

    def test_persistence_revision_and_session(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "dev.db"
            store = RunStore(path)
            r = store.save(
                "A",
                {"graph": graph(), "command": "step", "question": CAT["samples"][0]},
            )
            store.db.close()
            s = RunStore(path)
            self.assertEqual(s.latest("B"), [])
            self.assertEqual(s.latest("A")[0]["id"], r["id"])
            req = {"command": "run", "id": r["id"], "revision": 1}
            with self.assertRaises(PermissionError):
                s.save("B", req)
            self.assertEqual(s.save("A", req)["status"], "Completed")
            with self.assertRaises(Conflict):
                s.save("A", req)
            s.db.close()

    def test_iam_and_team(self):
        with patch.dict(os.environ, {"STUDIO_PROXY_SECRET": "demo"}):
            headers = {
                "X-Studio-Secret": "demo",
                "X-Studio-Subject": "reader",
                "X-Studio-Roles": "Payables Explorer",
                "X-Studio-Teams": "Payables",
            }
            with self.assertRaises(PermissionError):
                identity({})
            for name in headers:
                with self.assertRaises(PermissionError):
                    identity(
                        headers | {name: "" if name == "X-Studio-Subject" else "other"}
                    )
            authorize(headers, {"command": "run", "graph": graph()})
            for body in (
                {"command": "step"},
                {"command": "approve"},
                {"command": "run", "graph": {}},
            ):
                with self.assertRaises(PermissionError):
                    authorize(headers, body)
            uid, token = identity(headers)
            self.assertEqual(
                identity(headers | {"Cookie": "studio_dev=" + token})[0], uid
            )
            self.assertNotEqual(
                identity(
                    headers
                    | {
                        "Cookie": "studio_dev=" + token,
                        "X-Studio-Subject": "someone else",
                    }
                )[0],
                uid,
            )

    def test_adb_mtls_configuration(self):
        with (
            tempfile.TemporaryDirectory() as wallet,
            patch.dict(
                os.environ,
                {
                    "WORKFLOW_STORE": "adb",
                    "ADB_DSN": "fusion_low",
                    "ADB_USER": "DEV",
                    "ADB_PASSWORD": "mock",
                    "ADB_WALLET_PASSWORD": "mock",
                    "ADB_WALLET_DIR": wallet,
                },
                clear=True,
            ),
            patch("oracledb.connect") as connect,
        ):
            with self.assertRaises(PermissionError):
                identity({})
            with self.assertRaises(RuntimeError):
                adb_connect()
            (Path(wallet) / "ewallet.pem").touch()
            (Path(wallet) / "tnsnames.ora").write_text(
                "fusion_low = (description=(address=(protocol=tcps)(host=adb.example.com)(port=1522))"
                "(connect_data=(service_name=demo_low))(security=(ssl_server_dn_match=no)))"
            )
            adb_connect()
            kw = connect.call_args.kwargs
            self.assertEqual(kw["params"].wallet_location, wallet)
            self.assertTrue(kw["params"].ssl_server_dn_match)
            self.assertEqual(kw["params"].protocol, "tcps")
            with patch("oracledb.create_pool") as pool:
                adb_connect(4)
                self.assertEqual(pool.call_args.kwargs["max"], 4)
                self.assertTrue(pool.call_args.kwargs["params"].ssl_server_dn_match)
                with self.assertRaises(RuntimeError):
                    adb_connect(9)
            connect.side_effect = RuntimeError("offline")
            with self.assertRaises(RuntimeError):
                RunStore().latest("unavailable")
