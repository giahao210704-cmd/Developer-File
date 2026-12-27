import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from unittest.mock import patch
from contextlib import ExitStack

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "fusion-agent-mvp/ops"))
import rolling
import linux_metrics as metrics

sys.path.pop(0)


class LinuxDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(TemporaryDirectory()))
        self.tracks = rolling.edge.plan(
            dict(blue="0" * 12, green="1" * 12, violet="2" * 12), [0, 20, 80]
        )

    def test_cgroup_v2_quota_and_memory(self):
        root = self.root
        metrics.write_json(root, "machine", dict(cores=8))
        for name, value in {
            "cpu.stat": "usage_usec 2000000",
            "cpu.max": "200000 100000",
            "memory.current": "1024",
            "memory.max": "2048",
            "memory.stat": "inactive_file 256",
        }.items():
            (root / name).write_text(value)
        with patch.object(metrics.time, "monotonic", return_value=11):
            data, _ = metrics.sample(root, root, (10, 1000000))
        self.assertEqual(data["cpu"], {"cores": 2, "percent": 50})
        self.assertEqual(data["memory"], {"used": 768, "total": 2048})
        self.assertGreater(data["disk"]["total"], 0)

    def simulated(self):
        for obj, name in [
            (rolling.edge, "preflight"),
            (rolling.edge, "check"),
            (rolling, "probe"),
            (rolling, "route"),
        ]:
            self.stack.enter_context(patch.object(obj, name))
        self.stack.enter_context(
            patch.object(rolling, "current", return_value=("node:old", "old"))
        )
        self.stack.enter_context(patch.object(rolling, "image_id", return_value="new"))
        return self.stack.enter_context(patch.object(rolling, "replace"))

    def test_rolls_lowest_traffic_first(self):
        change = self.simulated()
        rolling.rollout(self.root, self.tracks, "node:new")
        self.assertEqual(
            [c.args[0] for c in change.call_args_list], ["blue", "green", "violet"]
        )
        self.assertEqual(
            json.loads((self.root / "rolling.json").read_text())["phase"], "complete"
        )

    def test_restore_failed_gateway_then_previous_gateways(self):
        change = self.simulated()
        change.side_effect = [None, RuntimeError("not ready"), None, None]
        with self.assertRaises(RuntimeError):
            rolling.rollout(self.root, self.tracks, "node:new")
        self.assertEqual(
            [c.args[:2] for c in change.call_args_list],
            [
                ("blue", "node:new"),
                ("green", "node:new"),
                ("green", "node:old"),
                ("blue", "node:old"),
            ],
        )
        self.assertEqual(
            json.loads((self.root / "rolling.json").read_text())["phase"], "restored"
        )

    def test_refuse_unsafe_image_and_unresolved_drain(self):
        change = self.simulated()
        for tag in ["test:latest", "--help", "node", "\n"]:
            with self.assertRaises(ValueError):
                rolling.rollout(self.root, self.tracks, tag)
        (self.root / "drain-active.conf").touch()
        with self.assertRaises(ValueError):
            rolling.rollout(self.root, self.tracks, "node:new")
        change.assert_not_called()
