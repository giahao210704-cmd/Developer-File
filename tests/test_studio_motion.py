"""Browser contracts for the generator, including dynamic motion preferences."""

import os
import threading
import unittest

from playwright.sync_api import expect, sync_playwright

from server import create_server


class StudioMotion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = create_server(("127.0.0.1", 0), None)
        cls.addClassCleanup(server.runs.db.close)
        cls.addClassCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.shutdown)
        cls.url = f"http://127.0.0.1:{server.server_port}/generate/"
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(
            executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium")
        )
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page(reduced_motion="no-preference")
        self.addCleanup(self.page.close)
        self.page.set_default_timeout(10000)
        self.page.goto(self.url)
        expect(self.page.locator(".newIntro")).to_be_visible()

    def test_type_focus_and_live_motion_preference(self):
        p = self.page
        title = p.locator(".newIntro h1")
        self.assertIn(
            "Source Serif 4 Variable",
            title.evaluate("el=>getComputedStyle(el).fontFamily"),
        )
        self.assertTrue(
            p.evaluate("""async () => {
          const faces = await document.fonts.load('440 50px "Source Serif 4 Variable"', 'Phần mềm')
          return faces.length >= 2 && faces.every(face=>face.status === 'loaded')
        }""")
        )
        petal = p.locator(".bloom [data-petal]").first
        p.wait_for_function(
            "document.querySelector('.bloom [data-petal]').hasAttribute('transform')"
        )
        p.locator(".naturalPrompt textarea").focus()
        expect(p.locator(".newWorkspace[data-still]")).to_have_count(1)
        at_focus = petal.get_attribute("transform")
        p.wait_for_timeout(180)
        self.assertEqual(petal.get_attribute("transform"), at_focus)
        p.keyboard.press("Tab")
        expect(p.locator(".newWorkspace[data-still]")).to_have_count(0)
        p.wait_for_function(
            "old=>document.querySelector('.bloom [data-petal]').getAttribute('transform') !== old",
            arg=at_focus,
        )
        p.emulate_media(reduced_motion="reduce")
        p.wait_for_function(
            """() => {
              const el = document.querySelector('.bloom [data-petal]')
              return !el.hasAttribute('transform') || new DOMMatrix(getComputedStyle(el).transform).isIdentity
            }"""
        )
        self.assertEqual(
            p.locator(".bloom").evaluate("e=>getComputedStyle(e).animationName"), "none"
        )

    def test_stream_reveals_ordered_stages_and_cancel_does_not_open_draft(self):
        p = self.page
        p.locator(".naturalPrompt textarea").fill("Inventory balance analyst")
        submit = p.locator(".briefActions button").last
        submit.click()
        expect(p.get_by_role("progressbar")).to_be_visible()
        p.locator(".generating button.btn").click()
        expect(p.locator(".newIntro")).to_be_visible()
        p.evaluate("""() => {
          window.steps = []
          new MutationObserver(()=>{
            const progress = document.querySelector('.generateMeter [role=progressbar]')
            if (progress && window.steps.at(-1) !== progress.ariaValueNow)
              window.steps.push(progress.ariaValueNow)
          }).observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['aria-valuenow']})
        }""")
        with p.expect_response("**/api/fusion/generate") as stream:
            submit.click()
        self.assertIn("text/event-stream", stream.value.headers["content-type"])
        expect(p.locator(".fixedCanvas")).to_be_visible()
        self.assertEqual(p.evaluate("window.steps"), list("12345678"))
