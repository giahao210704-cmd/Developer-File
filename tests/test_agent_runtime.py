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
        page.locator(".ask .promptBrand").first.click()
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
        p.locator(".arCompose .promptBrand").click()
        p.locator(".arCompose select").select_option("calculate")
        submit("2 + 7")
        expect(p.locator(".arThread")).to_contain_text("2 + 7 = 9")
        p.locator(".arCompose .promptBrand").click()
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

    def test_stream_preserves_reader_and_tracks_only_current_step(self):
        p = self.start()
        # Explicitly advance the stream to inspect intermediate frames without
        # relying on provider latency, then end on a verified snapshot.
        p.evaluate("""() => {
          const fetch = window.fetch.bind(window)
          window.fetch = (url, options) => {
            if (url !== '/v1/responses') return fetch(url, options)
            const runId = options.headers['X-Studio-Run-Id']
            const body = new ReadableStream({ start(stream) {
              window.frame = event => {
                if(event.type === 'snapshot') event.snapshot.runId=runId
                const line='data: '+JSON.stringify({runId, ...event})+'\\n\\n'
                const bytes = new TextEncoder().encode(line)
                stream.enqueue(bytes.slice(0, 15))
                stream.enqueue(bytes.slice(15))
                if(event.type==='snapshot') stream.close()
              }
            }})
            return Promise.resolve(new Response(body,{headers:{'Content-Type':'text/event-stream'}}))
          }
        }""")
        field = p.locator(".arCompose textarea")
        field.fill("What is the stock risk?")
        field.press("Enter")
        expect(p.locator(".arQuestion")).to_have_text("What is the stock risk?")
        step = p.locator(".runStep")
        expect(step).to_have_text("Preparing an answer")

        def frame(**event):
            p.evaluate("e => window.frame(e)", event)

        frame(type="step", step={"tool": "file_search"})
        expect(step).to_have_text("Searching document")
        frame(type="step", step={"tool": "retail_metrics", "source": "Hà Nội", "metric": "inventory"})
        expect(step).to_have_count(1)
        expect(step).to_contain_text("Checking inventory Hà Nội")
        frame(type="delta", text="Hà Nội")
        expect(step).to_have_count(0)
        expect(p.locator(".partialReply")).to_have_text("Hà Nội")
        answer = "Hà Nội" + "\nStock" * 75
        frame(type="delta", text=answer[6:])
        feed = p.locator(".arThread")
        expect(p.locator(".partialReply")).to_have_text(answer)
        feed.evaluate("el=>el.scrollTop=20")
        jump = p.locator(".jumpReply")
        expect(jump).to_be_visible()
        frame(type="delta", text=" updated")
        expect(p.locator(".partialReply")).to_contain_text("updated")
        self.assertAlmostEqual(feed.evaluate("el=>el.scrollTop"),20,delta=1)
        frame(type="snapshot", snapshot={
            "status":"completed","result":{
                "model":"local-policy","id":"run-test","output_text":answer+" updated",
                "metadata":{"trace":["retail_metrics"],"stored":True,"block":"ask_oracle"}
            }
        })
        expect(p.locator(".partialReply")).to_have_count(0)
        self.assertAlmostEqual(feed.evaluate("el=>el.scrollTop"),20,delta=1)
        jump.click()
        expect(jump).to_be_hidden()
        self.assertLessEqual(feed.evaluate("el=>el.scrollHeight-el.scrollTop-el.clientHeight"),1)

    def test_snapshot_recovery_and_one_decision(self):
        p = self.start("vi-VN")
        p.locator(".agentRuntime aside nav button").nth(4).click()
        calls = []
        reads = []

        def lose_response(route):
            calls.append(route.request.method)
            upstream = route.fetch()
            self.assertTrue(upstream.ok)
            route.abort("connectionreset")

        p.route("**/v1/responses", lose_response)
        p.route("**/v1/runs/*/decision", lose_response)
        p.on("request", lambda r: reads.append(r.url) if "/v1/runs/" in r.url and r.method=="GET" else None)
        field = p.locator(".arCompose textarea")
        field.fill("Kiểm tra tồn kho")
        field.press("Enter")
        expect(p.locator(".arQuestion")).to_have_text("Kiểm tra tồn kho")
        card = p.locator(".decisionCard")
        expect(card).to_contain_text("24 SKU")
        expect(card).to_contain_text("COO")
        expect(card).to_contain_text("Mạng lưới bán lẻ Việt Nam")
        expect(p.locator(".runStep")).to_have_count(0)
        card.get_by_role("button",name="Duyệt",exact=True).click()
        expect(card).to_contain_text("Mã giao dịch")
        expect(card.locator("code")).to_be_visible()
        expect(card.get_by_role("button")).to_have_count(0)
        self.assertEqual(calls,["POST","POST"])
        self.assertEqual(len(reads),2)
        self.assertEqual(reads[0],reads[1])

    def test_builder_chat_inventory_review(self):
        page = self.browser.new_page(viewport={"width":1536,"height":944})
        self.addCleanup(page.close)
        page.set_default_timeout(6000)
        page.goto(self.base+"/applications/")
        page.get_by_role("button",name="Build chat",exact=True).click()
        chat = page.locator(".assistantDock")
        chat.get_by_role("button",name="Review inventory risks").click()
        chat.locator(".ask input").press("Enter")
        card=chat.locator(".decisionCard")
        expect(card).to_contain_text("24 SKU")
        card.get_by_role("button",name="Reject").click()
        expect(card).to_contain_text("Rejected")
        expect(card.locator("code")).to_be_visible()
        expect(card.get_by_role("button")).to_have_count(0)
        page.set_viewport_size({"width": 390, "height": 844})
        expect(card.locator("code")).to_be_in_viewport(ratio=0.99)

    def test_chat_memory_and_fullscreen(self):
        p = self.browser.new_page(viewport={"width": 1500, "height": 940})
        self.addCleanup(p.close)
        p.set_default_timeout(8500)
        p.goto(self.base + "/applications/")
        button = lambda label: p.get_by_role("button", name=label, exact=True)
        p.locator(".canvasColumn .expandStudio").click()
        expect(p.locator(".canvasColumn .expandStudio")).to_have_attribute("aria-pressed", "true")
        p.locator(".canvasColumn .expandStudio").click()
        button("Build chat").click()
        expect(p.locator(".assistantDock .panelTitle button")).to_have_count(2)
        expect(p.locator(".edgeTab:visible")).to_have_count(0)
        field = p.locator(".assistantDock .ask input")
        field.fill("How are sales today?")
        field.press("Enter")
        expect(p.locator(".chatLog")).to_contain_text("How are sales today?")
        button("Close build chat").click()
        button("Build chat").click()
        expect(p.locator(".chatLog")).not_to_contain_text("How are sales today?")

        def enable():
            button("Conversation options").click()
            with p.expect_response("**/applications?memory=1") as r:
                p.get_by_role("menuitemradio", name="Long-term memory").click()
            self.assertTrue(r.value.ok)

        enable()
        p.locator(".assistantDock .promptBrand").click()
        p.locator(".assistantDock .composerMode").select_option("ask_oracle")
        field.fill("How is inventory?")
        with p.expect_response("**/applications?memory=1") as r:
            field.press("Enter")
        self.assertTrue(r.value.ok)
        button("Close build chat").click()
        button("Build chat").click()
        enable()
        expect(p.locator(".chatLog")).to_contain_text("How is inventory?")
        p.locator(".assistantDock .promptBrand").click()
        p.locator(".assistantDock .composerMode").select_option("ask_oracle")
        field.fill("What about now?")
        field.press("Enter")
        expect(p.locator(".chatExchange .chatBubble").last).to_contain_text("24")
        button("Conversation options").click()
        p.get_by_role("menuitem", name="Delete saved conversation").click()
        expect(p.locator(".chatExchange")).to_have_count(0)

    def test_prompt_tools_are_contextual(self):
        p = self.browser.new_page(viewport={"width":1440,"height":940})
        self.addCleanup(p.close)
        p.set_default_timeout(8500)
        p.goto(self.base + "/applications/")
        bar = p.locator(".canvas .ask")
        field = bar.locator("input")
        field.fill("   ")
        expect(bar.locator("button:visible")).to_have_count(2)
        expect(bar.locator(".actionPair")).to_have_count(0)
        bar.locator(".promptBrand").press("Enter")
        expect(bar.locator(".scope")).to_be_visible()
        p.keyboard.press("Escape")
        field.fill("Summarize")
        expect(bar.locator("button:visible")).to_have_count(4)
        bar.get_by_role("button", name="Attach file").click()
        panel = p.locator(".sourceDialog")
        panel.locator("input").set_input_files(
            {"name":"brief.txt","mimeType":"text/plain","buffer":b"retail sales"}
        )
        expect(field).to_have_value("Summarize")
        panel.get_by_role("button", name="Add to prompt").click()
        expect(field).to_have_value("Summarize retail sales")
        bar.get_by_role("button", name="OCI Speech").click()
        expect(panel).to_contain_text("No file was uploaded.")
        expect(panel.get_by_role("button", name="Transcribe", exact=True)).to_be_disabled()
        panel.get_by_role("button", name="Close").click()
        field.fill("")
        expect(bar.locator("button:visible")).to_have_count(2)
        requests = []
        def speech(route):
            key = route.request.url.split("speech=")[1]
            requests.append(key)
            responses = {"capabilities":{"enabled":True}, "start":{"ticket":"a"*32},
                         "a"*32:{"status":"completed","text":"inventory"}}
            route.fulfill(json=responses[key])
        p.route("**/applications?speech=*", speech)
        field.fill("Check")
        bar.get_by_role("button", name="OCI Speech").click()
        panel.locator("input").set_input_files(
            {"name":"note.mp4","mimeType":"video/mp4","buffer":b"1234ftypisom1234"}
        )
        expect(panel.get_by_role("button", name="Transcribe",exact=True)).to_be_enabled()
        self.assertEqual(requests, ["capabilities"])
        panel.get_by_role("button", name="Transcribe", exact=True).click()
        expect(panel.locator("textarea")).to_have_value("inventory")
        expect(field).to_have_value("Check")
        panel.get_by_role("button", name="Add to prompt").click()
        expect(field).to_have_value("Check inventory")
        self.assertEqual(requests, ["capabilities","start","a"*32])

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
