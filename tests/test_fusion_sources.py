"""Integration coverage for the GitHub, ORDS and Hugging Face Reader adapters."""

from http.client import HTTPConnection
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from urllib.error import HTTPError
import json
import os
import threading

from server import create_server
from source_api import ORDER


class SourceAPI(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = create_server(("127.0.0.1", 0), None)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, body, headers=None):
        c = HTTPConnection(*self.server.server_address, timeout=4)
        try:
            c.request(
                "POST",
                "/api/fusion/source",
                json.dumps(body),
                {"Content-Type": "application/json", **(headers or {})},
            )
            res = c.getresponse()
            self.assertIn("no-store", res.getheader("Cache-Control"))
            return res.status, json.loads(res.read())
        finally:
            c.close()

    def test_repository_fixture(self):
        status, obj = self.request({"provider": "GitHub"})
        self.assertEqual(status, 200)
        self.assertTrue(obj["revision"].startswith("c1ae94f"))
        self.assertEqual(dict(zip(obj["columns"], obj["rows"][0])), ORDER)
        self.assertEqual(
            [ORDER[k] for k in ("po_number", "currency_code", "total_amount")],
            ["PO-1001", "USD", 12500],
        )

    @patch("source_api.read_json")
    def test_hf_layout_and_url(self, read):
        read.return_value = (
            {"rows": [{"row": {"store": "Hà Nội", "sales": 123, "extra": {}}}] * 31},
            "rev-1",
        )
        status, obj = self.request(
            {
                "provider": "Hugging Face",
                "dataset": "org/data",
                "config": "vi",
                "split": "test",
            }
        )
        self.assertEqual(status, 200)
        self.assertEqual(obj["columns"], ["store", "sales"])
        self.assertEqual(len(obj["rows"]), 25)
        self.assertEqual(obj["revision"], "rev-1")
        url = urlsplit(read.call_args.args[0])
        self.assertEqual(
            (url.scheme, url.hostname, url.path),
            ("https", "datasets-server.huggingface.co", "/rows"),
        )
        self.assertEqual(
            parse_qs(url.query),
            dict(
                dataset=["org/data"],
                config=["vi"],
                split=["test"],
                offset=["0"],
                length=["25"],
            ),
        )

    @patch("source_api.read_json")
    def test_external_error_does_not_substitute_a_mock(self, read):
        body = {
            "provider": "Hugging Face",
            "dataset": "org/data",
            "config": "default",
            "split": "train",
        }
        read.return_value = ({"rows": []}, "")
        self.assertEqual(self.request(body)[0], 422)
        read.side_effect = HTTPError("remote", 403, "Forbidden", {}, None)
        code, obj = self.request(body)
        self.assertEqual(code, 502)
        self.assertIn("403", obj["error"])
        self.assertNotIn("rows", obj)

    @patch("source_api.read_json")
    def test_invalid_selection_and_unauthorized_ords_never_connect(self, read):
        self.assertEqual(
            self.request(
                {
                    "provider": "Hugging Face",
                    "dataset": "https://localhost",
                    "config": "default",
                    "split": "train",
                }
            )[0],
            422,
        )
        self.assertEqual(
            self.request({"provider": "ORDS", "po": "PO-1001", "part": "header"})[0],
            403,
        )
        self.assertEqual(self.request({"provider": "other"})[0], 422)
        read.assert_not_called()

    @patch.dict(
        os.environ,
        ORDS_BASE_URL="https://ords.example.org",
        ORDS_USER="reader",
        ORDS_PASSWORD="test",
    )
    @patch("studio_api.ROLES", {"buyer"})
    @patch("studio_api.ACCESS", "test-proxy")
    @patch("source_api.read_json")
    def test_ords_matches_both_repository_paths(self, read):
        headers = {"X-Studio-Secret": "test-proxy", "X-Studio-Roles": "buyer"}
        for part, suffix, data in [
            ("header", "", ORDER),
            ("lines", "/lines", {"items": [{"qty": 12}]}),
        ]:
            read.return_value = (data, "")
            status, obj = self.request(
                {"provider": "ORDS", "po": "PO-1001", "part": part}, headers
            )
            self.assertEqual(status, 200)
            self.assertEqual(
                read.call_args.args[0],
                "https://ords.example.org/ords/fusion-agent/po/PO-1001" + suffix,
            )
            self.assertTrue(read.call_args.args[1].startswith("Basic "))
            self.assertEqual(obj["provider"], "ORDS")
        self.assertEqual(
            self.request(
                {"provider": "ORDS", "po": "PO-1001/../", "part": "header"}, headers
            )[0],
            422,
        )
