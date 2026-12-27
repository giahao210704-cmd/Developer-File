"""The real Node gateway, Python data service and browser, with no provider keys."""

import os
import subprocess
import threading
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from server import create_server


class AgentRuntime(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.backend = create_server(("127.0.0.1", 0), None)
        cls.addClassCleanup(cls.backend.runs.db.close)
        cls.addClassCleanup(cls.backend.server_close)
        threading.Thread(target=cls.backend.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.backend.shutdown)
        cls.gateway = subprocess.Popen(
            [
                "node",
                "--input-type=module",
                "-e",
                """
              import {gateway} from './fusion-agent-mvp/gateway/server.mjs'
              const {publicServer:s}=gateway(process.env,fetch,()=>{})
              s.listen(0,'127.0.0.1',()=>console.log(s.address().port))
            """,
            ],
            env={
                "PATH": os.environ["PATH"],
                "STUDIO_LOCAL_RUNTIME": "1",
                "STUDIO_BACKEND": f"http://127.0.0.1:{cls.backend.server_port}",
            },
            stdout=subprocess.PIPE,
            text=True,
        )
        cls.addClassCleanup(cls.gateway.stdout.close)
        cls.addClassCleanup(cls.gateway.wait, 5)
        cls.addClassCleanup(cls.gateway.terminate)
        cls.base = f"http://127.0.0.1:{int(cls.gateway.stdout.readline())}"
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        cls.browser = cls.pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium")
        )
        cls.addClassCleanup(cls.browser.close)

    def start(self, lang="en-US", width=1440):
        self.errors = []
        page = self.browser.new_page(
            viewport={"width": width, "height": 850}, reduced_motion="reduce"
        )
        self.addCleanup(page.close)
        page.set_default_timeout(8000)
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.add_init_script(
            "localStorage.setItem('fusion.studio.locale','" + lang + "')"
        )
        page.goto(self.base + "/applications/")
        page.locator(".ask .lucide-bot").first.click()
        expect(page.locator(".arToolbar")).to_be_visible()
        return page

    def snapshot(self, p, name):
        if os.getenv("RUNTIME_SHOTS"):
            p.wait_for_timeout(350)
            p.screenshot(
                path=Path(os.environ["RUNTIME_SHOTS"]) / ("Runtime-" + name + ".png")
            )

    def test_conversation(self):
        p = self.start()
        self.snapshot(p, "start")
        expect(p.locator(".agentRuntime aside nav button")).to_have_count(6)
        field = p.locator(".arCompose textarea")

        def submit(text):
            field.fill(text)
            field.press("Enter")

        submit("stock")
        expect(p.locator(".arFacts")).to_contain_text("24")
        submit("What about now?")
        expect(p.locator(".arFacts")).to_have_count(2)
        self.snapshot(p, "conversation")
        p.get_by_role("button", name="API trace").click()
        expect(p.locator(".arTrace")).to_contain_text("/v1/responses")
        p.get_by_role("button", name="Conversation", exact=True).click()
        p.get_by_label("API", exact=True).select_option("1")
        submit("revenue")
        expect(p.locator(".arFacts")).to_contain_text("48,600,000,000")
        p.locator(".arCompose select").select_option("calculate")
        submit("2 + 7")
        expect(p.locator(".arThread")).to_contain_text("2 + 7 = 9")
        p.locator(".arCompose select").select_option("file_search")
        p.locator(".arCompose input").set_input_files(
            {
                "name": "review.txt",
                "mimeType": "text/plain",
                "buffer": b"Alpha\nDelivery on Friday",
            }
        )
        submit("Delivery")
        expect(p.locator(".arThread")).to_contain_text("L2 · Delivery on Friday")
        p.locator(".arFollow button").first.click()
        expect(p.get_by_role("textbox", name="Review content")).to_have_value(
            "L2 · Delivery on Friday"
        )
        self.assertFalse(self.errors)

    def test_failed_send_keeps_question_and_retry_is_explicit(self):
        p = self.start()
        calls = []

        def fail_once(route):
            calls.append(route.request.post_data_json["input"])
            if len(calls) == 1:
                route.fulfill(status=503, json={"error": "offline"})
            else:
                route.continue_()

        p.route("**/v1/responses", fail_once)
        field = p.locator(".arCompose textarea")
        field.fill("Check inventory")
        field.press("Enter")
        expect(p.locator(".arQuestion")).to_have_text("Check inventory")
        expect(p.locator(".arCompose [role=alert]")).to_be_visible()
        expect(field).to_have_value("Check inventory")
        self.assertEqual(calls, ["Check inventory"])
        p.get_by_role("button", name="Retry", exact=True).click()
        expect(p.locator(".arFacts")).to_contain_text("24")
        expect(p.locator(".arQuestion")).to_have_count(1)
        expect(field).to_have_value("")
        self.assertEqual(calls, ["Check inventory"] * 2)

    def test_blocks_and_services(self):
        p = self.start("vi-VN")
        for i in range(6):
            p.locator(".agentRuntime aside nav button").nth(i).click()
            expect(p.locator(".arIntro")).to_be_visible()
            if i == 3:
                expect(p.locator(".arWidget")).to_be_visible()
                self.snapshot(p, "widget")
        p.locator(".arMain>nav button").nth(1).click()
        self.assertGreater(p.locator(".arOci").bounding_box()["height"], 320)
        expect(p.locator(".arServices button")).to_have_count(4)
        self.snapshot(p, "oci")
        for i, count in enumerate([9, 2, 2, 4]):
            p.locator(".arServices button").nth(i).click()
            expect(p.locator(".arOperations button")).to_have_count(count)
            expect(p.locator(".arOci .primary")).to_be_disabled()
        self.assertFalse(self.errors)

    def test_mobile(self):
        for lang in ["ja-JP", "ar-AE", "vi-VN"]:
            p = self.start(lang, 390)
            p.locator(".arCompose textarea").fill("inventory")
            p.locator(".arCompose textarea").press("Enter")
            expect(p.locator(".arFacts")).to_contain_text("24")
            self.snapshot(p, lang)
            for selector in [
                ".window",
                ".agentRuntime",
                ".arMain",
                ".arThread",
                ".arCompose",
            ]:
                self.assertTrue(
                    p.locator(selector).evaluate(
                        "el=>el.scrollWidth<=el.clientWidth+1"
                    ),
                    (lang, selector),
                )
            self.assertFalse(self.errors)
            p.close()
