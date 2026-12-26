"""Exercise the deployment gate and read-only connection endpoint without tenant data."""

import json
import os
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from control.check import deployment_check, main
from control.storage import adb_connect
from server import create_server


class WorkflowConnection(unittest.TestCase):
    def setUp(self):
        self.wallet = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (self.wallet / "ewallet.pem").touch()
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "ADB_USER": "TESTER",
                    "ADB_PASSWORD": "test-password",
                    "ADB_WALLET_DIR": str(self.wallet),
                    "ADB_WALLET_PASSWORD": "test-wallet",
                    "ADB_DSN": "studio_low",
                    "WORKFLOW_STORE": "adb",
                    "STUDIO_PROXY_SECRET": "test-proxy",
                },
                clear=True,
            )
        )
        self.connect = self.enterContext(patch("oracledb.connect"))
        self.cursor = self.connect.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        self.write_alias("tcps")

    def write_alias(self, protocol):
        (self.wallet / "tnsnames.ora").write_text(
            f"studio_low = (description=(retry_count=20)(address=(protocol={protocol})(host=adb.example.com)(port=1522))"
            "(connect_data=(service_name=studio_low))(security=(ssl_server_dn_match=yes)))"
        )

    def test_no_plaintext_or_arbitrary_database_address(self):
        self.write_alias("tcp")
        with self.assertRaises(RuntimeError):
            adb_connect()
        os.environ["ADB_DSN"] = "tcps://other.example.com:1522/x"
        with self.assertRaises(RuntimeError):
            adb_connect()
        self.connect.assert_not_called()

    def test_preflight_stops_for_incomplete_configuration(self):
        output = StringIO()
        with redirect_stderr(output):
            os.environ.pop("STUDIO_PROXY_SECRET")
            self.assertEqual(deployment_check(), 2)
            os.environ["WORKFLOW_STORE"] = "sqlite"
            self.assertEqual(deployment_check(), 2)
            os.environ.pop("ADB_PASSWORD")
            self.assertEqual(main(), 2)
        self.assertIn("ADB_PASSWORD", output.getvalue())
        self.assertNotIn("test-wallet", output.getvalue())
        self.connect.assert_not_called()
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(deployment_check(), 0)

    def test_check_schema_and_sanitize_errors(self):
        output = StringIO()
        with redirect_stderr(output), redirect_stdout(output):
            self.assertEqual(deployment_check(), 0)
            params = self.connect.call_args.kwargs["params"]
            self.assertEqual(params.retry_count, 0)
            self.assertTrue(params.ssl_server_dn_match)
            self.assertEqual(self.cursor.execute.call_count, 3)
            self.assertIn(
                "studio_application", self.cursor.execute.call_args_list[1].args[0]
            )
            self.assertIn("studio_retail_sample", self.cursor.execute.call_args.args[0])
            self.assertIn("WHERE 1=0", self.cursor.execute.call_args.args[0])
            self.cursor.execute.side_effect = RuntimeError(
                "Sensitive user, schema or table error"
            )
            self.assertEqual(main(), 1)
            self.connect.side_effect = OSError("Sensitive network error")
            self.assertEqual(main(), 1)
        self.assertNotIn("Sensitive", output.getvalue())
        self.assertIn("workflow table access", output.getvalue())
        self.assertIn("mTLS connection", output.getvalue())

    def test_connection_route_uses_iam_and_cannot_disclose_credentials(self):
        service = create_server(("127.0.0.1", 0), None)
        self.addCleanup(service.server_close)
        threading.Thread(target=service.serve_forever, daemon=True).start()
        self.addCleanup(service.shutdown)
        url = f"http://127.0.0.1:{service.server_port}/api/fusion/workflows/connection"
        with self.assertRaises(HTTPError) as denied:
            urlopen(url, timeout=4)
        self.assertEqual(denied.exception.code, 403)
        self.connect.assert_not_called()
        req = Request(
            url,
            headers={
                "X-Studio-Subject": "test",
                "X-Studio-Teams": "Payables",
                "X-Studio-Roles": "Payables Explorer",
                "X-Studio-Secret": "test-proxy",
            },
        )
        with urlopen(req, timeout=4) as result:
            self.assertIn("no-store", result.headers["Cache-Control"])
            self.assertEqual(json.load(result), {"storage": "adb", "readable": True})
        self.connect.side_effect = OSError("Sensitive error")
        with self.assertRaises(HTTPError) as down:
            urlopen(req, timeout=4)
        self.assertEqual(down.exception.code, 503)
        self.assertNotIn(b"Sensitive", down.exception.read())
        self.assertFalse(hasattr(service.runs, "db"))

    def test_application_and_sample_access_require_trusted_context(self):
        service = create_server(("127.0.0.1", 0), None)
        self.addCleanup(service.server_close)
        threading.Thread(target=service.serve_forever, daemon=True).start()
        self.addCleanup(service.shutdown)
        base = f"http://127.0.0.1:{service.server_port}/api/fusion/"
        headers = {
            "X-Studio-Subject": "demo1",
            "X-Studio-Secret": "test-proxy",
            "X-Studio-Teams": "Studio",
            "X-Studio-Roles": "Studio Explorer",
        }
        for route in ("applications", "retail?source=H%C3%A0%20N%E1%BB%99i"):
            with self.assertRaises(HTTPError) as denied:
                urlopen(base + route, timeout=4)
            self.assertEqual(denied.exception.code, 403)
        with self.assertRaises(HTTPError) as denied:
            urlopen(Request(base + "applications", headers=headers), timeout=4)
        self.assertEqual(denied.exception.code, 403)
        self.connect.assert_not_called()
        self.cursor.fetchmany.return_value = [("Cầu Giấy", "Hà Nội", 7.6, 3, 89, 83)]
        with urlopen(
            Request(base + "retail?source=H%C3%A0%20N%E1%BB%99i", headers=headers),
            timeout=4,
        ) as result:
            self.assertEqual(json.load(result)["storage"], "adb")
        self.assertEqual(self.cursor.execute.call_args.args[1], {"region": "Hà Nội"})
        headers["X-Studio-Roles"] = "Studio Designer"
        self.cursor.fetchall.return_value = []
        with urlopen(
            Request(base + "applications", headers=headers), timeout=4
        ) as result:
            self.assertEqual(json.load(result)["versions"], [])
        self.assertIn("WHERE owner_id=:owner", self.cursor.execute.call_args.args[0])
        self.connect.side_effect = OSError("sensitive")
        with self.assertRaises(HTTPError) as down:
            urlopen(Request(base + "applications", headers=headers), timeout=4)
        self.assertEqual(down.exception.code, 503)
        self.assertNotIn(b"sensitive", down.exception.read())
