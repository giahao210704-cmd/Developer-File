import json
import threading
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from openpyxl import load_workbook
from pptx import Presentation

from allocation.service import PlanningService
from server import create_server


class ServerTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.server = create_server(("127.0.0.1", 0), PlanningService(Path(tmp.name) / "test.db"))
        self.addCleanup(self.server.server_close)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}/api/allocation"

    def call(self, body=None, query=""):
        request = Request(
            self.base + query,
            headers={"Content-Type": "application/json"},
            data=json.dumps(body).encode() if body else None,
        )
        with urlopen(request, timeout=10) as resp:
            return resp.read() if query else json.load(resp)

    def test_reports_and_history(self):
        p = self.call()

        def report(kind):
            return self.call(query=f"/report?format={kind}&revision={p['revision']}")

        self.assertTrue(report("pdf").startswith(b"%PDF"))
        wb = load_workbook(BytesIO(report("xlsx")))
        self.assertEqual(sum(row[6].value for row in list(wb["Accounts"].rows)[1:]), 10000)
        slides = Presentation(BytesIO(report("pptx"))).slides
        self.assertEqual(len(slides), 3)
        self.assertIn(
            "Meridian Health", [shape.text for shape in slides[1].shapes if shape.has_text_frame]
        )
        self.call({"action": "approve", "revision": 1, "reason": "Confirmed"})
        with self.assertRaises(HTTPError) as exc:
            report("pdf")
        exc.exception.close()
        self.assertEqual(exc.exception.code, 409)

    def test_command_rejections(self):
        self.call()
        for request, status in [
            ({"action": "writeback"}, 403),
            ({"revision": 1, "action": "approve"}, 400),
            ({"action": "recalculate", "revision": 1, "available": -2}, 400),
            ({"action": "recalculate", "revision": 0, "available": 9000}, 409),
        ]:
            with self.assertRaises(HTTPError) as exc:
                self.call(request)
            exc.exception.close()
            self.assertEqual(exc.exception.code, status)
        self.assertEqual(self.call()["revision"], 1)
