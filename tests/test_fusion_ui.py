"""End-to-end tests for the built App Router export with the mock Fusion adapter."""

import json
import os
import re
import threading
import unittest
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from server import create_server


class FusionUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = create_server(("127.0.0.1", 0), None)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/"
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

    def setUp(self):
        self.errors = []
        self.p = self.browser.new_page(
            viewport={"width": 1440, "height": 940}, reduced_motion="reduce"
        )
        self.p.set_default_timeout(6500)
        self.p.on("pageerror", lambda e: self.errors.append(str(e)))
        self.p.goto(self.url + "applications/")
        self.p.locator(".canvas .tile").first.wait_for()

    def tearDown(self):
        self.p.close()
        self.assertFalse(self.errors)

    def button(self, label):
        return self.p.get_by_role("button", name=label, exact=True).first

    def click(self, label):
        p = self.p
        if (
            label != "Application menu"
            and not p.get_by_role("button", name=label, exact=True).count()
            and p.locator(
                ".redFrame[data-immersive=true].miniRail:not(.openRail)"
            ).count()
            and p.locator(".redNav").is_hidden()
        ):
            if p.locator(".boardsWrap").count():
                p.locator(".appTitle .pop").click()
                p.get_by_role("menuitem", name="Global navigation", exact=True).click()
            else:
                p.locator(".edgeTab:visible").first.click()
        self.button(label).click()

    def app_command(self, name):
        self.click("Application menu")
        self.p.get_by_role("menuitem", name=name, exact=True).click()

    def test_publish_strip(self):
        p = self.p
        strip = p.locator(".publishStrip")
        for width in (1440, 390, 320):
            p.set_viewport_size({"width": width, "height": 790})
            expect(
                strip.get_by_role("button", name="Publish", exact=True)
            ).to_be_in_viewport()
            self.assertTrue(strip.evaluate("e => e.scrollWidth <= e.clientWidth + 1"))
        self.click("Collapse toolbar")
        expect(strip.get_by_role("button", name="Publish")).to_have_count(0)
        self.click("Expand toolbar")
        self.click("App menu")
        create = p.get_by_role("menuitem", name="New Template")
        create.click()
        choices = p.locator(".formatPicker")
        expect(choices.get_by_role("menuitem")).to_have_text(
            ["PowerPoint", "PDF", "Email", "Text"]
        )
        expect(choices).to_be_in_viewport(ratio=1)
        self.assertLess(choices.bounding_box()["y"], create.bounding_box()["y"])
        p.keyboard.press("Escape")
        expect(choices).to_have_count(0)
        expect(create).to_be_visible()
        p.keyboard.press("Escape")
        self.click("Preview")
        self.click("Publish")
        self.click("Confirm publish")
        expect(p.locator(".appTitle")).to_contain_text("Published v1")

    def test_scrollable_builder_and_runtime(self):
        p = self.p
        p.set_viewport_size({"width": 1366, "height": 720})
        p.locator(".viewSwitch button").last.click()
        viewport = p.locator(".tileViewport").first
        expect(viewport).to_be_visible()
        p.evaluate("document.fonts.ready")
        def move(target):
            return target.evaluate("""el => {
                const content = document.createElement('div')
                content.style.cssText = 'min-height:1500px; flex:none;'
                el.appendChild(content)
                el.scrollTop = 120
                return el.scrollTop
            }""")
        self.assertGreater(move(viewport), 0)
        self.click("Build chat")
        composer = p.locator(".assistantDock .ask")
        expect(composer).to_be_visible()
        y = composer.bounding_box()["y"]
        self.assertGreater(move(p.locator(".assistantDock .chatLog")), 0)
        self.assertAlmostEqual(composer.bounding_box()["y"], y, delta=1)
        self.click("Close build chat")
        self.click("Preview")
        ask = p.locator(".runtime .canvas [data-block=ask]")
        expect(ask).to_be_visible()
        y = ask.bounding_box()["y"]
        self.assertGreater(move(p.locator(".runtime .canvas")), 0)
        self.assertAlmostEqual(ask.bounding_box()["y"], y, delta=1)

    def test_publish_strip_stays_in_canvas(self):
        p = self.p
        strip = p.locator(".canvasFooter .publishStrip")

        def verify(*panels):
            expect(strip).to_be_in_viewport(ratio=1)
            box = strip.bounding_box()
            target = p.locator(".canvasColumn").bounding_box()
            self.assertAlmostEqual(
                box["x"] + box["width"] / 2,
                target["x"] + target["width"] / 2,
                delta=1,
            )
            self.assertLessEqual(box["width"], target["width"])
            self.assertTrue(strip.evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
            add = p.locator(".fixedCanvas > .dashed")
            if add.count():
                section = add.bounding_box()
                self.assertGreaterEqual(box["y"], section["y"] + section["height"])
                self.assertAlmostEqual(
                    box["x"] + box["width"] / 2,
                    section["x"] + section["width"] / 2,
                    delta=1,
                )
            for selector in panels:
                pane = p.locator(selector)
                expect(pane).to_be_visible()
                rect = pane.bounding_box()
                self.assertTrue(
                    rect["x"] + rect["width"] <= box["x"]
                    or rect["x"] >= box["x"] + box["width"]
                )
                self.assertAlmostEqual(rect["height"], target["height"], delta=1)
                self.assertAlmostEqual(rect["y"], target["y"], delta=1)

        verify(".middle", ".inspector")
        self.click("Build chat")
        verify(".assistantDock", ".middle", ".inspector")
        p.locator(".workerMatch").first.click()
        expect(p.locator(".inspector")).to_contain_text("Widget Settings")
        verify(".assistantDock", ".middle", ".inspector")
        p.locator(".split").first.press("ArrowRight")
        verify(".assistantDock", ".middle", ".inspector")
        self.click("Collapse communications")
        verify(".assistantDock", ".inspector")
        p.locator(".second .compressed").click()
        self.click("Review changes")
        expect(p.locator(".delivery .signoff")).to_be_visible()
        p.keyboard.press("Escape")
        self.click("Close build chat")
        for width, height in (
            (1182, 720),
            (950, 720),
            (390, 844),
            (320, 568),
            (844, 390),
        ):
            p.set_viewport_size({"width": width, "height": height})
            verify()
        p.locator(".mobileTabs button").nth(1).click()
        expect(strip).to_be_hidden()
        expect(p.locator(".middle")).to_be_visible()
        p.locator(".mobileTabs button").nth(2).click()
        expect(strip).to_be_hidden()
        expect(p.locator(".inspector")).to_be_visible()
        p.locator(".mobileTabs button").first.click()
        p.set_viewport_size({"width": 1440, "height": 900})
        self.click("Preview")
        expect(p.locator(".runtimeHeading")).to_be_visible()
        verify(".middle")

    def test_toolbar_fits_localized_mobile_canvas(self):
        p = self.p
        p.set_viewport_size({"width": 320, "height": 568})
        for locale in ("vi-VN", "ar-AE", "ja-JP", "en-US"):
            p.evaluate(
                "lang=>localStorage.setItem('fusion.studio.locale',lang)", locale
            )
            p.reload()
            expect(p.locator("html")).to_have_attribute("lang", locale)
            strip = p.locator(".publishStrip")
            expect(strip).to_be_in_viewport(ratio=1)
            p.evaluate("document.fonts.ready")
            self.assertTrue(
                strip.evaluate("""e => {
              const buttons = Array.from(e.querySelectorAll('button'))
              const first = buttons[0].getBoundingClientRect()
              return buttons.every(b=>Math.abs(b.getBoundingClientRect().y-first.y)<1)
            }"""),
                locale,
            )

    def test_reading_position_in_build_chat(self):
        p = self.p
        p.set_viewport_size({"width": 1440, "height": 620})
        self.click("Build chat")
        chat = p.locator(".chatLog")
        field = p.locator(".assistantDock .ask input")
        for _ in range(3):
            field.fill("How are sales?")
            field.press("Enter")
        chat.evaluate("e=>e.scrollTop=20")
        jump = self.button("Jump to latest reply")
        expect(jump).to_be_visible()
        field.fill("How is inventory?")
        field.press("Enter")
        expect(chat).to_contain_text("How is inventory?")
        self.assertAlmostEqual(chat.evaluate("e=>e.scrollTop"), 20, delta=1)
        jump.click()
        expect(jump).to_be_hidden()
        self.assertLessEqual(
            chat.evaluate("e=>e.scrollHeight-e.scrollTop-e.clientHeight"), 1
        )

    def test_guided_review_and_restore(self):
        p = self.p
        p.goto(self.url + "generate/")
        self.click("Exec Command Center")
        self.click("Generate application")
        p.locator(".chatLog").wait_for(timeout=16000)
        self.click("What workflows are experts in finance?")
        self.click("Ask")
        self.click("Clone Financial Planning")
        expect(p.locator(".tile")).to_have_count(3)
        self.click("Apply changes")
        expect(p.locator(".tile")).to_have_count(4)
        self.app_command("Review changes")
        expect(self.button("Publish v1")).to_be_disabled()
        p.set_viewport_size({"width": 390, "height": 844})
        tabs = p.locator(".delivery nav")
        expect(tabs.locator("button")).to_have_count(4)
        self.assertTrue(tabs.evaluate("e => e.scrollWidth <= e.clientWidth + 1"))
        p.set_viewport_size({"width": 1440, "height": 940})
        p.locator(".signoff input").check()
        self.click("Publish v1")
        expect(p.locator(".runtimeHeading")).to_be_visible()
        self.click("Edit")
        self.click("Close build chat")
        p.get_by_label("Application name").fill("Modified")
        self.app_command("Review changes")
        self.click("Version history")
        self.click("Restore draft")
        self.click("Confirm restore")
        expect(p.get_by_label("Application name")).to_have_value(
            "Executive Decision Support Workspace"
        )

    def test_persona_access_grants_are_independent(self):
        p = self.p
        p.goto(self.url + "policy/")
        decision = p.locator(".decision")
        expect(decision).to_contain_text("Allowed in plan")
        p.get_by_label("Test permission").select_option("Update")
        expect(decision).to_contain_text("Denied in plan")
        p.get_by_label("Business Object · Update").check()
        expect(decision).to_contain_text("Allowed in plan")
        self.click("Run access")
        p.get_by_label("Persona", exact=True).select_option("Administrator")
        expect(decision).to_contain_text("Denied in plan")
        self.click("Service account")
        p.get_by_role("switch", name="Service account", exact=True).click()
        p.get_by_label("Account ID").fill("svc-payables")
        self.click("Schedule")
        expect(decision).to_contain_text("Denied in plan")
        expect(self.button("Export JSON")).to_be_disabled()
        p.get_by_role("switch", name="Scheduling privilege").click()
        expect(decision).to_contain_text("Allowed in plan")
        self.click("Save draft")
        p.reload()
        self.click("Service account")
        expect(decision).to_contain_text("Allowed in plan")
        with p.expect_download() as item:
            self.click("Export JSON")
        policy = json.loads(Path(item.value.path()).read_text())
        self.assertFalse(policy["run"]["Administrator"])
        self.assertEqual(policy["service"]["triggers"], ["Schedule"])

    def store(self):
        return self.p.evaluate("JSON.parse(localStorage.getItem('fusion.builder.v2'))")

    def test_layout_and_versions(self):
        p = self.p
        self.click("Data")
        expect(p.locator(".chart svg")).to_have_count(4)
        self.assertAlmostEqual(
            p.locator(".second").bounding_box()["width"]
            / p.locator(".boards").bounding_box()["width"],
            0.22,
            places=2,
        )
        self.click("Collapse properties")
        expect(p.locator(".compressed")).to_be_visible()
        p.locator(".compressed").click()
        p.get_by_label("Application name").fill("Hanoi operations")
        self.click("Undo")
        expect(p.get_by_label("Application name")).to_have_value(
            "Retail Executive Workspace"
        )
        self.click("Redo")
        self.app_command("Save draft")
        self.app_command("Validate")
        expect(p.get_by_role("dialog")).to_contain_text("Schema valid")
        self.click("Close")
        self.click("Preview")
        expect(p.locator(".inspector")).to_have_count(0)
        p.locator(".task").first.click()
        self.click("Approve")
        expect(p.get_by_role("dialog")).to_contain_text("Approval recorded")
        self.click("Close")
        self.click("Publish")
        self.click("Confirm publish")
        expect(p.locator(".appTitle")).to_contain_text("Published v1")
        self.click("Edit")
        p.get_by_label("Application name").fill("New draft")
        p.reload()
        expect(p.get_by_label("Application name")).to_have_value("New draft")
        self.click("Workspace")
        expect(p.locator(".runtimeHeading")).to_contain_text("Hanoi operations")

    def test_generate_and_ask(self):
        p = self.p
        self.app_command("New application")
        p.get_by_label("Describe your application").fill(
            "Review workforce and payroll for CFO"
        )
        p.get_by_label("Business domain").select_option("HCM")
        p.get_by_label("Data source").select_option("Hà Nội")
        with p.expect_response("**/api/fusion/generate") as event:
            self.click("Generate application")
        self.assertIn("text/event-stream", event.value.headers["content-type"])
        expect(p.locator(".tile")).to_have_count(2)
        p.get_by_label("Ask AI").fill("Add inventory area chart")
        self.click("Ask")
        expect(p.locator(".tile")).to_have_count(3)
        self.assertEqual(self.store()["projects"][0]["draft"]["source"], "Hà Nội")
        self.app_command("New application")
        self.click("Start from scratch")
        expect(p.locator(".empty")).to_contain_text("Start with")
        self.assertTrue(self.button("Publish").is_disabled())
        self.click("Add widget")
        self.assertEqual(p.locator(".window .option").count(), 25)
        self.click("Heatmap")
        p.locator(".window .primary").click()
        self.click("Data")
        expect(p.locator(".chart svg")).to_have_count(1)

    def test_agents(self):
        p = self.p
        self.click("Agents")
        expect(p.locator(".list .record")).to_have_count(20)
        self.click("SCM")
        expect(p.locator(".list .record")).to_have_count(5)
        self.assertEqual(p.get_by_role("tab").count(), 10)
        p.get_by_role("tab", name="Models").click()
        p.get_by_label("Model", exact=True).select_option("Gemini")
        self.click("Open Playground")
        self.click("Run agent")
        expect(p.locator("pre")).to_contain_text("at-risk SKUs")
        p.get_by_role("tab", name="Security").click()
        self.click("COO")
        self.click("Open Playground")
        self.click("Run agent")
        expect(p.locator("pre")).to_contain_text("no access")

    def test_workflow(self):
        p = self.p
        self.click("Action Editor")
        expect(p.locator(".flowCard").first).to_be_visible()
        expect(p.locator(".react-flow__edge")).to_have_count(4)
        card = p.locator(".flowCard").first
        card.hover()
        box = card.bounding_box()
        p.mouse.move(box["x"] + 40, box["y"] + box["height"] / 2)
        p.mouse.down()
        p.mouse.move(box["x"] + 40, box["y"] + box["height"] / 2 + 80, steps=8)
        p.mouse.up()
        expect(card).to_be_visible()
        self.assertGreater(self.store()["projects"][0]["draft"]["nodes"][0]["y"], 180)
        self.click("Run test")
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Completed")
        self.click("Close")
        p.get_by_role("switch", name="Simulate API failure").click()
        self.click("Run test")
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Failed")
        expect(p.locator(".logs")).to_contain_text("rolled back")
        self.click("Close")
        self.click("Execution history")
        expect(p.locator(".event").first).to_contain_text("Failed")

    def test_exports(self):
        p = self.p
        for fmt in ["PDF", "PowerPoint"]:
            p.locator(".lineItem", has_text=fmt).first.click()
            self.click("Generate draft · simulated")
            with p.expect_download() as f:
                self.click("Export " + fmt)
            path = Path(f.value.path())
            if fmt == "PDF":
                self.assertTrue(path.read_bytes().startswith(b"%PDF"))
            else:
                with zipfile.ZipFile(path) as z:
                    self.assertIn("ppt/slides/slide1.xml", z.namelist())
        self.click("Application menu")
        with p.expect_download() as f:
            p.get_by_role("menuitem", name="Export JSON").click()
        obj = json.loads(Path(f.value.path()).read_text())
        self.assertEqual(obj["timezone"], "Asia/Ho_Chi_Minh")
        self.assertEqual(obj["authorization"], "deny-external")

    def test_mobile(self):
        p = self.p
        p.set_viewport_size({"width": 390, "height": 844})
        self.click("Properties")
        expect(p.get_by_label("Application name")).to_be_visible()
        self.click("Actions")
        expect(p.locator(".middle")).to_be_visible()
        self.click("Canvas")
        self.click("Preview")
        self.click("Priority Actions")
        expect(p.locator(".task").first).to_be_visible()
        self.assertLessEqual(p.evaluate("document.body.scrollWidth"), 390)

    def test_grid_and_schema(self):
        p = self.p
        self.click("Move Inventory Intelligence")
        h = self.button("Move Inventory Intelligence")
        h.focus()
        p.keyboard.press("Space")
        p.wait_for_timeout(200)
        p.keyboard.press("ArrowRight")
        p.wait_for_timeout(300)
        p.keyboard.press("Space")
        expect(p.locator(".tileHead h3").first).to_have_text("Sales Pipeline")
        self.button("Resize Sales Pipeline").press("ArrowRight")
        self.assertEqual(self.store()["projects"][0]["draft"]["widgets"][0]["span"], 7)
        p.get_by_role("tab", name="Application").click()
        p.get_by_label("Application code").fill("INVALID!")
        self.app_command("Validate")
        expect(p.get_by_role("dialog")).to_contain_text("code")

    def test_source_to_canvas(self):
        p = self.p
        self.click("Data sources")
        expect(p.get_by_role("dialog")).to_contain_text("PO-1001")
        with p.expect_response("**/api/fusion/source") as api:
            self.click("Reload snapshot")
        self.assertEqual(api.value.status, 200)
        self.click("Add to canvas")
        self.click("Data")
        expect(p.locator(".canvas .tile").first).to_contain_text("USD 12,500")
        p.get_by_label("Ask AI").fill("PO-1001")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("Oracle Supplier Demo")
        self.click("Data sources")
        p.get_by_role("tab", name="File").click()
        p.locator("input[type=file]").set_input_files(
            {
                "name": "sample.csv",
                "mimeType": "text/csv",
                "buffer": "location,units\nHà Nội,7\nHuế,3".encode(),
            }
        )
        p.get_by_label("Aggregation").select_option("Sum")
        self.click("Add to canvas")
        expect(p.locator(".canvas .tile").first).to_contain_text("Sum · units")
        expect(p.locator(".canvas .tile").first.locator("b")).to_have_text("10")
        self.click("Preview")
        expect(p.locator(".orderDetail")).to_contain_text("APPROVED")
        p.reload()
        expect(p.locator(".orderDetail")).to_contain_text("PO-1001")

    def test_chat_and_denied_connection(self):
        p = self.p
        self.click("Build chat")
        self.click("Add a budget bar chart")
        self.click("Ask")
        expect(p.locator(".chatLog")).to_contain_text("Added Budget")
        self.click("Close build chat")
        expect(p.locator(".tile")).to_have_count(6)
        self.click("Data sources")
        p.get_by_role("tab", name="ORDS").click()
        self.click("Load preview")
        expect(p.get_by_role("alert")).to_contain_text("requires IAM")
        self.click("Close")
        expect(p.locator(".tile")).to_have_count(6)

    def test_classic_import(self):
        p = self.p
        self.click("Studio menu")
        classic = {
            "name": "Prior project",
            "code": "PRIOR",
            "description": "A test import",
            "pages": [
                {
                    "columns": 2,
                    "summary": True,
                    "tiles": [
                        {
                            "kind": "finance",
                            "name": "Finance Planning",
                            "prompt": "Check plan",
                            "wide": True,
                        }
                    ],
                }
            ],
            "templates": [],
        }
        p.locator("input[type=file]").set_input_files(
            {
                "name": "app.json",
                "mimeType": "application/json",
                "buffer": json.dumps({"application": classic}).encode(),
            }
        )
        expect(p.locator(".appTitle")).to_contain_text("Prior project")
        expect(p.locator(".agentTag")).to_contain_text("Financial Agent")
        self.assertEqual(len(self.store()["projects"]), 2)

    def test_github_template_to_agent_to_workflow(self):
        p = self.p
        self.app_command("New application")
        self.click("Review PO-1001 from GitHub")
        self.click("Generate application")
        expect(p.locator(".appTitle")).to_contain_text("Purchase Order Review")
        self.click("Data")
        expect(p.locator(".orderDetail")).to_contain_text("USD 12,500")
        self.click("Agents")
        self.click("Open Playground")
        self.click("Run agent")
        expect(p.locator("pre")).to_contain_text('"value": 12500')
        expect(p.locator("pre")).to_contain_text('"unit": "USD"')
        self.click("Applications")
        p.locator(".myApps button[title=Edit]").first.click()
        self.app_command("Test")
        expect(p.locator(".logs")).to_contain_text("12500 ≥ 10000")
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Completed")
        expect(p.locator(".logs")).to_contain_text("Prepare brief")

    def test_learning_copy_validate_and_release(self):
        p = self.p
        self.click("Tools")
        p.get_by_role("menuitem", name="AI Agent Studio", exact=True).click()
        p.get_by_label("Search templates").fill("learning")
        expect(p.locator(".templateTile")).to_have_count(1)
        self.click("Copy template · Learning Creation Assistant")
        self.click("Copy variable")
        self.click("Add REST trigger")
        expect(p.get_by_label("REST input name")).to_have_value("learningCreationInput")
        p.get_by_label("Node expression").fill(
            "{{$context.$triggers.REST.$unput..learningCreationInput}}"
        )
        self.click("Run and Validate")
        expect(p.locator(".testing [role=alert]")).to_contain_text(
            "Set Input from message"
        )
        self.click("Use REST mapping")
        p.get_by_label("Input type").select_option("number")
        self.click("Run and Validate")
        expect(p.locator(".testing [role=alert]")).to_contain_text("type string")
        p.get_by_label("Input type").select_option("string")
        p.get_by_label("REST payload").fill('{"learningCreationInput":42}')
        self.click("Run and Validate")
        expect(p.locator(".testing [role=alert]")).to_contain_text("non-empty string")
        self.click("Restore sample input")
        self.click("Run and Validate")
        expect(p.locator(".testResult")).to_contain_text("Validation passed")
        expect(self.button("Publish team")).to_be_disabled()
        self.click("Approve")
        self.click("Publish team")
        expect(p.locator(".teamHead")).to_contain_text("Published v1")
        p.get_by_label("Worker instructions").fill("Revised instructions")
        expect(self.button("Publish team")).to_be_disabled()
        team = self.store()["projects"][0]["draft"]["teams"][0]
        self.assertNotEqual(team["draft"]["prompt"], team["release"]["prompt"])
        self.click("Open in Builder")
        p.reload()
        p.locator(".canvas .ask .promptBrand").first.click()
        p.get_by_label("Ask Oracle scope").select_option(team["id"])
        p.get_by_label("Ask AI").fill("Orientation in Da Nang")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("Orientation in Da Nang")
        self.click("Reject")
        expect(p.locator(".response")).to_contain_text("Recorded locally")
        expect(p.locator(".response")).not_to_contain_text("Draft communication")

    def test_benefits_team_worker_and_communication(self):
        p = self.p
        self.click("Agent Teams")
        self.click("Copy template · Benefit Policy Advisor")
        p.get_by_role("switch", name="Retrieve", exact=True).click()
        self.click("Run and Validate")
        expect(p.locator(".testing [role=alert]")).to_contain_text("Retrieve")
        p.get_by_role("switch", name="Retrieve", exact=True).click()
        p.locator(".pathSteps button").nth(4).click()
        self.button("Inventory Agent").drag_to(p.locator(".dropTeam"))
        expect(p.locator(".dropTeam")).to_contain_text("Inventory Agent")
        p.get_by_label("Question").fill("Tôi được nghỉ phép bao nhiêu ngày?")
        self.click("Run and Validate")
        expect(p.locator(".testResult")).to_contain_text("BEN-205")
        self.click("Publish team")
        self.click("Open in Builder")
        self.click("Preview")
        p.locator(".canvas .ask .promptBrand").first.click()
        p.get_by_label("Ask Oracle scope").select_option(index=1)
        p.get_by_label("Ask AI").fill("What is the policy for health insurance?")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("BEN-101")
        self.click("Draft communication")
        expect(p.get_by_label("Review content")).to_have_value(re.compile("BEN-101"))
        self.click("Close")
        p.locator(".canvas .ask .promptBrand").first.click()
        p.get_by_label("Ask Oracle scope").select_option(index=2)
        p.get_by_label("Ask AI").fill("Stock risk")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("24")
        self.click("Open display")
        expect(p.get_by_role("dialog")).to_contain_text("Inventory")

    def test_reusable_action_display_and_binding(self):
        p = self.p
        self.click("Action Editor")
        self.click("Saved actions")
        p.get_by_label("Action name").fill("Stock review")
        self.click("Save as action")
        self.click("Applications")
        p.locator(".myApps button[title=Edit]").first.click()
        p.locator(".tile h3").first.click()
        p.get_by_label("Action workflow").select_option(label="Stock review")
        self.click("Data")
        for kind in (
            "Message List",
            "Change List",
            "Record",
            "Multi Record",
            "Sankey",
            "Artifacts Review",
            "Multicard",
            "Card",
            "Chart",
        ):
            p.get_by_label("Display type").select_option(kind)
            expect(p.get_by_label("Display type")).to_have_value(kind)
        manifest = self.store()["projects"][0]["draft"]
        self.assertEqual(
            manifest["widgets"][0]["actionId"], manifest["actions"][0]["id"]
        )
        self.app_command("Validate")
        expect(p.get_by_role("dialog")).to_contain_text("Schema valid")

    def test_drag_agent_to_slot(self):
        p = self.p
        p.locator(".slotPicker summary").click()
        first = p.locator(".tile").first
        self.button("Add slot · Customer Service Agent").drag_to(first)
        expect(first.locator(".agentTag")).to_contain_text("Customer Service Agent")
        expect(p.get_by_label("Agent selection")).to_have_value("Customer Service")
        self.click("Undo")
        expect(first.locator(".agentTag")).to_contain_text("Inventory Agent")
