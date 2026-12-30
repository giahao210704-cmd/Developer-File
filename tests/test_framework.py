import json
import unittest
from pathlib import Path

from control.applications import validate


class FrameworkValidation(unittest.TestCase):
    def setUp(self):
        self.app = json.loads(Path("reports/Fusion-Retail-Manifest.json").read_text())[
            "app"
        ]
        self.slot = self.app["widgets"][0]
        self.slot.update(
            orchestration="Supervisor Team",
            actionId="followup",
            outreach={"mode": "App-defined", "messageId": self.app["comms"][0]["id"]},
        )
        steps = ["Trigger", "Preserve", "Navigate", "Approval", "Command", "Refresh"]
        self.nodes = [
            {"id": str(i), "type": kind, "role": "COO", "command": "Prepare brief"}
            for i, kind in enumerate(steps)
        ]
        self.edges = [
            {"source": str(i), "target": str(i + 1)} for i in range(len(steps) - 1)
        ]
        self.app["actions"] = [
            {"id": "followup", "nodes": self.nodes, "edges": self.edges}
        ]

    def test_saved_workflow_uses_connections_and_both_outreach_modes(self):
        self.nodes.reverse()
        validate(self.app)
        for channel in ("Email", "Text", "PowerPoint", "PDF"):
            self.slot.update(outreach={"mode": "Agent-generated", "channel": channel})
            validate(self.app)

    def test_workspace_panels_bind_widget_ids_in_one_system(self):
        first, second = [w["id"] for w in self.app["widgets"][:2]]
        self.app["business"] = "scm"
        self.app["businessPanels"] = {"domain": "scm", "ids": [first, None, second]}
        self.app["widgets"].reverse()
        validate(self.app)
        for domain, ids in [
            ("erp", [first]), ("scm", [first, first]), ("scm", ["missing"]),
        ]:
            self.app["businessPanels"] = {"domain": domain, "ids": ids}
            with self.subTest(domain=domain, ids=ids), self.assertRaises(ValueError):
                validate(self.app)

    def test_business_layer_agent_and_analysis_are_bound(self):
        self.app["business"] = "scm"
        self.slot.update(agent="Inventory", layerId="inventory", pattern="parallel")
        validate(self.app)
        for name, value in [("layerId", "payroll"), ("agent", "Sales"),
                            ("pattern", "automatic"), ("table", {"name":"other"})]:
            before = self.slot.copy()
            self.slot[name] = value
            with self.subTest(field=name), self.assertRaises(ValueError):
                validate(self.app)
            self.slot.clear()
            self.slot.update(before)

    def test_invalid_slot_binding(self):
        for field, value in (
            ("actionId", "missing"),
            ("orchestration", "Automatic"),
            ("outreach", {"mode": "Agent-generated", "channel": "Webhook"}),
            ("outreach", {"mode": "App-defined", "messageId": "missing"}),
        ):
            original = self.slot[field]
            self.slot[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate(self.app)
            self.slot[field] = original
        self.app["comms"][0]["applicable"] = ["Workforce"]
        with self.assertRaises(ValueError):
            validate(self.app)

    def test_approval_is_single_use_and_navigation_is_internal(self):
        for i, field, value in [
            (1, "type", "Agent"),
            (2, "destination", "https://example.org"),
            (3, "type", "Refresh"),
            (4, "command", "Webhook"),
            (5, "type", "Command"),
        ]:
            previous = self.nodes[i].copy()
            self.nodes[i][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                validate(self.app)
            self.nodes[i] = previous
        self.edges[-1]["target"] = "0"
        with self.assertRaises(ValueError):
            validate(self.app)
