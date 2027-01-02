"""Exercises the static Next export and the real Python DEV endpoints together."""

import json
import os
import re
import threading
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from server import create_server


class RedwoodUI(unittest.TestCase):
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
        cls.server.runs.db.close()

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={"width": 1440, "height": 920}, reduced_motion="reduce"
        )
        self.p = self.context.new_page()
        self.p.set_default_timeout(5500)
        self.errors = []
        self.p.on("pageerror", lambda error: self.errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertFalse(self.errors)

    def click(self, text):
        p = self.p
        if (
            text != "Application menu"
            and not p.get_by_role("button", name=text, exact=True).count()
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
        self.p.get_by_role("button", name=text, exact=True).first.click()

    def test_install_icons_and_business_systems(self):
        p = self.p
        manifest = p.request.get(self.url + "fusion.webmanifest").json()
        self.assertEqual(manifest["start_url"], "/systems/")
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["name"], "Oracle Fusion Agentic Application")
        p.goto(self.url + "systems/")
        expect(p.locator("link[rel=manifest]")).to_have_attribute("href", "/fusion.webmanifest")
        expect(p.locator("link[rel=apple-touch-icon]")).to_have_attribute("href", "/fusion-180.png")
        for icon in manifest["icons"]:
            raw = p.request.get(self.url.rstrip("/") + icon["src"]).body()
            self.assertEqual(raw[:4], b"\x89PNG")
            self.assertEqual(int.from_bytes(raw[16:20], "big"), int(icon["sizes"].split("x")[0]))
        expect(p.locator(".workspaceShelf img")).to_have_count(4)
        self.assertTrue(p.locator(".workspaceShelf img").evaluate_all(
            "images => Promise.all(images.map(i => i.decode())).then(() => images.every(i => i.naturalWidth > 320))"
        ))
        for i, domain in enumerate(["erp", "scm", "talent", "cx"]):
            p.locator(".workspaceShelf button").nth(i).click()
            expect(p.locator(".biz." + domain)).to_be_visible()
            expect(p.locator(".edgeTab,.opsLaunch")).to_have_count(0)
            if domain == "talent":
                expect(p.locator(".nineBox article")).to_have_count(10)
                expect(p.locator(".nineBox")).to_be_in_viewport()
                p.locator(".talentSearch input").fill("Lisa")
                expect(p.locator(".nineBox button")).to_have_count(1)
            if domain == "cx":
                expect(p.locator(".pipelineChart svg")).to_have_count(3)
                p.locator(".dealFilters select").first.select_option("Peter Branch")
                expect(p.locator(".riskTable button")).to_have_count(3)
            p.locator(".biz button[aria-label='Oracle Fusion Business Systems']").click()

    def test_builder_generates_a_reviewable_workflow_from_the_linked_snapshot(self):
        p = self.p
        p.goto(self.url + "scm/")
        p.locator(".biz .systemMenu").click()
        p.locator(".layerLinks").get_by_role("button", name="Edit in Builder").click()
        p.locator(".canvasColumn>.panelTitle .icon").first.click()
        field = p.locator('.assistantDock .ask input[aria-label="Ask AI"]')
        field.fill("Create a parallel inventory workflow with bar chart")
        field.press("Enter")
        card = p.locator(".assistantDock .areaReply")
        expect(card).to_contain_text("65 units")
        card.locator("summary").click()
        card.get_by_role("button", name="Test", exact=True).click()
        card.get_by_role("button", name="Save workflow").click()
        expect(card.get_by_role("button", name="Action Editor")).to_be_visible()
        p.locator(".canvasFooter").get_by_role("button", name="Preview", exact=True).first.click()
        section = p.locator(".linkedSection")
        expect(section).to_contain_text("65 units")
        section.get_by_role("button", name="Review replenishment needs").click()
        expect(p.locator(".window .badge")).to_have_text("Approval")
        expect(p.locator(".window .logs")).to_contain_text("Parallel paths")
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Completed")
        self.assertEqual(p.request.post(self.url+"api/fusion/applications?business=scm",
                         data={"command":"history"}).json()["runs"], [])

    def test_builder_edits_with_handoff_and_rejection(self):
        p=self.p
        p.goto(self.url+"cx/")
        p.locator(".biz .systemMenu").click()
        p.locator(".layerLinks").get_by_role("button", name="Edit in Builder").click()
        p.locator(".canvasColumn>.panelTitle .icon").first.click()
        field = p.locator('.assistantDock .ask input[aria-label="Ask AI"]')
        field.fill("Đổi thời hạn hợp đồng thành 24 tháng")
        field.press("Enter")
        card = p.locator(".assistantDock .editCard")
        expect(card).to_contain_text("24 months")
        card.locator("button").click()
        review=p.locator(".businessRun")
        expect(review).to_contain_text("Await approval",timeout=10000)
        expect(review).to_contain_text("24 months")
        review.get_by_role("button",name="Reject",exact=True).click()
        expect(review.locator(".reviewChoices")).to_have_count(0)
        data=p.request.post(self.url+"api/fusion/applications?business=cx",data={"command":"load"}).json()
        self.assertEqual(data["records"][0]["contractMonths"],12)
        self.assertEqual(data["stateRevision"],0)

    def test_people_shifts_and_commercial_approvals(self):
        p=self.p
        other=self.context.new_page()
        for d,tab,expected,new_value in [("talent","People & shifts","Morning","Afternoon"),
                                         ("cx","Opportunities","0%","7%")]:
            p.goto(self.url+d+"/")
            p.locator(".expertToggle").first.click()
            desk=p.locator(".expertDesk")
            expect(desk.locator("select option")).to_have_count(10)
            desk.locator("nav").get_by_text(tab,exact=True).click()
            detail=desk.locator(".liveDetail")
            expect(detail.locator("dl")).to_contain_text(expected)
            other.goto(self.url+d+"/")
            other.locator(".expertToggle").first.click()
            other.locator(".expertDesk nav").get_by_text(tab,exact=True).click()
            mirror=other.locator(".liveDetail dl")
            expect(mirror).to_contain_text(expected)
            if d=="talent":
                detail.locator("form select").last.select_option("Afternoon")
            else:
                detail.locator("form input").fill("7")
            detail.locator("button").click()
            card=p.locator(".editCard")
            expect(card).to_contain_text(new_value)
            self.assertEqual(p.locator(".businessRun").count(),0)
            card.locator("button").click()
            panel=p.locator(".businessRun")
            expect(panel).to_contain_text("Await approval")
            expect(panel.locator(".recordChange")).to_contain_text(new_value)
            expect(mirror).to_contain_text(expected)
            panel.get_by_role("button",name="Approve",exact=True).click()
            expect(panel.locator(".receipt code")).to_have_text(re.compile("^DEV-"))
            other.bring_to_front()
            expect(mirror).to_contain_text(new_value,timeout=8500)
            p.bring_to_front()
            p.reload()
            p.locator(".expertToggle").first.click()
            desk.locator("nav").get_by_text(tab,exact=True).click()
            expect(detail.locator("dl")).to_contain_text(new_value)
            desk.locator("nav").get_by_text("Analysis",exact=True).click()
            expect(desk.locator(".liveList button")).to_have_count(12 if d=="talent" else 15)
            if d=="cx":
                desk.get_by_text("RFM Analysis",exact=False).first.click()
            detail.locator("button").click()
            expect(p.locator(".modelResult")).to_contain_text("166.5" if d=="talent" else "740")
        other.close()

    def test_topics_tower_and_square_stop(self):
        p = self.p
        p.goto(self.url + "scm/")
        launch = p.locator(".expertToggle").first
        launch.click()
        desk = p.locator(".expertDesk")
        expect(desk.locator("select option")).to_have_count(10)
        desk.get_by_role("searchbox").fill("kiem ke dinh ky")
        expect(desk.locator(".expertDetail")).to_contain_text("Cycle Counting")
        desk.get_by_role("button", name="Ask Oracle").click()
        stop = p.locator(".bizChat").get_by_role("button", name="Stop response")
        expect(stop).to_be_visible()
        expect(stop).to_have_text("")
        expect(stop.locator("svg")).to_have_count(1)
        stop.click()
        expect(stop).to_have_count(0)
        expect(p.locator(".bizChat .sent").last).to_contain_text("Cycle Counting")
        launch.click()
        desk.get_by_text("Control Tower", exact=True).click()
        expect(desk.locator(".towerList button")).to_have_count(3)
        for i, value in enumerate(["1200", "50", "3"]):
            desk.locator(".eoq input").nth(i).fill(value)
        desk.locator(".eoq button").click()
        expect(p.locator(".bizChat .areaReply")).to_contain_text("Inventory Optimization Agent")
        expect(p.locator(".bizChat .received").last).to_contain_text("200 units per order")
        expect(p.locator(".bizChat .areaMetric")).to_contain_text("65 units")
        expect(p.locator(".businessRun")).to_have_count(0)

    def test_specialist_in_builder_and_workspace(self):
        p = self.p
        p.goto(self.url + "erp/")
        p.locator(".biz .systemMenu").click()
        p.locator(".systemPicker .addLayer").click()
        p.locator(".areaHead button").click()
        desk = p.locator(".expertDesk")
        expect(desk.locator("select option")).to_have_count(6)
        desk.locator("select").select_option("projects")
        desk.locator("[data-topic='erp.project-costing']").click()
        desk.locator(".expertDetail").get_by_role("button",name="Add section",exact=True).click()
        expect(p.get_by_label("Widget name", exact=True)).to_have_value("Project Costing")
        self.click("Preview")
        expect(p.locator(".linkedSection [data-layer=projects]")).to_have_count(1)
        p.locator(".expertToggle").first.click()
        desk.get_by_role("searchbox").fill("Project Costing")
        detail=desk.locator(".expertDetail")
        detail.get_by_role("button",name="Open workflow",exact=True).click()
        expect(p.locator(".dcTopic")).to_have_value("erp.project-costing")
        p.locator(".window").filter(has=p.locator(".dc")).get_by_role("button",name="Close",exact=True).first.click()
        detail.get_by_role("button",name="Ask Oracle",exact=True).click()
        expect(p.locator(".bizChat .areaReply")).to_contain_text("Project Cost Agent")
        expect(p.locator(".bizChat .areaMetric strong")).to_have_text(
            p.locator(".linkedSection .areaMetric strong").inner_text())

    def test_area_advisor_workflow_with_human_review(self):
        p = self.p
        p.goto(self.url + "scm/")
        prompt = p.locator(".mainQuestion input").first
        prompt.fill("Create a parallel inventory workflow with bar chart")
        prompt.press("Enter")
        reply = p.locator(".bizChat .areaReply")
        expect(reply.locator(".areaMetric")).to_contain_text("65 units")
        expect(reply.locator(".areaBars")).to_have_count(3)
        reply.locator("summary").click()
        expect(reply.locator("select")).to_have_value("parallel")
        save = reply.get_by_role("button", name="Save workflow")
        expect(save).to_be_disabled()
        reply.get_by_role("button", name="Test", exact=True).click()
        expect(reply.locator(".areaTest")).to_have_count(4)
        expect(reply).to_contain_text("Retry, then refer")
        expect(save).to_be_enabled()
        for width in [390, 1440]:
            p.set_viewport_size({"width":width,"height":844})
            self.assertTrue(reply.locator("button, input, select, summary").evaluate_all(
                "items => items.every(e => e.scrollWidth <= e.clientWidth+1 && e.scrollHeight <= e.clientHeight+1)"))
        save.click()
        card = p.locator(".linkedSection")
        expect(card.locator(".areaMetric")).to_contain_text("65 units")
        expect(p.locator(".businessRun")).to_have_count(0)
        p.locator(".bizChat").get_by_role("button", name=re.compile("^Review")).click()
        run = p.locator(".businessRun")
        expect(run.locator(".runOrigin")).to_contain_text("Parallel paths")
        expect(run).to_contain_text("Await approval")
        choices = run.locator(".reviewChoices button")
        expect(choices).to_have_count(2)
        self.assertTrue(choices.evaluate_all("items => items.every(e => e.clientWidth>=100 && e.scrollWidth<=e.clientWidth+1)"))
        expect(run.locator(".receipt")).to_have_count(0)
        run.get_by_role("button", name="Approve", exact=True).click()
        expect(run.locator(".receipt code")).to_have_text(re.compile("^DEV-PR-"))
        expect(card.locator(".areaMetric")).to_contain_text("41 units")

    def test_business_sections_in_all_four_builders(self):
        p = self.p
        for domain, area, count in [
            ("erp", "Financial Management", 12), ("scm", "Inventory Management", 12),
            ("talent", "Recruiting", 12), ("cx", "Sales Automation", 12),
        ]:
            with self.subTest(domain=domain):
                p.goto(self.url + domain + "/")
                p.locator(".biz .systemMenu").click()
                p.locator(".systemPicker .addLayer").click()
                options = p.locator(".areaLibrary button.option")
                expect(options).to_have_count(count + 1)
                expect(options.first).to_contain_text(area)
                options.first.click()
                title = p.get_by_label("Widget name", exact=True)
                expect(title).to_have_value(area)
                name = area + " 2026"
                title.fill(name)
                slot = p.locator(".unit:has(.selected)").get_attribute("data-slot")
                self.click("Preview")
                card = p.locator(".linkedSection")
                expect(card).to_have_count(1)
                expect(card).to_have_attribute("data-slot", slot)
                expect(card.locator("h3")).to_have_text(name)
                if domain in ("erp", "cx"):
                    expect(card.locator(".chart svg").first).to_be_visible()
                    self.assertEqual(card.locator(".chart svg").count(), card.locator(".areaRow").count())
                else:
                    expect(card.get_by_role("listitem").first).to_be_visible()
                card.locator("header button").click()
                expect(title).to_have_value(name)
                title.fill(name + " v2")
                self.click("Preview")
                # Wait for the authorized preview. The global navigation pull tab
                # is intentionally absent while loading a business workspace.
                expect(card.locator("h3")).to_have_text(name + " v2")
                p.locator(".workspaceMast").get_by_role("button", name="Publish", exact=True).click()
                self.click("Confirm publish")
                expect(p.locator(".bizVersion")).to_have_text("v1")
                p.reload()
                expect(card.locator("h3")).to_have_text(name + " v2")
                expect(card).to_have_attribute("data-slot", slot)
                p.locator(".sectionToggle").click()
                expect(card).to_have_count(5 if domain in ("erp", "scm") else 3)
                size = p.viewport_size
                try:
                    p.set_viewport_size({"width": 390, "height": 844})
                    self.assertTrue(p.locator(".bizTop, .sectionGrid, .linkedSection footer button").evaluate_all(
                        "items => items.every(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)"
                    ))
                finally:
                    p.set_viewport_size(size)

    def test_same_agent_sections_keep_warehouse_identity(self):
        p = self.p
        p.goto(self.url + "scm/")
        p.get_by_label("Warehouse", exact=True).select_option("1")
        p.locator(".sectionToggle").click()
        p.locator(".addLinkedSection").click()
        p.locator(".areaLibrary button.option").first.click()
        p.get_by_label("Widget name", exact=True).fill("Order quantities")
        self.click("Preview")
        card = p.locator(".linkedSection")
        item = card.get_by_role("button", name=re.compile("CM65061"))
        expect(item).to_contain_text("22 units")
        item.click()
        expect(p.locator(".bizRecord").filter(has_text="CM65061").first).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".bizGrid h3").first).to_have_text("Stock Anomalies")
        card.get_by_role("button", name="Review draft").click()
        expect(p.get_by_role("dialog")).to_contain_text("CM65061")
        p.get_by_role("dialog").get_by_role("button", name="Close", exact=True).first.click()
        card.locator("header button").click()
        expect(p.get_by_label("Widget name", exact=True)).to_have_value("Order quantities")
        p.locator(".unit:has(.selected) .tileHead .pop").click()
        p.get_by_role("menuitem", name="Duplicate", exact=True).click()
        self.click("Preview")
        expect(card).to_have_count(2)
        ids = card.evaluate_all("items => items.map(i => i.dataset.slot)")
        self.assertNotEqual(ids[0], ids[1])
        card.first.locator("header button").click()
        p.locator(".unit:has(.selected) .tileHead .pop").click()
        p.get_by_role("menuitem", name="Remove", exact=True).click()
        self.click("Preview")
        expect(card).to_have_count(1)
        expect(card).to_have_attribute("data-slot", ids[1])
        expect(p.locator(".bizGrid h3").first).to_have_text("Stock Anomalies")

    def test_section_run_stays_bound_to_warehouse(self):
        p = self.p
        p.goto(self.url + "scm/")
        p.get_by_label("Warehouse", exact=True).select_option("1")
        p.locator(".sectionToggle").click()
        card = p.locator(".linkedSection").nth(1)
        card.get_by_role("button", name="Run workflow", exact=True).click()
        expect(p.locator(".window .badge")).to_have_text("Approval")
        expect(p.locator(".window .logs")).to_contain_text("Hà Nội")
        expect(p.locator(".window .stageList")).to_contain_text("Logistics Agent")
        expect(p.locator(".window .decisionCard")).to_contain_text("Hà Nội · CM53068")
        # Mimic a warehouse switch between the read step and workflow resume.
        p.evaluate("sessionStorage.setItem('scm.warehouse', '0')")
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Failed")
        expect(p.locator(".window .logs")).to_contain_text("Business record changed")
        expect(p.locator(".window .logs")).not_to_contain_text("simulated locally")

    def test_published_workspace_and_draft_are_separate(self):
        p = self.p
        p.goto(self.url + "scm/")
        p.locator(".bizQuick").get_by_role("button", name="Edit in Builder").click()
        p.get_by_label("Application name", exact=True).fill("Hanoi replenishment")
        p.get_by_label("Ask Oracle prompt", exact=True).fill("Ask about this SKU")
        self.click("Preview")
        expect(p.locator(".biz.scm h1")).to_have_text("Hanoi replenishment")
        expect(p.locator(".mainQuestion input").first).to_have_attribute("placeholder", "Ask about this SKU")
        self.click("Publish")
        self.click("Confirm publish")
        expect(p.locator(".bizVersion")).to_have_text("v1")
        p.locator(".bizQuick").get_by_role("button", name="Edit in Builder").click()
        p.get_by_label("Application name", exact=True).fill("Draft update")
        p.goto(self.url + "scm/")
        expect(p.locator(".biz.scm h1")).to_have_text("Hanoi replenishment")
        p.locator(".bizQuick .systemMenu").click()
        p.locator(".linkChoices button").first.click()
        p.locator(".layerLinks").get_by_role("button", name="Edit in Builder").click()
        expect(p.locator(".appTitle")).to_contain_text("Cost Accounting")
        p.locator(".bar .systemMenu").click()
        p.locator(".linkChoices button").nth(1).click()
        p.locator(".layerLinks").get_by_role("button", name="Edit in Builder").click()
        expect(p.get_by_label("Application name", exact=True)).to_have_value("Draft update")

    def test_linked_workspace_roundtrip(self):
        p = self.p
        p.goto(self.url + "scm/")
        warehouse = p.get_by_label("Warehouse", exact=True)
        warehouse.select_option("1")
        p.locator(".bizFilter").fill("65061")
        p.locator(".bizRecord").first.click()
        expect(p.locator(".bizRecord").first).to_contain_text("Order 22")
        p.locator(".bizComms button").click()
        expect(p.locator(".bizFields textarea")).to_have_value(re.compile("Replenish 22"))
        p.locator(".bizQuick .systemMenu").click()
        expect(p.locator(".selectionInfo")).to_contain_text("CM65061")
        p.locator(".layerLinks").get_by_role("button", name="Edit in Builder").click()
        expect(p.locator(".appTitle")).to_contain_text("Kanban Administration")
        p.locator(".bar .systemMenu").click()
        p.locator(".layerLinks").get_by_role("button", name="Resources").click()
        expect(p.locator(".resourceRow .resourceGlyph.SCM").first).to_be_visible()
        expect(p.locator(".resourceRow .resourceGlyph:not(.SCM)")).to_have_count(0)
        p.locator(".catalogTitle .systemMenu").click()
        p.locator(".selectionInfo button").click()
        expect(warehouse).to_have_value("1")
        p.get_by_role("button", name=re.compile("Review requisition.*65061")).click()
        panel = p.locator(".businessRun")
        expect(panel).to_contain_text("Await approval")
        p.goto(self.url + "approvals/")
        row = p.locator(".systemRuns button").filter(has_text="CM65061").first
        expect(row).to_contain_text("Quantity 22")
        p.evaluate("sessionStorage.clear()")
        row.click()
        expect(warehouse).to_have_value("1")
        expect(panel).to_contain_text("Quantity 22")
        panel.get_by_role("button", name="Approve", exact=True).click()
        receipt = panel.locator(".receipt code")
        expect(receipt).to_have_text(re.compile("^DEV-PR-"))
        code = receipt.text_content()
        p.goto(self.url + "monitor/")
        expect(p.locator(".systemRuns")).to_contain_text(code)
        p.locator(".systemRuns button").filter(has_text=code).click()
        expect(receipt).to_have_text(code)
        p.goto(self.url + "erp/")
        expect(p.locator(".biz.erp h1")).to_contain_text("Cost Accounting")
        p.goto(self.url + "scm/")
        expect(p.locator(".biz.scm h1")).to_contain_text("Kanban")
        domains = p.evaluate("""JSON.parse(localStorage.getItem('fusion.builder.v2'))
                                .projects.map(p=>p.draft.business).filter(Boolean)""")
        self.assertCountEqual(domains, ["erp", "scm"])

    def test_independent_scroll_regions(self):
        p = self.p
        p.set_viewport_size({"width": 1280, "height": 720})

        def scroll(selector):
            # Force long content even when this fixture has too few records.
            result = p.locator(selector).first.evaluate("""element => {
                const filler = document.createElement('div')
                filler.style.cssText = 'min-height:1500px; flex:none; grid-column:1/-1'
                element.appendChild(filler)
                element.scrollTop = 85
                const result = [getComputedStyle(element).overflowY, element.scrollTop]
                if (element.classList.contains('workspaceBody')) {
                  element.scrollTop = 0
                }
                filler.remove()
                return result
            }""")
            self.assertIn(result[0], ("auto", "scroll"), selector)
            self.assertGreater(result[1], 0, selector)

        for domain, widget in (("scm", ".bizGrid article"), ("erp", ".bizGrid article"),
                               ("talent", ".nineBox article > div"), ("cx", ".dealGraphs > section")):
            with self.subTest(domain=domain):
                p.goto(self.url + domain + "/")
                p.locator(".mainQuestion button").first.click()
                p.locator(".bizChat .bizInput").wait_for()
                p.evaluate("document.fonts.ready")
                fixed = [".mainQuestion", ".bizSide", ".bizChat .bizInput"]
                top = [p.locator(k).bounding_box()["y"] for k in fixed]
                scroll(widget)
                scroll(".workspaceBody")
                scroll(".chatScroll")
                p.locator(".workspaceBody").evaluate("e => e.scrollTop = e.scrollHeight")
                for k, y in zip(fixed, top):
                    self.assertAlmostEqual(p.locator(k).bounding_box()["y"], y, delta=1, msg=k)
                self.assertEqual(p.evaluate("window.scrollY"), 0)
                p.locator(".sectionToggle").click()
                scroll(".sectionValue")
                for layer in ("summary", "sections", "widgets", "draft", "tasks"):
                    p.locator(f".bizSide [data-block={layer}]").click()
                    scroll(".workspaceLayer")
                    self.assertAlmostEqual(p.locator(".mainQuestion").bounding_box()["y"], top[0], delta=1)

    def test_business_sidebar_and_server_versions(self):
        p = self.p
        for domain, count in [("erp", 4), ("scm", 4), ("talent", 2), ("cx", 2)]:
            with self.subTest(domain=domain):
                p.goto(self.url + domain + "/")
                panel = p.locator(".bizSide")
                expect(panel.locator(".blockTabs button")).to_have_count(6)
                panel.locator("[data-block=summary]").click()
                expect(panel.locator("[data-pattern='business.summary']")).to_be_visible()
                panel.locator(".blockRecords button").nth(1).click()
                expect(panel.locator(".blockRecords button").nth(1)).to_have_attribute("aria-pressed", "true")
                panel.locator("[data-block=sections]").click()
                expect(panel.locator(".slotChoice")).to_have_count(count)
                panel.locator(".slotChoice").last.click()
                expect(p.locator(".linkedSection")).to_have_count(count)
                panel.locator("[data-block=widgets]").click()
                expect(panel.locator(".slotChoice")).to_have_count(count)
                panel.locator("[data-block=draft]").click()
                expect(panel.locator("[data-pattern='business.draft'] textarea")).to_have_value(re.compile(".+"))
                panel.locator("[data-block=chat]").click()
                expect(panel.locator(".bizChat")).to_be_visible()
                panel.locator("[data-block=tasks]").click()
                expect(panel.locator(".bizTask").first).to_be_visible()
                panel.get_by_role("button", name="Application versions", exact=True).click()
                dialog = p.get_by_role("dialog")
                save_button = dialog.get_by_role("button", name="Save version", exact=True)
                expect(save_button).to_be_enabled()
                with p.expect_response(lambda r:r.request.method=="POST" and r.url.endswith("/api/fusion/applications")) as saved:
                    save_button.click()
                self.assertEqual(saved.value.status, 200)
                expect(dialog).to_contain_text("Version saved")
                expect(dialog.locator(".archiveItem").first).to_be_visible()
                result = saved.value.json()
                self.assertEqual(len(result["blocks"]), 6)
                self.assertEqual(len(result["blocks"]["widgets"]), count)
                snap = p.request.get(self.url + "api/fusion/applications?snapshot=" + result["snapshot"]).json()
                self.assertEqual(result["blocks"], snap["blocks"])
                self.assertEqual(snap["app"]["business"], domain)
                dialog.get_by_role("button", name="Close", exact=True).first.click()
                expect(dialog).to_have_count(0)

    def test_decision_center_approval_and_order(self):
        p = self.p
        p.add_init_script("localStorage.setItem('fusion.studio.locale', 'vi-VN')")
        def workspace(d):
            p.goto(self.url+d+"/")
            p.locator(".bizSide [data-block=tasks]").click()
        def button(text):
            p.locator(".dc").get_by_role("button",name=text,exact=True).first.click()
        workspace("cx")
        card=p.locator(".priorityTask").nth(1)
        expected=card.get_attribute("data-record")
        card.locator("summary").click()
        card.locator(".priorityFlow").click()
        expect(p.locator(".dcGrid select").first).to_have_value(expected)
        p.locator(".dc input[name=subject]").fill("Thảo Điền")
        p.locator(".dc input[name=b]").fill("38")
        button("Phân tích và kiểm tra")
        expect(p.locator(".dcResult")).to_contain_text("Chiết khấu")
        expect(p.locator(".dcSteps [data-state=rejected]")).to_have_count(1)
        p.locator(".dc input[name=b]").fill("5")
        button("Phân tích và kiểm tra")
        button("Gửi phê duyệt")
        expect(p.locator(".dcBadge")).to_have_text("Chờ duyệt")
        workspace("cx")
        p.locator(".dcLaunch").first.click()
        p.locator(".dcCase").first.click()
        button("Duyệt")
        expect(p.locator(".dcSign button")).to_be_disabled()
        p.locator(".dcSign input").first.fill("HD-DEV-001")
        p.locator(".dcSign input[type=checkbox]").check()
        p.locator(".dcSign button").click()
        expect(p.locator(".dcBadge")).to_have_text("Đã ký")
        button("Bản ghi")
        expect(p.locator(".dcTable tbody tr")).to_have_count(7)
        button("Phân tích")
        p.locator(".dcAnalysis .dcPrimary").click()
        expect(p.locator(".dcTrend")).to_be_visible()
        for d,kind in (("erp","Invoice"),("scm","Order")):
            workspace(d)
            p.locator(".dcLaunch").first.click()
            button("Bản ghi")
            expect(p.locator(".dcTable")).to_contain_text(kind)
        workspace("talent")
        p.set_viewport_size({"width":390,"height":844})
        p.locator(".dcLaunch").first.click()
        expect(p.locator(".dcTopic")).to_be_visible()
        self.assertGreater(p.locator(".dcTopic").bounding_box()["width"],300)
        button("Phân tích và kiểm tra")
        button("Gửi phê duyệt")
        button("Từ chối")
        expect(p.locator(".dcBadge")).to_have_text("Đã từ chối")

    def test_workspace_sse_matches_json(self):
        payload=dict(command="advise",recordId="CM53068",locale="vi-VN",question="Bổ sung tồn kho")
        url=self.url+"api/fusion/applications?business=scm"
        answer=self.p.request.post(url,data=payload).json()
        reply=self.p.request.post(url,headers={"Accept":"text/event-stream"},data=payload)
        self.assertIn("text/event-stream",reply.headers["content-type"])
        frames=[json.loads(s[6:]) for s in reply.text().splitlines() if s.startswith("data: ")]
        self.assertEqual(frames[0]["value"]["widget"],answer["widget"])
        self.assertEqual("".join(f["value"] for f in frames[1:-1]),answer["text"])
        self.assertEqual(frames[-1],dict(type="done",value=answer["stateRevision"]))

    def test_csv_import_preview_approval_and_replay(self):
        p = self.p
        url = self.url + "erp/?view=command"
        p.goto(url)
        tile = ".weKPI[data-widget='erp.overview.revenue']"
        p.locator(tile + " header button").click(timeout=12000)
        form = p.locator(".weImport")
        form.locator("summary").click()
        with p.expect_download() as file:
            form.get_by_text("Download template").click()
        data = file.value.path().read_text(encoding="utf-8-sig")
        self.assertIn("erp.overview.revenue,0,", data)
        self.assertIn(",M,T1,100,", data)

        def upload(contents):
            form.locator("input").set_input_files(
                dict(name="snapshot.csv", mimeType="text/csv", buffer=contents.encode())
            )

        upload(data.replace(",M,T1", ",USD,T1"))
        expect(form.locator("[role=alert]")).to_be_visible()
        expect(form.get_by_text("Submit for review")).to_have_count(0)
        upload(data.replace("T1,100,", "T1,788,"))
        expect(form.locator(".weImportRows")).to_contain_text("788")
        form.get_by_text("Submit for review").click()
        review = p.locator(".businessRun")
        expect(review).to_contain_text("Await approval", timeout=12000)
        expect(review.locator(".weImportRows")).to_contain_text("788")
        expect(p.locator(tile)).not_to_contain_text("788")
        p.reload()
        expect(review.locator(".weImportRows")).to_contain_text("788", timeout=10000)
        review.get_by_role("button", name="Approve", exact=True).click()
        expect(review.locator(".receipt code")).to_have_text(re.compile("^DEV-DATA-"), timeout=10000)
        expect(p.locator(tile)).to_contain_text("788", timeout=10000)
        p.locator(tile + " header button").click()
        expect(form).to_be_visible()
        expect(p.locator(".weDialog")).to_contain_text("Reviewed CSV")

    def test_stock_count_via_widget_review_and_live_snapshot(self):
        p=self.p
        url=self.url+"scm/?view=command"
        p.goto(url)
        p.locator(".weControls select").first.select_option("inventory")
        tile=".weGrid .weTile[data-widget='scm.inventory.stock_level']"
        table=p.locator(tile+" .weTable")
        expect(table).to_be_visible(timeout=10000)
        mirror=self.context.new_page()
        mirror.goto(url)
        mirror.locator(".weControls select").first.select_option("inventory")
        visible=mirror.locator(tile+" tbody tr").first
        expect(visible).to_be_visible(timeout=10000)
        table.locator("tbody button").first.click()
        form=p.locator(".weCount")
        expect(form).to_contain_text("CM53068")
        form.locator("input").fill("17")
        form.locator("button").click()
        expect(p.locator(".editCard")).to_contain_text("17 units",timeout=10000)
        p.locator(".editCard button").click()
        review=p.locator(".businessRun")
        expect(review).to_contain_text("Await approval",timeout=12000)
        expect(visible).not_to_contain_text("17")
        review.get_by_role("button",name="Approve",exact=True).click()
        expect(review.locator(".receipt code")).to_have_text(re.compile("^DEV-COUNT-"),timeout=10000)
        expect(visible).to_contain_text("17",timeout=9000)
        prompt=mirror.locator(".wePrompt input").first
        prompt.fill("Stock level CM53068")
        prompt.press("Enter")
        expect(mirror.locator(".bizChat .received").last).to_contain_text("On hand 17",timeout=10000)
        expect(mirror.locator(".weChat")).to_have_attribute("data-widget","scm.inventory.stock_level")
        mirror.close()

    def test_command_centers_and_full_registry(self):
        p = self.p
        manifest = json.loads(Path("data/widgets.json").read_text(encoding="utf8"))
        visited = set()
        for domain in ("erp", "scm", "talent", "cx"):
            p.goto(self.url + domain + "/?view=command")
            expect(p.locator(".weKPI")).to_have_count(4, timeout=12000)
            selector = p.locator(".weControls select").first
            groups = [g for g in manifest if g["domain"] == domain]
            expect(selector.locator("option")).to_have_count(len(groups))
            for g in groups:
                selector.select_option(g["id"])
                ids = [w["widgetId"] for w in g["widgets"]]
                tiles = p.locator(".weGrid").first.locator(".weTile")
                expect(tiles.first).to_have_attribute("data-widget", ids[0])
                self.assertEqual(tiles.evaluate_all("els=>els.map(e=>e.dataset.widget)"), ids)
                visited.update(ids)
            p.set_viewport_size({"width": 390, "height": 844})
            p.locator(".bizSide .bizBlockHead button").last.click()
            selector.select_option("overview")
            expect(p.locator(".weKPI")).to_have_count(4)
            self.assertTrue(p.locator(".weScroll").evaluate("e=>e.scrollWidth <= e.clientWidth+1"))
            p.set_viewport_size({"width": 1440, "height": 920})
        self.assertEqual(len(visited), 148)

    def test_command_advisor_table_close_and_export(self):
        p = self.p
        p.add_init_script("localStorage.setItem('fusion.studio.locale', 'vi-VN')")
        p.goto(self.url + "erp/")
        p.locator(".commandToggle").click()
        expect(p.locator(".weKPI")).to_have_count(4, timeout=12000)
        prompt = p.locator(".wePrompt input").first
        prompt.fill("Phân tích doanh thu và chi phí tháng này")
        prompt.press("Enter")
        expect(p.locator(".weChat")).to_have_attribute(
            "data-widget", "erp.overview.revenue", timeout=12000
        )
        expect(p.locator(".bizChat .received").last).to_contain_text("6,3 tỷ ₫")
        p.locator(".weControls select").first.select_option("ap")
        # The overview also has an invoice table. Wait for the new group before filtering.
        expect(p.locator(".weKPI")).to_have_count(0)
        table = p.locator(".weGrid .weTile[data-widget='erp.ap.invoice_queue'] .weTable")
        table.locator("input").fill("INV-002")
        expect(table.locator("tbody tr")).to_have_count(1)
        table.locator("tbody button").first.click()
        dialog = p.locator(".weDialog")
        expect(dialog.locator("dd").first).to_have_text("INV-002")
        with p.expect_download(timeout=12000) as out:
            dialog.locator(".weAction").last.click()
        self.assertIn("INV-002", Path(out.value.path()).read_text(encoding="utf8"))
        dialog.locator(".dcLaunch").click()
        workflow = p.locator(".window:has(> .dc)")
        expect(workflow).to_be_visible(timeout=12000)
        expect(workflow).to_contain_text("Trung tâm hành động")
        workflow.locator(":scope > .row > button").click()
        expect(workflow).to_have_count(0)
        expect(dialog).to_be_visible()
        p.locator(".window:has(> .weDialog) > .row > button").click()
        expect(dialog).to_have_count(0)
        expect(table.locator("input")).to_have_value("INV-002")
        p.locator(".commandToggle").click()
        expect(p.locator(".weCenter")).to_have_count(0)

    def test_priority_actions_and_suggested_draft(self):
        p=self.p
        for d,top in (("scm","CM53068"),("cx","0"),("talent","29"),("erp","COST")):
            with self.subTest(domain=d):
                p.goto(self.url+d+"/")
                panel=p.locator(".bizSide")
                panel.locator("[data-block=tasks]").click()
                card=panel.locator(".priorityTask").first
                expect(card).to_have_attribute("data-record",top)
                panel.locator(".priorityFilter button").nth(1).click()
                card.locator("summary").click()
                expect(card.locator("dt")).to_have_count(5)
                card.locator(".briefAsk").click()
                expect(p.locator(".bizChat .areaReply")).to_be_visible(timeout=9500)
                self.assertNotEqual(p.locator(".bizChat .received").last.inner_text(),"")
                panel.locator("[data-block=tasks]").click()
                card.locator(".priorityMail").click()
                expect(panel.locator("textarea")).to_have_value(re.compile("Please"))
                expect(panel.locator("input[type=email]")).to_have_value("")
                self.assertEqual(p.request.post(self.url+"api/fusion/applications?business="+d,
                                 data={"command":"history"}).json()["runs"],[])

    def test_task_filter_and_personal_reminders(self):
        p = self.p
        p.add_init_script("localStorage.setItem('fusion.studio.locale', 'vi-VN')")
        p.goto(self.url + "cx/")
        panel = p.locator(".bizSide")
        tasks = panel.locator(".bizTask")
        panel.locator("[data-block=tasks]").click()
        expect(tasks).to_have_count(5)
        panel.get_by_role("button", name="Xem thêm (3)").click()
        expect(tasks).to_have_count(8)
        search = panel.get_by_role("searchbox", name="Tìm kiếm")
        search.fill("migration")
        expect(tasks).to_have_count(1)
        tasks.get_by_role("button", name="Ẩn Customer Data Migration").click()
        expect(panel.get_by_role("status")).to_have_text("Không có việc phù hợp")
        expect(search).to_have_value("migration")
        p.reload()
        panel.locator("[data-block=tasks]").click()
        restore = panel.get_by_role("button", name="Hiện lại nhắc việc", exact=True)
        expect(restore).to_be_enabled()
        search.fill("migration")
        expect(panel.get_by_role("status")).to_have_text("Không có việc phù hợp")
        restore.click()
        expect(restore).to_be_disabled()
        expect(search).to_have_value("")
        search.fill("migration")
        expect(tasks).to_have_count(1)
        expect(tasks.first).to_contain_text("Customer Data Migration")

    def test_committed_changes_survive_refresh(self):
        p = self.p
        for domain, prefix in [("erp", "GL"), ("scm", "PR"), ("talent", "TR"), ("cx", "SR")]:
            with self.subTest(domain=domain):
                p.goto(self.url + domain + "/")
                panel = p.locator(".bizSide")
                if domain == "talent":
                    p.locator(".nineBox article button").first.click()
                    p.locator(".peopleTools").get_by_role("button", name="Create plan").click()
                    p.locator(".peopleTools input").fill("North region")
                    p.locator(".peopleTools").get_by_role("button", name="Save", exact=True).click()
                    expect(p.locator(".planLink").filter(has_text="North region")).to_contain_text("Lisa Fabian")
                panel.locator("[data-block=sections]").click()
                action = panel.locator(".blockDetails").get_by_role("button", name="Review action")
                expect(action).to_be_enabled()
                action.click()
                card = panel.locator(".businessRun")
                expect(card).to_contain_text("Await approval", timeout=10000)
                if domain == "talent":
                    expect(card).to_contain_text("North region")
                card.get_by_role("button", name="Approve", exact=True).click()
                code = card.locator(".receipt code")
                expect(code).to_have_text(re.compile("^DEV-" + prefix + "-"))
                transaction = code.text_content()
                p.reload()
                panel.locator("[data-block=draft]").click()
                expect(panel.locator("textarea").first).to_have_value(re.compile(transaction))
                panel.locator("[data-block=summary]").click()
                if domain == "scm":
                    expect(panel.locator(".blockRecords button strong").first).to_have_text("0")
                    expect(p.locator(".bizRecord").first).to_contain_text("Ordered 24")
                if domain == "erp":
                    expect(p.locator(".bizRecord").first).to_contain_text("Posted")
                if domain == "cx":
                    expect(p.locator(".riskTable button").first).to_contain_text("Follow-up")
                panel.locator(".blockFoot").get_by_role("button", name="Receipt").click()
                expect(code).to_have_text(transaction)

    def test_requisition_recovery(self):
        p = self.p
        p.goto(self.url + "scm/")
        p.get_by_label("Warehouse", exact=True).select_option("1")
        p.locator(".bizFilter").fill("65061")
        row = p.locator(".bizRecord").first
        row.click()
        expect(row).to_contain_text("Order 22")
        prompt = p.locator(".mainQuestion input").first
        prompt.fill("What should we order?")
        prompt.press("Enter")
        expect(p.locator(".bizChat .sent")).to_have_text("What should we order?")
        expect(p.locator(".bizChat .received")).to_contain_text("Replenish 22")
        p.locator(".bizSide").get_by_role("button", name="Close", exact=True).click()
        expect(p.locator(".bizFilter")).to_have_value("65061")
        expect(row).to_have_attribute("aria-pressed", "true")
        p.get_by_role("button", name=re.compile("Review requisition")).click()
        panel = p.locator(".businessRun")
        expect(panel).to_contain_text("Await approval")
        expect(panel.locator(".receipt")).to_have_count(0)
        rid = panel.locator("code").first.text_content()
        p.reload()
        expect(p.get_by_label("Warehouse", exact=True)).to_have_value("1")
        expect(panel.locator("code").first).to_have_text(rid)
        expect(panel).to_contain_text("Quantity 22")
        # Drop the reply after the transaction commits. Recovery must read, never resubmit.
        calls, receipts = [], []

        def drop_receipt(route):
            command = route.request.post_data_json["command"]
            calls.append(command)
            if command == "approve":
                response = route.fetch()
                receipts.append(response.json()["transactionId"])
                route.abort()
            else:
                route.continue_()

        p.route("**/api/fusion/applications?business=scm", drop_receipt)
        panel.get_by_role("button", name="Approve", exact=True).click()
        expect(p.locator(".bizSide [role=alert]")).to_contain_text("Reconnecting")
        expect(panel.locator(".receipt")).to_have_count(0)
        expect(panel.locator(".receipt code")).to_have_text(re.compile("^DEV-PR-"), timeout=12000)
        self.assertEqual(calls, ["approve", "load", "status"])
        self.assertEqual(receipts, [panel.locator(".receipt code").text_content()])
        expect(panel.locator("[data-running=true]")).to_have_count(0)

    def test_module_layers_and_navigation(self):
        p = self.p
        p.goto(self.url)
        # Wait for hydration instead of the navigation helper's implicit sidebar toggle.
        p.get_by_role("button", name="Browse modules", exact=True).click()
        expect(p.locator(".moduleDirectory button")).to_have_count(11)
        p.get_by_label("Search modules").fill("credentials")
        expect(p.locator(".moduleDirectory button")).to_have_count(1)
        p.get_by_label("Search modules").fill("")
        p.locator(".moduleDirectory button").filter(has_text="AI Agent Studio").click()
        expect(p.locator(".composer")).to_be_visible()
        names = [
            "AI Agent Studio",
            "Applications",
            "Workflows",
            "Resources",
            "Connectors",
            "Document Templates",
            "Policy",
            "Approvals",
            "Credentials",
            "Monitoring and Evaluation",
            "Marketplace",
        ]
        self.click("Expand sidebar")
        expect(p.locator(".railItem span")).to_have_text(names)
        for title in names[1:]:
            p.locator(".railItem").get_by_text(title, exact=True).click()
            expect(p.locator(".railItem[aria-current=page]")).to_have_text(title)
            expect(p.locator(".catalogTitle h1")).to_have_text(
                "My applications" if title == "Applications" else title
            )
            expect(p.locator(".moduleQuery input")).to_be_visible()
            expect(p.locator(".langPicker select")).to_have_count(1)
            expect(p.locator(".miniDock")).to_be_visible()
            if title != "Marketplace":
                expect(p.locator(".moduleLibrary")).to_be_visible()
            self.assertTrue(
                p.locator(".moduleLayer").evaluate(
                    "e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"
                )
            )

    def test_resources_marketplace_and_team_links(self):
        p = self.p
        p.goto(self.url + "resources/")
        self.click("SCM")
        expect(p.locator(".resourceRow")).to_have_count(5)
        p.get_by_label("Search resources").fill("Inventory Agent")
        expect(p.locator(".resourceRow")).to_have_count(1)
        self.click("Inventory Agent")
        expect(p.locator(".agentMain h1")).to_have_text("Inventory Agent")
        expect(p.locator(".railItem[aria-current=page]")).to_have_text("Resources")
        self.click("Workflows")
        self.click("Agent Teams")
        expect(p.locator(".teamPage")).to_be_visible()
        expect(p.locator(".railItem[aria-current=page]")).to_have_text("Workflows")
        self.click("Marketplace")
        p.get_by_label("Type", exact=True).select_option("Application")
        expect(p.locator(".patternTiles article")).to_have_count(1)
        self.click("Use Template")
        expect(p.locator(".appTitle")).to_contain_text("Executive Advisor App")

    def test_policy_filter_and_credential_scope(self):
        p = self.p
        p.goto(self.url + "policy/")
        self.click("Security setup")
        p.get_by_label("Search policies").fill("Role design")
        expect(p.locator(".policyGrid article")).to_have_count(1)
        expect(p.locator(".policyGrid h2")).to_have_text("Role design")
        p.get_by_label("Search policies").fill("missing policy")
        self.click("Reset")
        expect(p.locator(".policyGrid article")).to_have_count(5)
        self.click("Credentials")
        p.get_by_label("Search credentials").fill("Learning")
        expect(p.locator(".credentialRow")).to_have_count(1)
        self.click("Open")
        expect(p.locator(".templateTile")).to_have_count(1)
        expect(p.locator(".templateTile")).to_contain_text(
            "Learning Creation Assistant"
        )

    def test_workflow_canvas_has_no_attribution(self):
        p = self.p
        for path, card in [("designer", ".stepCard"), ("actions", ".flowCard")]:
            p.goto(self.url + path + "/")
            expect(p.locator(card).first).to_be_visible()
            expect(p.locator(".react-flow__attribution")).to_have_count(0)
            expect(p.get_by_text("React Flow", exact=True)).to_have_count(0)
            # A straight SVG edge has a zero-width or zero-height box. Check the
            # painted path, including horizontal and vertical segments.
            edges = p.locator(".react-flow__edge-path")
            expect(edges).to_have_count(9 if path == "designer" else 4)
            self.assertTrue(
                edges.evaluate_all("""paths => paths.every(edge => {
                const style = getComputedStyle(edge)
                return edge.getTotalLength() > 0 && style.stroke !== 'none' &&
                  parseFloat(style.strokeWidth) > 0 && Number(style.strokeOpacity) > 0 &&
                  edge.checkVisibility({opacityProperty:true, visibilityProperty:true})
            })""")
            )

    def test_prompt_sse_and_context(self):
        p = self.p
        p.goto(self.url)
        expect(p.locator(".railItem")).to_have_count(11)
        expect(p.locator(".redNav")).to_be_hidden()
        self.click("Expand sidebar")
        self.click("Collapse sidebar")
        expect(p.locator(".redFrame")).to_have_class("redFrame miniRail startFrame")
        self.click("Inventory balance analyst")
        with p.expect_response("**/api/fusion/generate") as generation:
            self.click("Submit prompt")
        self.assertIn("text/event-stream", generation.value.headers["content-type"])
        expect(p.locator(".appTitle")).to_contain_text("Inventory balance analyst")
        expect(p.locator(".tile").first).to_contain_text("Inventory")
        self.click("AI Agent Studio")
        self.click("Choose context")
        p.locator(".scopeMenu").get_by_text("Workflows").click()
        self.click("Invoice inquiry")
        self.click("Submit prompt")
        expect(p.locator(".designTitle")).to_contain_text("Invoice Inquiry")
        self.click("Applications")
        self.click("Edit")
        p.locator(".canvas .ask .promptBrand").first.click()
        p.get_by_label("Ask Oracle scope").select_option("payables-flow")
        p.get_by_label("Ask AI").fill("Invoice INV-1042")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("Scheduled for payment")
        self.click("Workflows")
        self.click("Edit")
        self.click("Studio home")
        expect(p.locator(".railRecent")).to_contain_text("Invoice Inquiry")

    def test_breakpoint_step_history(self):
        p = self.p
        p.goto(self.url + "designer/")
        expect(p.locator(".stepCard")).to_have_count(10)
        self.click("Breakpoint · Classify request")
        self.click("Run")
        expect(p.locator(".runStatus")).to_contain_text("Breakpoint · 3")
        self.click("Step")
        expect(p.locator(".runStatus")).to_contain_text("Paused · 4")
        self.click("Continue")
        expect(p.locator(".runStatus")).to_contain_text("Completed · 8")
        expect(p.locator(".answerBox")).to_contain_text("84,500,000 VND")
        p.reload()
        self.click("Run history")
        p.locator(".historyLine").first.click()
        expect(p.locator(".traceEntry")).to_have_count(8)
        expect(p.locator(".answerBox")).to_contain_text("Scheduled")
        p.get_by_label("Invoice question").fill("Approve INV-1042")
        self.click("Run")
        self.click("Continue")
        expect(p.locator(".answerBox")).to_contain_text("Only invoice lookups")

    def test_node_edit_branch_and_mock(self):
        p = self.p
        p.goto(self.url + "designer/")
        p.locator(".stepCard").filter(has_text="Invoice identified?").click()
        p.get_by_label("False branch").select_option("")
        self.click("Validate")
        expect(p.locator(".workInner")).to_contain_text("connect no")
        self.click("Undo")
        self.click("Validate")
        expect(p.locator(".workInner")).to_contain_text("Workflow valid")
        self.click("Close panel")
        p.locator(".stepCard").filter(has_text="Payables specialist").click()
        p.get_by_label("Mock output").fill("Fixture 99")
        self.click("Run")
        expect(p.locator(".answerBox")).to_have_text("Fixture 99")
        self.click("Close panel")
        self.click("Auto layout")
        self.click("Undo")
        self.click("Redo")
        p.locator(".stepCard").filter(has_text="Set inquiry context").click()
        self.click("Insert node")
        expect(p.locator(".nodeGroup button")).to_have_count(25)
        p.get_by_label("Search nodes").fill("Human Approval")
        p.locator(".nodeGroup button").first.drag_to(
            p.locator(".designCanvas"), target_position={"x": 80, "y": 80}
        )
        expect(p.locator(".stepCard")).to_have_count(11)
        self.click("Run")
        expect(p.locator(".runStatus")).to_contain_text("Approval")
        self.click("Approvals")
        self.click("Approve")
        expect(p.locator(".securityPage")).to_contain_text(
            "No pending invoice approvals"
        )

    def test_security_plan_and_evaluation(self):
        p = self.p
        p.goto(self.url + "policy/")
        self.click("Security setup")
        expect(p.get_by_role("button", name="Simulate").nth(1)).to_be_disabled()
        for i in range(5):
            self.click("Simulate")
            expect(p.locator(".policyRow .passed")).to_have_count(i + 1)
        p.get_by_role("switch", name="Enable permission groups").click()
        self.click("Create custom role")
        p.get_by_role("switch", name="Team visibility reviewed").click()
        expect(p.locator(".policyGrid")).to_contain_text("7 of 7")
        with p.expect_download() as event:
            self.click("Export review plan")
        plan = json.loads(Path(event.value.path()).read_text())
        self.assertFalse(plan["readyForProduction"])
        self.assertEqual(len(plan["roles"][0]["duties"]), 2)
        self.assertFalse(plan["roles"][0]["channels"])
        self.click("Monitoring and Evaluation")
        self.click("Evaluate workflow")
        expect(p.get_by_text("Pass ·", exact=False)).to_have_count(6)

    def test_mobile_navigation(self):
        p = self.p
        p.set_viewport_size({"width": 390, "height": 844})
        p.goto(self.url)
        self.click("Open navigation")
        self.click("Workflows")
        self.click("Edit")
        expect(p.locator(".stepCard")).to_have_count(10)
        self.click("Debugger")
        self.click("Run")
        expect(p.locator(".answerBox")).to_contain_text("An Phú")
        self.assertEqual(p.evaluate("document.documentElement.scrollWidth"), 390)

    def test_language_preference_and_payables(self):
        p = self.p
        p.goto(self.url)
        select = p.locator(".langPicker select")
        expect(select).to_have_count(1)
        self.assertNotIn("Simulated AI", p.locator("body").inner_text())
        self.assertNotIn("Ask Oracle", p.locator(".composer").inner_text())
        self.assertNotIn("Try Payables Agent", p.locator("body").inner_text())
        select.select_option("vi-VN")
        expect(p.locator("h1")).to_have_text("Bạn muốn xây dựng ứng dụng gì?")
        self.click("Quy trình")
        self.click("Chỉnh sửa")
        expect(p.locator(".designTitle")).to_contain_text("Tra cứu hóa đơn")
        system = p.get_by_label("Chỉ dẫn hệ thống")
        system.fill("Read only. Preserve IDs.")
        for region, expected in [
            ("ja-JP", "支払い予定"),
            ("ar-AE", "مجدولة للدفع"),
            ("vi-VN", "Đã lên lịch thanh toán"),
            ("en-US", "Scheduled for payment"),
        ]:
            select.select_option(region)
            expect(p.locator("html")).to_have_attribute(
                "dir", "rtl" if region == "ar-AE" else "ltr"
            )
            expect(p.locator("html")).to_have_attribute("lang", region)
            p.reload()
            expect(p.locator(".editorField textarea").first).to_have_value(
                "Read only. Preserve IDs."
            )
            prompt = p.locator(".chatBottom textarea")
            original = prompt.input_value()
            prompt.fill("   ")
            expect(p.locator(".chatBottom .auxTool")).to_have_count(0)
            prompt.fill(original)
            expect(p.locator(".chatBottom .auxTool")).to_have_count(2)
            p.locator(".chatBottom button:not([type=button])").click()
            expect(p.locator(".turn")).to_contain_text(expected)
            expect(p.locator(".nodeResults")).to_contain_text("84,500,000 VND")
            expect(p.locator(".nodeResults")).to_contain_text(region)

    def test_library_and_model_binding(self):
        p = self.p
        p.goto(self.url + "workflows/")
        self.click("Copy")
        expect(p.locator(".flowRow")).to_have_count(2)
        p.get_by_label("Search workflows").fill("copy")
        expect(p.locator(".flowRow")).to_have_count(1)
        with p.expect_download() as download:
            self.click("Download")
        self.click("Delete")
        self.click("Confirm delete")
        expect(p.locator(".flowRow")).to_have_count(0)
        p.locator(".importFlow input").set_input_files(
            {
                "name": "saved.json",
                "mimeType": "application/json",
                "buffer": Path(download.value.path()).read_bytes(),
            }
        )
        expect(p.locator(".flowRow")).to_have_count(2)
        self.click("Oracle Fusion Business Systems")
        expect(p.locator(".pillarGrid button")).to_have_count(4)
        p.locator(".pillarGrid button").nth(2).click()
        expect(p.locator(".archAgents button")).to_have_count(6)
        expect(p.locator(".archAgents")).to_contain_text("Team Management Agent")
        p.locator(".archAgents").get_by_role("button", name="Recruitment Agent").click()
        expect(p.locator(".agentMain")).to_contain_text("Recruitment Agent")
        self.click("Models")
        expect(p.locator(".modelGrid button")).to_have_count(8)
        p.locator(".modelGrid button").nth(1).click()
        p.reload()
        p.locator(".modelTarget select").select_option("Recruitment")
        expect(p.locator(".modelGrid button").nth(1)).to_have_attribute(
            "aria-pressed", "true"
        )

    def test_locale_sync_and_retail(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.get_by_label("Application name").fill("Đà Nẵng · FinOps")
        tab = p.context.new_page()
        try:
            tab.goto(self.url)
            tab.locator(".langPicker select").select_option("ar-AE")
            expect(p.locator("html")).to_have_attribute("dir", "rtl")
            expect(p.locator(".appTitle")).to_contain_text("Đà Nẵng · FinOps")
            p.locator(".ask input").fill("ما وضع المخزون؟")
            p.locator(".ask button[type=submit]").click()
            expect(p.locator(".response")).to_contain_text("مخزون")
            prompt = p.locator(".canvas .ask").bounding_box()
            answer = p.locator(".response").bounding_box()
            footer = p.locator(".canvasFooter").bounding_box()
            self.assertLessEqual(prompt["y"] + prompt["height"], answer["y"])
            self.assertLessEqual(answer["y"] + answer["height"], footer["y"])
            tab.locator(".langPicker select").select_option("ja-JP")
            expect(p.locator("html")).to_have_attribute("dir", "ltr")
            p.locator(".ask input").fill("在庫を確認")
            p.locator(".ask button[type=submit]").click()
            expect(p.locator(".response")).to_contain_text("安全在庫")
        finally:
            tab.close()

    def test_team_worker_reference_and_scoped_sessions(self):
        p = self.p
        p.goto(self.url + "management/")
        self.click("Sign in · DEV")
        with p.expect_response("**/api/fusion/team") as event:
            self.click("Worker 1001")
        self.assertIn("no-store", event.value.headers["cache-control"])
        expect(p.locator(".workerResult")).to_contain_text("Nguyễn Minh Anh")
        expect(p.locator(".workerResult")).to_contain_text("HCM · workers · 1001")
        expect(p.locator(".identityFlow .allowed")).to_have_count(7)
        self.click("Worker 2001")
        expect(p.locator(".refusal")).to_contain_text("Access denied")
        expect(p.locator(".workerResult")).to_have_count(0)
        self.click("Sign out")
        p.get_by_label("Demo manager").select_option("north")
        self.click("Sign in · DEV")
        self.click("Worker 1001")
        expect(p.locator(".refusal")).to_contain_text("Access denied")
        self.click("Worker 2001")
        expect(p.locator(".workerResult")).to_contain_text("Đỗ Thu Trang")
        self.assertNotIn("Đỗ Thu Trang", p.evaluate("JSON.stringify(localStorage)"))
        self.click("Sign out")
        expect(p.locator(".workerResult")).to_have_count(0)
        self.assertEqual(
            p.request.post(
                self.url + "api/fusion/team",
                data={"command": "lookup", "number": "1001"},
            ).status,
            403,
        )

    def test_document_and_communication(self):
        p = self.p
        p.goto(self.url + "documents/")
        self.click("Add")
        p.get_by_label("Section content").fill("Quarterly report")
        expect(p.locator(".docPreview")).to_contain_text("Quarterly report")
        p.get_by_label("Name", exact=True).fill("Regional review")
        self.click("Publish")
        expect(p.locator(".templateRow")).to_contain_text("Regional review")
        self.click("Applications")
        self.click("Edit")
        self.click("Add communication")
        p.locator("select").filter(has_text="Select a template").select_option(
            label="Regional review"
        )
        self.click("Save template")
        expect(p.locator(".commInspector")).to_have_count(0)

    def test_ask_oracle_delegation_and_denied_gateway(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.get_by_label("Ask AI").fill("Xem nhân viên 1001")
        self.click("Ask")
        self.click("Sign in · DEV")
        expect(p.get_by_label("Worker number")).to_have_value("1001")
        p.get_by_label("Worker number").press("Enter")
        expect(p.locator(".workerResult")).to_contain_text("Nguyễn Minh Anh")
        self.click("Close")
        expect(p.locator("body")).not_to_contain_text("Nguyễn Minh Anh")
        p.route(
            "**/api/fusion/team",
            lambda route: route.fulfill(status=403, json={"error": "Access denied"}),
        )
        p.goto(self.url + "management/")
        expect(p.locator(".refusal")).to_contain_text("Access denied")
        expect(p.get_by_label("Demo manager")).to_have_count(0)
        expect(p.get_by_label("Worker number")).to_be_disabled()

    def test_pointer_keeps_workflow_edges_visible(self):
        p = self.p
        p.goto(self.url + "designer/")
        nodes = p.locator(".designCanvas .stepCard")
        expect(nodes).to_have_count(10)
        expect(p.locator(".designCanvas .react-flow__edge-path")).to_have_count(9)
        expect(p.locator(".chatBottom")).not_to_contain_text(
            re.compile("Sample data|Dữ liệu mẫu|SQLite|DEV")
        )
        self.assertEqual(
            p.request.get(self.url + "api/fusion/workflows/connection").json()[
                "storage"
            ],
            "sqlite",
        )
        # Allow the initial fit to settle before checking the geometry at each frame.
        p.wait_for_timeout(250)
        p.evaluate("""() => {
          const root = document.querySelector('.designCanvas')
          const paths = [...root.querySelectorAll('.react-flow__edge-path')]
          const boxes = [...root.querySelectorAll('.react-flow__node, .react-flow__handle')]
          const geometry = () => boxes.map(el => {
            const r = el.getBoundingClientRect()
            return [r.x, r.y, r.width, r.height].map(n=>n.toFixed(2)).join('/')
          }).join(',')
          const start = geometry()
          const monitor = window.monitor = {hidden:0, moved:0, lostEdges:0}
          function frame() {
            if (boxes.some(n => getComputedStyle(n).visibility === 'hidden')) monitor.hidden++
            if (geometry() !== start) monitor.moved++
            if (paths.some(n => !n.isConnected || !n.getAttribute('d'))) monitor.lostEdges++
            monitor.frame = requestAnimationFrame(frame)
          }
          frame()
        }""")
        for node in nodes.all():
            node.hover()
            expect(node).to_have_class(re.compile(r"\bfocus\b"))
            self.assertGreater(p.locator(".stepCard.related").count(), 0)
            for port in node.locator(".react-flow__handle").all():
                port.hover()
                p.evaluate("() => new Promise(requestAnimationFrame)")
        p.mouse.move(20, 10)
        p.evaluate("() => new Promise(requestAnimationFrame)")
        counts = p.evaluate("""() => {
          const {hidden, moved, lostEdges, frame} = window.monitor
          cancelAnimationFrame(frame)
          return [hidden,moved,lostEdges]
        }""")
        self.assertEqual(counts, [0, 0, 0])
        expect(p.locator(".stepCard.focus")).to_contain_text("Classify request")

    def test_composer_first_line_and_logo(self):
        p = self.p
        p.goto(self.url)
        for lang, width in [
            ("en-US", 1440),
            ("vi-VN", 1080),
            ("ja-JP", 390),
            ("ar-AE", 390),
        ]:
            p.set_viewport_size({"width": width, "height": 900})
            p.locator(".langPicker select").first.select_option(lang)
            expect(p.locator("html")).to_have_attribute("lang", lang)
            p.locator("#intent").fill("First line\nSecond line")
            offset, gap, title_font, prompt_font = p.evaluate("""async () => {
              await document.fonts.ready
              const rect = sel => document.querySelector(sel).getBoundingClientRect()
              const logo=rect('.composer .logo'), area=rect('#intent')
              const input=getComputedStyle(document.querySelector('#intent'))
              const title=getComputedStyle(document.querySelector('.introWelcome h1'))
              return [Math.abs(logo.top + logo.height/2 - (area.top + parseFloat(input.paddingTop) + parseFloat(input.lineHeight)/2)),
                input.direction==='rtl'?logo.left-area.right:area.left-logo.right,title.fontFamily,input.fontSize]
            }""")
            self.assertLess(offset, 1, lang)
            self.assertGreater(gap, 5, lang)
            self.assertIn("Georgia", title_font)
            self.assertEqual(prompt_font, "16px")

    def test_connector_reports_verified_storage_only(self):
        p = self.p
        p.goto(self.url + "connectors/")
        state = p.locator(".workflowConnection [role=status]")
        expect(state).to_contain_text("SQLite active")
        p.route(
            "**/api/fusion/workflows/connection",
            lambda route: route.fulfill(json={"storage": "adb", "readable": True}),
        )
        self.click("Test connection")
        expect(state).to_contain_text("Workflow schema readable")
        p.route(
            "**/api/fusion/workflows/connection",
            lambda route: route.fulfill(status=503, json={"error": "unavailable"}),
        )
        self.click("Test connection")
        expect(state).to_contain_text("Connection unavailable")
        p.route(
            "**/api/fusion/workflows/connection",
            lambda route: route.fulfill(status=403, json={"error": "denied"}),
        )
        self.click("Test connection")
        expect(state).to_contain_text("Access denied")

    def test_template_model_versions_and_session_boundary(self):
        p = self.p
        p.goto(self.url + "apps/")
        self.click("Templates & models")
        p.get_by_label("Model", exact=True).select_option("Gemini")
        p.get_by_label("Family", exact=True).select_option("SCM")
        p.get_by_label("Search templates").fill("Procurement Policy Advisor")
        self.click("Use Template")
        expect(p.locator(".appTitle")).to_contain_text("Procurement Policy Advisor")
        self.click("Application menu")
        p.get_by_role("menuitem", name="Application versions").click()
        with p.expect_response(
            lambda r: (
                r.request.method == "POST"
                and r.url.endswith("/api/fusion/applications")
            )
        ) as response:
            self.click("Save version")
        self.assertEqual(response.value.status, 200)
        snap = response.value.json()["snapshot"]
        expect(p.get_by_role("dialog")).to_contain_text("Version saved")
        url = self.url + "api/fusion/applications?snapshot=" + snap
        result = p.request.get(url)
        self.assertIn("no-store", result.headers["cache-control"])
        app = result.json()["app"]
        agent = next(a for a in app["agents"] if a["id"] == "Procurement")
        self.assertEqual(agent["model"], "Gemini")
        self.assertEqual(
            p.request.post(
                self.url + "api/fusion/applications", data=dict(app, owner_id="other")
            ).status,
            422,
        )
        other = self.pw.request.new_context()
        try:
            self.assertEqual(other.get(url).status, 403)
            self.assertEqual(
                other.get(self.url + "api/fusion/applications").json()["versions"], []
            )
        finally:
            other.dispose()
        p.locator(".window .record").first.click()
        expect(p.locator(".window")).to_have_count(0)
        current = p.evaluate(
            "JSON.parse(localStorage.getItem('fusion.builder.v2')).active"
        )
        self.assertNotEqual(current, app["id"])

    def test_compact_menu_and_workflow_nodes(self):
        p = self.p
        p.goto(self.url + "connectors/")
        for channel in ("PowerPoint", "PDF", "Email", "Text"):
            p.locator(".dockTrigger:visible").click()
            p.get_by_role("menuitem", name="New Template").click()
            p.get_by_role("menuitem", name=channel, exact=True).click()
            expect(p.locator(".documentLayer").get_by_label("Channel")).to_have_value(
                channel
            )
            p.locator(".documentLayer").get_by_role("button", name="Close").click()
        p.goto(self.url + "actions/")
        node = p.locator(".flowCard").nth(1)
        expect(node.locator(".lucide-bot")).to_be_visible()
        node.click()
        p.get_by_label("Node type").select_option("LLM")
        expect(node.locator(".stepIcon.LLM .lucide-bot")).to_be_visible()
        before = node.bounding_box()
        for n in p.locator(".flowCard").all():
            n.hover()
        self.assertEqual(node.bounding_box(), before)
        expect(p.locator(".react-flow__edge-path")).to_have_count(4)

    def test_small_application_list_pages_by_rendered_height(self):
        p = self.p
        p.goto(self.url + "apps/")
        self.click("Executive Advisor App")
        expect(p.locator(".appTitle")).to_contain_text("Executive Advisor App")
        p.goto(self.url + "apps/")
        for w, h in ((1024, 720), (375, 667)):
            p.set_viewport_size({"width": w, "height": h})
            expect(p.locator(".myApps .frameClip")).to_be_visible()
            self.assertTrue(
                p.locator(".myApps").evaluate("e=>e.scrollHeight<=e.clientHeight+1")
            )
        next_page = p.get_by_role("button", name="Next · My applications")
        expect(next_page).to_be_enabled()
        for _ in range(4):
            if next_page.is_disabled():
                break
            next_page.click()
        expect(p.locator(".myApps .sampleApps")).to_be_in_viewport(ratio=0.99)
        self.click("Finance Planning")
        expect(p.locator(".appTitle")).to_contain_text("Finance Planning")

    def test_paged_workspace_and_data_boundary(self):
        p = self.p
        p.set_viewport_size({"width": 1280, "height": 720})
        p.goto(self.url + "generate/")
        expect(p.locator(".miniDock")).to_have_count(0)
        self.click("Start from scratch")
        expect(p.locator(".fixedCanvas")).to_be_visible()
        p.goto(self.url + "apps/")
        self.click("Executive Advisor App")
        expect(p.locator(".appTitle")).to_contain_text("Executive Advisor App")
        self.assertEqual(p.locator(".miniDock").count(), 0)
        for el in (".fixedCanvas", ".inspector", ".middle"):
            self.assertTrue(
                p.locator(el).evaluate("e=>e.clientHeight>=e.scrollHeight-1")
            )
        self.click("Data")
        self.click("Next · Application Canvas")
        expect(p.locator(".fixedCanvas .canvasPages")).to_contain_text("2 /")
        self.click("Preview")
        expect(p.locator(".runtimeHeading")).to_contain_text("VND")
        expect(p.locator(".runtimeHeading")).not_to_contain_text(
            re.compile("Sample data|Dữ liệu mẫu|SQLite DEV")
        )
        expect(p.locator(".dealRows .record")).to_have_count(6)
        p.route(
            "**/api/fusion/retail?*",
            lambda r: r.fulfill(status=503, json={"error": "Not ready"}),
        )
        p.reload()
        expect(p.get_by_text("Snapshot unavailable.", exact=False)).to_be_visible(
            timeout=12000
        )
        expect(p.locator(".tile")).to_have_count(0)

    def test_generator_filters_fit_all_locales(self):
        p = self.p
        for locale in ("en-US", "vi-VN", "ja-JP", "ar-AE"):
            p.set_viewport_size({"width": 1440, "height": 900})
            p.goto(self.url)
            p.locator(".langPicker select").first.select_option(locale)
            p.locator(".startNew").click()
            controls = p.locator(".newScope select")
            expect(controls).to_have_count(2)
            expect(p.locator(".newScope button")).to_have_count(0)
            p.evaluate("document.fonts.ready")
            for width, height in [(1440, 900), (390, 844), (320, 568), (844, 390)]:
                p.set_viewport_size({"width": width, "height": height})
                self.assertTrue(
                    controls.evaluate_all("""els=>els.every(el=>{
                    const r=el.getBoundingClientRect(),s=getComputedStyle(el)
                    const ctx=document.createElement('canvas').getContext('2d')
                    ctx.font=s.font
                    return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight &&
                        el.clientWidth+1>=ctx.measureText(el.selectedOptions[0].textContent).width+
                        parseFloat(s.paddingInlineStart)+parseFloat(s.paddingInlineEnd)
                })"""),
                    (locale, width),
                )
                expect(p.locator(".newChips button").last).to_be_in_viewport(ratio=0.99)

    def test_ask_retail_intelligence(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.locator(".canvas .ask .promptBrand").first.click()
        p.locator(".ask select").first.select_option("retail-insights")
        p.locator(".ask input").first.fill("Doanh thu?")
        self.click("Ask")
        expect(p.locator(".response")).to_contain_text("48.600.000.000")
        expect(p.locator(".response")).to_contain_text("Local rules")

    def framework_tab(self, name):
        self.p.locator(".frameworkTabs").get_by_role(
            "button", name=name, exact=True
        ).click()

    def test_framework_widgets_and_drafts(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.locator(".frameworkOpen").click()
        framework = p.locator(".framework")
        expect(framework.locator(".frameworkTabs button")).to_have_count(4)
        expect(framework.locator(".frameworkNumber")).to_contain_text("24")
        framework.get_by_label("Orchestration").select_option("Supervisor Team")
        expect(framework.locator(".frameworkRoster div")).to_have_count(4)
        self.framework_tab("Visualization")
        options = framework.locator(".frameworkTypes button")
        expect(options).to_have_count(9)
        for button in options.all():
            button.click()
            expect(button).to_have_attribute("aria-pressed", "true")
            expect(framework.locator(".frameworkWidget")).to_be_visible()
        self.framework_tab("Outreach")
        framework.get_by_role("button", name="App-defined").click()
        expect(framework.locator(".frameworkPreview")).to_contain_text(
            "Daily executive brief"
        )
        framework.get_by_role("button", name="Agent-generated").click()
        for channel in ("PowerPoint", "PDF", "Text"):
            framework.get_by_role("button", name=channel, exact=True).click()
            expect(framework.locator(".frameworkTabs")).to_contain_text(channel)
        self.click("Review draft")
        with p.expect_download() as event:
            self.click("Export .txt")
        self.assertIn("24", event.value.path().read_text())

    def create_review_action(self):
        self.p.goto(self.url + "applications/")
        self.p.locator(".frameworkOpen").click()
        self.framework_tab("Execution")
        self.click("Create governed action")
        expect(self.p.locator(".frameworkChain strong")).to_have_text(
            ["Trigger", "Preserve", "Navigate", "Approval", "Command", "Refresh"]
        )
        self.p.locator(".frameworkFooter button").click()
        expect(self.p.locator(".window .badge")).to_have_text("Approval")

    def test_framework_approval_and_refresh(self):
        p = self.p
        requests = []
        p.on(
            "request",
            lambda r: (
                requests.append(r.url) if "/api/fusion/retail?" in r.url else None
            ),
        )
        self.create_review_action()
        p.locator(".window select").select_option("CFO")
        expect(p.get_by_role("button", name="Approve & continue")).to_be_disabled()
        p.locator(".window select").select_option("COO")
        self.click("Reject")
        expect(p.locator(".window .badge")).to_have_text("Rejected")
        expect(p.get_by_role("button", name="Review draft")).to_have_count(0)
        self.click("Close")
        p.locator(".frameworkOpen").click()
        self.framework_tab("Execution")
        p.locator(".frameworkFooter button").click()
        expect(p.locator(".window .badge")).to_have_text("Approval")
        expect(p.locator(".window .frameworkNext")).to_contain_text("Email")
        before = len(requests)
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Completed")
        self.assertGreaterEqual(len(requests), before + 2)
        self.click("Review draft")
        with p.expect_download() as event:
            self.click("Export .eml")
        from email import policy
        from email.parser import BytesParser

        message = BytesParser(policy=policy.default).parsebytes(
            event.value.path().read_bytes()
        )
        self.assertEqual(message["X-Unsent"], "1")
        self.assertIn("24", message.get_content())

    def test_framework_changed_revision_blocks_command(self):
        p = self.p
        revision = "a" * 64

        def data(route):
            route.fulfill(
                json={
                    "storage": "sqlite",
                    "revision": revision,
                    "rows": [["Quận 1", "Hồ Chí Minh City", 12.4, 6, 94, 87]],
                }
            )

        p.route("**/api/fusion/retail?*", data)
        self.create_review_action()
        revision = "b" * 64
        self.click("Approve & continue")
        expect(p.locator(".window .badge")).to_have_text("Failed")
        expect(p.locator(".logs")).to_contain_text("Retail data changed")
        expect(p.get_by_role("button", name="Review draft")).to_have_count(0)
        self.assertNotIn(revision, p.evaluate("JSON.stringify(localStorage)"))

    def test_framework_compact_layout(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.locator(".frameworkOpen").click()
        for width in (390, 320):
            p.set_viewport_size({"width": width, "height": 640})
            for name in ("Intelligence", "Visualization", "Outreach", "Execution"):
                self.framework_tab(name)
                expect(p.locator(".frameworkPreview")).to_be_visible()
                self.assertTrue(
                    p.locator(".window").evaluate("e=>e.scrollWidth<=e.clientWidth+1"),
                    (width, name),
                )

    def test_framework_scope_and_reusable_action(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.locator(".frameworkOpen").click()
        p.get_by_label("Orchestration", exact=True).select_option("Supervisor Team")
        self.framework_tab("Execution")
        self.click("Create governed action")
        slot = p.get_by_label("Agent slot", exact=True)
        slot.select_option(index=1)
        p.locator(".frameworkConfig select").first.select_option(index=1)
        self.click("Close")
        p.evaluate("""() => {
            const key='fusion.builder.v2'
            const state=JSON.parse(localStorage.getItem(key))
            const app=state.projects.find(p=>p.draft.id===state.active).draft
            app.agents.find(a=>a.id==='Sales').roles=['CFO']
            localStorage.setItem(key,JSON.stringify(state))
        }""")
        p.reload()
        p.locator(".frameworkOpen").click()
        expect(p.locator(".frameworkRoster div")).to_have_count(3)
        expect(p.locator(".frameworkRoster")).not_to_contain_text("Sales")
        self.framework_tab("Execution")
        workflow = p.locator(".frameworkConfig select").first
        action = workflow.input_value()
        self.assertTrue(action)
        slot.select_option(index=1)
        expect(workflow).to_have_value(action)
        expect(p.locator(".frameworkFooter button")).to_be_disabled()
        expect(p.locator(".frameworkPreview")).to_contain_text("no access")

    def test_rainbow_traffic_and_pinned_session(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.route(
            "**/api/devops/deployment",
            lambda route: route.fulfill(json={
                "session": "green",
                "tracks": {
                    color: {"revision": str(i) * 12, "weight": weight, "pinned": True}
                    for i, (color, weight) in enumerate(
                        [("blue", 5), ("green", 0), ("violet", 95)]
                    )
                },
            }),
        )
        expect(p.locator(".opsLaunch")).to_have_count(0)
        self.click("Application menu")
        p.get_by_role("menuitem", name="Operations console", exact=True).click()
        expect(p.locator(".trackRow b")).to_have_text(["5%", "0%", "95%"])
        current = p.locator('.trackRow[data-current="true"]')
        expect(current).to_contain_text("green")
        expect(p.locator(".releaseStatus")).to_contain_text("This session · green")
        expect(p.locator(".releaseStatus button")).to_have_count(0)

    def test_linux_panel_and_local_note(self):
        p = self.p
        p.goto(self.url + "applications/")
        p.route("**/api/devops/system", lambda route: route.fulfill(json={
            "time": 1751600000,
            "machine": {"hypervisor":"kvm", "nested":False, "block":2, "network":2,
                        "audio":False, "graphics":False, "architecture":"x86_64"},
            "cpu":{"percent":15, "cores":4},
            "memory":{"used":2**30,"total":2**35},
            "disk":{"used":2**30,"total":2**32,"free":3*2**30},
            "gateways":{"blue":True,"green":True,"violet":True},
            "rollout":{"phase":"complete","updated":1751600000,"active":None,
                       "completed":["blue","green","violet"]},
        }))
        p.route("**/api/devops/deployment", lambda route: route.fulfill(json={
            "session":"green",
            "tracks":{key:{"weight":100 if key=="green" else 0, "pinned":True, "revision":str(i)*12}
                      for i,key in enumerate(["blue","green","violet"])},
        }))
        expect(p.locator(".opsLaunch")).to_have_count(0)
        self.click("Application menu")
        p.get_by_role("menuitem", name="Operations console", exact=True).click()
        self.click("Infrastructure")
        expect(p.locator(".systemHost")).to_contain_text("KVM")
        expect(p.get_by_role("meter")).to_have_count(3)
        expect(p.locator(".systemRoll")).to_contain_text("3/3")
        self.click("Notepad")
        note = p.get_by_label("Local note")
        expect(note).to_have_value(re.compile(".*Linux.*",re.DOTALL))
        note.fill("Local test")
        with p.expect_download() as download:
            self.click("Save text file")
        self.assertEqual(download.value.path().read_text(),"Local test")
        expect(p.get_by_role("link",name="Spotify Web")).to_have_attribute("href","https://open.spotify.com/")
        expect(p.get_by_role("link",name="Open Builder")).to_have_attribute("href","/applications/")

    def test_canvas_navigation_without_pull_tabs(self):
        p = self.p
        for width in (1440, 390):
            p.set_viewport_size({"width": width, "height": 844})
            for route in ("applications", "workspace", "preview"):
                p.goto(self.url + route + "/")
                expect(p.locator(".boardsWrap")).to_be_visible()
                expect(p.locator(".edgeTab")).to_have_count(0)
                expect(p.locator(".redNav")).to_be_hidden()
                self.click("Application menu")
                p.get_by_role("menuitem", name="Global navigation", exact=True).click()
                expect(p.locator(".redNav")).to_be_in_viewport()
                expect(p.locator(".edgeTab")).to_have_count(0)
                if width == 390:
                    self.click("Close navigation")
                else:
                    p.keyboard.press("Escape")
                expect(p.locator(".redNav")).to_be_hidden()
                expect(p.locator(".appTitle .pop")).to_be_focused()
            self.click("Application menu")
            p.get_by_role("menuitem", name="Studio home", exact=True).click()
            expect(p.locator(".composer")).to_be_visible()
            expect(p.locator(".edgeTab:visible")).to_have_count(1)

    def test_provider_console(self):
        p = self.p
        p.goto(self.url + "applications/")
        expect(p.locator(".frameworkOpen")).to_be_visible()
        model = {"enabled": True, "model": "test", "ok": 0, "error": 0}
        p.route(
            "**/api/devops/status",
            lambda r: r.fulfill(
                json={
                    "requests": 41,
                    "errors": 1,
                    "meanMs": 24,
                    "share": False,
                    "providers": {"openai": model, "glm": model},
                }
            ),
        )
        p.route(
            "**/api/devops/ask",
            lambda r: r.fulfill(
                json={"model": "glm-test", "text": "Checked, no action taken"}
            ),
        )
        expect(p.locator(".opsLaunch")).to_have_count(0)
        self.click("Application menu")
        p.get_by_role("menuitem", name="Operations console", exact=True).click()
        expect(p.locator(".opsMetric")).to_have_count(3)
        self.click("Check gateway health")
        self.click("Ask")
        expect(p.locator(".opsReport")).to_contain_text("41")
        self.click("GLM")
        p.locator(".opsConsole input").fill("session-test-only")
        p.locator(".opsCompose textarea").fill("Check release")
        with p.expect_request("**/api/devops/ask") as req:
            self.click("Ask")
        self.assertEqual(req.value.post_data_json["provider"], "glm")
        self.assertNotIn("session-test-only", req.value.post_data)
        expect(p.locator(".opsReport")).to_contain_text("Checked, no action taken")
        self.click("Close")
        self.assertNotIn(
            "session-test-only", p.evaluate("JSON.stringify(localStorage)")
        )
