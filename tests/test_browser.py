"""Run after npm run build. Use ephemeral SQLite to preserve any user decisions."""

import os
import threading
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from allocation.service import PlanningService
from server import create_server


class BrowserTests(unittest.TestCase):
    def test_application(self):
        self.assertTrue(Path("dist/index.html").exists(), "Run npm run build first")
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            server = create_server(("127.0.0.1", 0), PlanningService(Path(tmp) / "plan.db"))
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            threading.Thread(target=server.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.set_default_timeout(3000)
            page.goto(f"http://127.0.0.1:{server.server_port}/allocation/")

            def click(name):
                page.get_by_role("button", name=name, exact=True).click()

            page.get_by_role("button", name="Meridian Health").click()
            self.assertIn("960 committed units", page.locator("dialog").inner_text())
            click("Close")
            self.assertEqual(page.locator("tbody tr").count(), 10)
            click("View all 12 accounts")
            self.assertEqual(page.locator("tbody tr").count(), 12)
            click("Verify next action")
            self.assertIn("3,000 units", page.get_by_role("status").inner_text())
            click("Workflow")
            page.get_by_text("Policy lookup", exact=True).click()
            self.assertIn("Reserve contractual", page.locator(".workflow-details").inner_text())
            click("Overview")
            click("Recalculate")
            page.get_by_label("Available units").fill("6000")
            page.locator("dialog .primary").click()
            page.locator(".warning").wait_for()
            click("Review plan")
            page.get_by_label("Decision note").fill("Short 440 units")
            self.assertTrue(page.locator("dialog .primary").is_disabled())
            click("Reject")
            page.get_by_text("Rejected", exact=True).wait_for()
            click("New scenario")
            click("Baseline")
            page.locator("dialog .primary").click()
            click("Review plan")
            page.get_by_label("Decision note").fill("All minimums covered")
            click("Approve plan")
            page.locator(".Approved").wait_for()
            page.reload()
            page.locator(".Approved").wait_for()
            click("Activity")
            self.assertEqual(page.locator("tbody tr").count(), 5)
            click("Overview")
            click("Export brief")
            with page.expect_download() as f:
                page.locator(".export-menu button").first.click()
            self.assertTrue(Path(f.value.path()).read_bytes().startswith(b"%PDF"))
            page.set_viewport_size({"width": 390, "height": 844})
            self.assertLessEqual(page.evaluate("document.body.scrollWidth"), 390)
            self.assertFalse(errors)
            browser.close()
