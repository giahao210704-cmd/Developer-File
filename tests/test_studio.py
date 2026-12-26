"""Contracts for the Studio gateway using local fixtures. No external traffic."""

import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import studio_api as api
from server import create_server

metrics = json.loads(Path("reports/fusion-metrics.example.json").read_text())


class Model(BaseHTTPRequestHandler):
    def do_POST(self):
        self.server.received = json.loads(
            self.rfile.read(int(self.headers["Content-Length"]))
        )
        obj = {
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "text": "Here is finance",
                                "added": ["finance", "anything"],
                                "removed": [],
                            }
                        )
                    }
                }
            ],
            "usage": {"total_tokens": 11},
        }
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode())


class StudioContract(unittest.TestCase):
    def server(self, s):
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        return "http://127.0.0.1:" + str(s.server_port)

    def setUp(self):
        self.url = self.server(create_server(("127.0.0.1", 0), None)) + "/api/studio"
        self.enterContext(
            patch.multiple(
                api,
                GPT="",
                FUSION="",
                VECTOR="",
                ROLES=set(),
                ACCESS="",
                MODEL="openai/gpt-oss-120b",
                sentry=None,
            )
        )
        self.enterContext(
            patch.dict(
                os.environ,
                {
                    "VERCEL": "",
                    "FUSION_METRICS_TOKEN": "",
                    "OCI_VECTOR_TOKEN": "",
                    "GPT_OSS_API_KEY": "",
                },
            )
        )

    def call(self, payload=None, headers=None):
        req = Request(
            self.url,
            data=json.dumps(payload).encode() if payload else None,
            headers={"Content-Type": "application/json", **(headers or {})},
        )
        try:
            with urlopen(req, timeout=5) as r:
                if r.headers.get_content_type() == "text/event-stream":
                    return r.status, [
                        json.loads(s[6:]) for s in r.read().decode().splitlines() if s
                    ]
                return r.status, json.load(r)
        except HTTPError as e:
            return e.code, json.load(e)

    def test_offline_and_disabled(self):
        self.assertFalse(any(self.call()[1].values()))
        self.assertEqual(self.call({"intent": "ask", "input": "hello"})[0], 503)
        self.assertEqual(self.call({"intent": "writeback"})[0], 400)
        self.assertEqual(self.call({"intent": "metrics"})[0], 403)
        self.assertEqual(self.call({"intent": "decision", "agent": "sales"})[0], 200)
        self.assertFalse(api.valid_url("http://remote.example"))
        self.assertFalse(api.valid_url("https://user:password@remote.example"))

    def test_iam_and_live_contract(self):
        api.ACCESS = "test"
        api.ROLES = {"Executive"}
        api.FUSION = "https://fusion.example"
        os.environ["FUSION_METRICS_TOKEN"] = "server-only"
        headers = {"X-Studio-Secret": "test", "X-Studio-Roles": "Viewer"}
        request = {"intent": "metrics"}
        with patch.object(api, "upstream", return_value=metrics) as upstream:
            self.assertEqual(self.call(request, headers)[0], 403)
            headers["X-Studio-Roles"] = "Executive"
            self.assertEqual(self.call(request, headers), (200, {"metrics": metrics}))
            upstream.assert_called_once_with(api.FUSION, "server-only")
            for invalid in (
                {},
                {"demand": [1]},
                dict(metrics, readiness=[0, 30, 101]),
                dict(metrics, benefits=[True, 22]),
                dict(metrics, target=[0, 0, 0, 0, 0, float("nan")]),
            ):
                upstream.return_value = invalid
                self.assertEqual(self.call(request, headers)[0], 502)

    def test_sse_model_binding(self):
        model = ThreadingHTTPServer(("127.0.0.1", 0), Model)
        api.GPT = self.server(model) + "/v1"
        payload = {
            "intent": "build",
            "input": "add finance",
            "metrics": metrics,
            "agents": [{"id": "sales"}],
        }
        self.assertTrue(self.call()[1]["model"])
        code, events = self.call(payload)
        self.assertEqual(code, 200)
        self.assertEqual(events[0]["type"], "start")
        self.assertEqual(events[-1]["added"], ["finance"])
        self.assertEqual(events[-1]["total_tokens"], 11)
        self.assertEqual(model.received["model"], "openai/gpt-oss-120b")
        self.assertEqual(self.call(dict(payload, intent="ask"))[1][-1]["added"], [])
        self.assertEqual(self.call(dict(payload, live=True))[0], 403)
        self.assertEqual(self.call(dict(payload, agents=[{"id": "unknown"}]))[0], 400)
        api.MODEL = "different-model"
        self.assertFalse(self.call()[1]["model"])

    def test_vector_context_and_bad_output(self):
        api.GPT = "https://model.example/v1"
        api.ACCESS = "test"
        api.ROLES = {"Executive"}
        api.VECTOR = "https://vector.example"
        os.environ["OCI_VECTOR_TOKEN"] = "server-only"
        with patch.object(
            api, "upstream", side_effect=[{"passages": ["fixture"]}, {"choices": []}]
        ) as service:
            payload = {
                "intent": "ask",
                "input": "Policy?",
                "metrics": metrics,
                "agents": [],
                "live": True,
            }
            events = self.call(
                payload, {"X-Studio-Secret": "test", "X-Studio-Roles": "Executive"}
            )[1]
            self.assertEqual(events[-1]["type"], "error")
            self.assertIn(
                "fixture", service.call_args.args[-1]["messages"][1]["content"]
            )
