import json
import os
import sqlite3
import tempfile
import threading
import unittest
from contextlib import nullcontext
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import Mock, patch

import oracledb

from control.retail_agent import answer, classify
from control.retail_feed import NETWORK, encode, export_frame, parse_export
from control.retail_sync import sync
from control.storage import Conflict, RunStore
from server import create_server

CSV = """district,city,revenue_bn,stock_risk,readiness,fulfilment
Quận 3,Hồ Chí Minh City,7.21,8,91,98
Đống Đa,Hà Nội,3.14,1,90,92
"""
QUESTION = {
    "source": NETWORK,
    "question": "Doanh thu?",
    "locale": "vi-VN",
    "revision": None,
}


class RetailFeed(unittest.TestCase):
    def setUp(self):
        env = patch.dict(
            os.environ,
            {
                "WORKFLOW_STORE": "sqlite",
                "STUDIO_RETAIL_SOURCE": "jupyter",
                "RETAIL_LLM": "local",
            },
            clear=True,
        )
        env.start()
        self.addCleanup(env.stop)
        self.rows = parse_export(CSV.encode())
        self.store = RunStore()
        self.addCleanup(self.store.db.close)

    def test_export_requires_valid_aggregates(self):
        frame = Mock()
        frame.to_csv.return_value = CSV
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "retail.csv"
            self.assertEqual(export_frame(frame, path), 2)
            self.assertEqual(path.stat().st_mode & 0o077, 0)
            self.assertEqual(parse_export(path.read_bytes()), self.rows)
            for invalid in [
                CSV + "\n",
                CSV.replace("district", "name,email"),
                CSV.replace("7.21", "-1"),
                CSV.replace("7.21", "NaN"),
                CSV.replace("91", "101"),
                CSV.replace("Quận 3", "=cmd"),
                CSV.replace("Quận 3", "đống đa"),
                CSV.replace("Hà Nội", "Unknown"),
                CSV.splitlines()[0],
                CSV.replace("7.21", "7.215"),
            ]:
                frame.to_csv.return_value = invalid
                with self.assertRaises(ValueError):
                    export_frame(frame, path)
                self.assertEqual(path.read_text(), CSV)

    def test_sync_verified_atomic_idempotent_and_separate(self):
        with self.assertRaises(sqlite3.Error):
            self.store.retail(NETWORK)
        self.assertTrue(sync(self.store, self.rows))
        self.assertFalse(sync(self.store, self.rows[::-1]))
        original = self.store.retail(NETWORK)
        self.assertTrue(self.store.check()["readable"])
        self.assertEqual(self.store.retail("Hà Nội")["rows"], self.rows[1:])
        with self.assertRaises(RuntimeError):
            self.store.retail("Đà Nẵng")
        with (
            patch("control.retail_sync.read_feed", side_effect=RuntimeError()),
            self.assertRaises(RuntimeError),
        ):
            sync(self.store, self.rows[:1])
        self.assertEqual(original, self.store.retail(NETWORK))
        with self.store.db:
            self.store.db.execute("UPDATE studio_retail_feed SET revision='bad'")
        with self.assertRaises(RuntimeError):
            self.store.retail(NETWORK)
        with patch.dict(os.environ, STUDIO_RETAIL_SOURCE="sample"):
            self.assertEqual(len(self.store.retail(NETWORK)["rows"]), 6)
        with (
            patch.dict(os.environ, STUDIO_RETAIL_SOURCE="typo"),
            self.assertRaises(RuntimeError),
        ):
            self.store.retail(NETWORK)

    def test_oracle_uses_row_lock_clob_bind_and_readback(self):
        payload, revision = encode(self.rows)
        cursor = Mock()
        lob = Mock()
        lob.read.return_value = payload
        cursor.fetchone.side_effect = [(None,), (revision, lob)]
        store = Mock(backend="adb")
        store.transaction.return_value = nullcontext(cursor)
        self.assertTrue(sync(store, self.rows))
        self.assertIn("FOR UPDATE", cursor.execute.call_args_list[0].args[0])
        cursor.setinputsizes.assert_called_once_with(payload=oracledb.DB_TYPE_CLOB)
        self.assertEqual(cursor.execute.call_args_list[1].args[1]["payload"], payload)

    def test_agent_rejects_stale_revision_and_unrecognized_fields(self):
        sync(self.store, self.rows)
        with self.assertRaises(Conflict):
            answer(self.store, QUESTION)
        with self.assertRaises(ValueError):
            answer(self.store, dict(QUESTION, sql="SELECT *"))
        revision = self.store.retail(NETWORK)["revision"]
        result = answer(self.store, dict(QUESTION, revision=revision))
        self.assertEqual(
            result["values"],
            {"revenue": 10.35, "inventory": 9, "workforce": 91, "fulfilment": 95},
        )
        self.assertEqual(result["metric"], "revenue")
        for q, m in [
            ("在庫", "inventory"),
            ("تسليم", "fulfilment"),
            ("Staff", "workforce"),
        ]:
            self.assertEqual(classify(q, "en-US")[0], m)

    def test_model_can_only_choose_a_metric(self):
        sync(self.store, self.rows)
        revision = self.store.retail(NETWORK)["revision"]
        with (
            patch.dict(os.environ, RETAIL_LLM="gpt-oss-120b"),
            patch("studio_api.enabled", return_value=True),
            patch("studio_api.upstream") as api,
        ):
            with self.assertRaises(RuntimeError):
                classify("sales", "en-US")
            api.assert_not_called()
            os.environ["STUDIO_PROXY_SECRET"] = "fixture"
            for content in [
                '{"metric":"inventory","sql":"DELETE"}',
                '{"metric":"DELETE"}',
                "not json",
            ]:
                api.return_value = {"choices": [{"message": {"content": content}}]}
                with self.assertRaises(RuntimeError):
                    classify("sales", "en-US")
            api.return_value = {
                "choices": [{"message": {"content": '{"metric":"inventory"}'}}]
            }
            result = answer(self.store, dict(QUESTION, revision=revision))
            self.assertEqual(result["metric"], "inventory")
            request = str(api.call_args.args[2])
            for private in ("Đống Đa", "7.21", revision, "fixture"):
                self.assertNotIn(private, request)

    def test_live_feed_requires_studio_identity_on_both_endpoints(self):
        server = create_server(("127.0.0.1", 0), None)
        self.addCleanup(server.runs.db.close)
        self.addCleanup(server.server_close)
        sync(server.runs, self.rows)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)

        def call(headers):
            statuses = []
            for method, path, body in [
                ("GET", "?source=Vietnam%20retail%20network", None),
                (
                    "POST",
                    "/ask",
                    json.dumps(dict(QUESTION, revision=encode(self.rows)[1])),
                ),
            ]:
                conn = HTTPConnection(*server.server_address, timeout=4)
                try:
                    conn.request(
                        method,
                        "/api/fusion/retail" + path,
                        body,
                        {"Content-Type": "application/json", **headers},
                    )
                    res = conn.getresponse()
                    statuses.append(res.status)
                    self.assertIn("no-store", res.getheader("Cache-Control"))
                    res.read()
                finally:
                    conn.close()
            return statuses

        self.assertEqual(call({}), [403, 403])
        os.environ["STUDIO_PROXY_SECRET"] = "fixture"
        headers = {
            "X-Studio-Secret": "fixture",
            "X-Studio-Subject": "manager",
            "X-Studio-Roles": "Payables Designer",
            "X-Studio-Teams": "Payables",
        }
        self.assertEqual(call(headers), [403, 403])
        headers.update(
            {"X-Studio-Roles": "Studio Explorer", "X-Studio-Teams": "Studio"}
        )
        self.assertEqual(call(headers), [200, 200])
