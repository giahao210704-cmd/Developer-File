"""Studio no-code flows against the built site and an ephemeral HTTP server."""

import json
import os
import threading
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

import studio_api
from server import create_server


class StudioUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.settings = patch.multiple(
            studio_api, GPT="", FUSION="", VECTOR="", sentry=None, ACCESS=""
        )
        cls.settings.start()
        cls.server = create_server(("127.0.0.1", 0), None)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium")
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.settings.stop()

    def setUp(self):
        self.p = self.browser.new_page(viewport={"width": 1440, "height": 900})
        self.p.set_default_timeout(4500)
        self.errors = []
        self.p.on("pageerror", lambda e: self.errors.append(str(e)))
        self.p.goto(f"http://127.0.0.1:{self.server.server_port}/classic/")
        self.p.locator(".tile").first.wait_for()

    def tearDown(self):
        self.p.close()
        self.assertFalse(self.errors)

    def click(self, name):
        self.p.get_by_role("button", name=name, exact=True).click()

    def test_canvas_and_published_version(self):
        p = self.p
        self.click("1 column")
        expect(p.locator(".tiles")).to_have_class("tiles columns1 Dashboard")
        self.click("Undo")
        p.locator(".tile.blue").drag_to(p.locator(".tile.purple"))
        expect(p.locator(".tile h3").nth(1)).to_have_text("Sales Pipeline")
        self.click("Edit Finance Planning")
        self.click("Clone")
        expect(p.locator(".tile")).to_have_count(6)
        p.get_by_label("App Name").fill("My workspace")
        self.click("Preview")
        expect(p.locator(".chat")).to_have_count(0)
        p.locator(".priority").first.click()
        self.click("Approve")
        expect(p.locator(".priority .badge")).to_have_text("Approved")
        self.click("Publish")
        self.click("Confirm publish")
        expect(p.locator("nav .badge")).to_have_text("Published v1")
        self.click("Edit")
        p.get_by_label("App Name").fill("Changed draft")
        p.reload()
        expect(p.locator(".hero h1")).to_have_text("Changed draft")
        self.click("Agentic App Builder")
        self.click("View v1")
        expect(p.locator(".hero h1")).to_have_text("My workspace")

    def test_chat_pages_export_and_scratch(self):
        p = self.p
        self.click("New application")
        self.click("Start from scratch")
        expect(p.locator(".empty")).to_be_visible()
        self.click("Publish")
        expect(p.get_by_role("status")).to_contain_text("configured agent")
        p.locator(".composer textarea").fill("Add Finance Planning and benefits")
        self.click("Send prompt")
        expect(p.locator(".tile")).to_have_count(2)
        p.get_by_text("Pages & pattern").click()
        self.click("Add page")
        self.click("Add section")
        self.click("CX")
        p.locator("dialog .agentList button").first.click()
        self.click("Mock data")
        expect(p.get_by_role("status")).to_contain_text("No Fusion gateway")
        with p.expect_download() as f:
            self.click("Export manifest")
        app = json.loads(Path(f.value.path()).read_text())["application"]
        self.assertEqual(app["pages"][1]["tiles"][0]["kind"], "sales")
        self.assertFalse(app["live"])

    def test_actions_and_communication(self):
        p = self.p
        self.click("Actions")
        p.get_by_label("Step type").select_option("Refresh")
        self.click("Add step")
        p.get_by_label("Move step up").last.click()
        p.get_by_label("Remove step").first.click()
        expect(p.locator(".step")).to_have_count(4)
        self.click("Run action")
        expect(p.locator("dialog")).to_contain_text("Email")
        self.click("Close")
        self.click("Templates")
        for fmt in ["PowerPoint", "PDF", "Podcast", "Text"]:
            self.click(fmt)
            self.click("Generate script" if fmt == "Podcast" else "Generate draft")
            with p.expect_download() as f:
                p.locator("dialog button.thin").click()
            path = Path(f.value.path())
            if fmt == "PowerPoint":
                with zipfile.ZipFile(path) as z:
                    self.assertIn("ppt/slides/slide1.xml", z.namelist())
            elif fmt == "PDF":
                self.assertTrue(path.read_bytes().startswith(b"%PDF"))
            else:
                self.assertIn("112k", path.read_text())
            self.click("Close")

    def test_phone(self):
        p = self.p
        p.set_viewport_size({"width": 390, "height": 844})
        self.click("Show Ask Oracle")
        expect(p.locator(".composer")).to_be_visible()
        p.keyboard.press("Escape")
        self.click("Show settings")
        expect(p.get_by_label("App Name")).to_be_visible()
        self.click("Hide panel")
        self.click("Preview")
        self.click("Show actions")
        expect(p.locator(".priority")).to_be_visible()
        self.assertLessEqual(p.evaluate("document.body.scrollWidth"), 390)

    def test_build_via_sse(self):
        p = self.p

        def mock(route):
            req = route.request
            if req.method == "GET":
                return route.fulfill(
                    json={
                        "model": True,
                        "live": False,
                        "vector": False,
                        "telemetry": False,
                    }
                )
            self.assertEqual(req.post_data_json["intent"], "build")
            route.fulfill(
                content_type="text/event-stream",
                body='data: {"type":"start"}\\n\\ndata: {"type":"result","text":"Added Benefits Analyst.","added":["benefits","unknown"],"removed":[]}\\n\\n'.replace(
                    "\\n", "\n"
                ),
            )

        p.route("**/api/studio", mock)
        p.reload()
        expect(p.locator(".model")).to_contain_text("Configured")
        p.locator(".composer textarea").fill("add benefits")
        self.click("Send prompt")
        expect(p.locator(".tile")).to_have_count(6)
        expect(p.locator(".tile h3").last).to_have_text("Benefits Analyst")
