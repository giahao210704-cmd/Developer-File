"""Exercise deployment controls without Docker, credentials, or network access."""

import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch, call

spec = importlib.util.spec_from_file_location(
    "rainbow", Path(__file__).resolve().parents[1] / "fusion-agent-mvp/ops/rainbow.py"
)
rainbow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rainbow)


class RainbowTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.ids = dict(blue="1" * 12, green="2" * 12, violet="3" * 12)
        self.before = rainbow.plan(self.ids, [50, 30, 20])
        self.after = rainbow.plan(self.ids, [0, 0, 100])
        rainbow.publish_config(self.root, rainbow.render(self.before))

    def run_operator(self, *args):
        with patch.dict(os.environ, RAINBOW_DIR=str(self.root)), patch.object(
            sys, "argv", ["rainbow.py", *args]
        ), patch.object(rainbow, "change") as change, patch("builtins.print"):
            rainbow.main()
            return change.call_args.args[2]

    def test_reject_invalid_inputs(self):
        for weights in (
            [0, 100],
            [55, 45, 1],
            [-1, 50, 51],
            [True, 99, 0],
            [0.5, 99.5, 0],
        ):
            with self.assertRaises(ValueError):
                rainbow.plan(self.ids, weights)
        for bad in ("invalid;", "2" * 12, "f" * 11):
            with self.assertRaises(ValueError):
                rainbow.plan(dict(self.ids, blue=bad), [100, 0, 0])
        with self.assertRaises(ValueError):
            rainbow.plan(self.ids, [0, 100, 0], ["blue"])

    def test_promotion_retains_sessions_rollback_forces_safe_release(self):
        self.assertEqual(self.run_operator("promote", "violet"), self.after)
        self.assertIn("blue." + self.ids["blue"], rainbow.render(self.after))
        safe = self.run_operator("rollback", "blue")
        self.assertEqual(safe, rainbow.plan(self.ids, [100, 0, 0], ["blue"]))
        self.assertNotIn("violet." + self.ids["violet"], rainbow.render(safe))
        rainbow.publish_config(self.root, rainbow.render(safe))
        split = self.run_operator("split", "90", "0", "10")
        self.assertFalse(split["green"]["pinned"])

    def test_replacement_requires_retirement(self):
        with self.assertRaises(ValueError):
            self.run_operator("retire", "blue")
        rainbow.publish_config(self.root, rainbow.render(self.after))
        with self.assertRaises(ValueError):
            self.run_operator("replace", "blue", "other")
        retired = self.run_operator("retire", "blue")
        self.assertFalse(retired["blue"]["pinned"])
        self.assertTrue(retired["green"]["pinned"])
        rainbow.publish_config(self.root, rainbow.render(retired))
        with patch.object(rainbow, "stage", return_value="a" * 12):
            new = self.run_operator("replace", "blue", "other")
        self.assertEqual(new["blue"], dict(revision="a" * 12, pinned=True, weight=0))

    def test_stage_and_detect_mutation(self):
        build = self.root / "dist"
        for page in rainbow.PAGES:
            folder = build / page[1:]
            folder.mkdir(parents=True, exist_ok=True)
            (folder / "index.html").write_text("AI Agent Studio")
        (build / "fusion.webmanifest").write_text('{"start_url":"/systems/"}')
        first = rainbow.stage(self.root, build)
        self.assertEqual((self.root / "sites" / first / "fusion.webmanifest").read_bytes(),
                         (build / "fusion.webmanifest").read_bytes())
        self.assertEqual(first, rainbow.stage(self.root, build))
        folder = self.root / "sites" / first
        self.assertEqual(folder.stat().st_mode & 0o777, 0o755)
        self.assertEqual((folder / "index.html").stat().st_mode & 0o777, 0o444)
        (build / "index.html").write_text("AI Agent Studio update")
        self.assertNotEqual(first, rainbow.stage(self.root, build))
        self.assertEqual((folder / "index.html").read_text(), "AI Agent Studio")
        (folder / "extra.txt").write_text("unexpected change")
        self.assertNotEqual(first, rainbow.inspect_site(folder)[0])

    def test_forbidden_build_inputs(self):
        for name in (".env", "secret.pem", "wallet.sso", "db.sqlite3", "extra.webmanifest", "link.js"):
            build = self.root / ("build-" + name)
            build.mkdir()
            if name == "link.js":
                (build / name).symlink_to(self.root / "routes.conf")
            else:
                (build / name).write_text("fixture")
            with self.assertRaisesRegex(ValueError, "symlink|static dist"):
                rainbow.stage(self.root, build)

    def test_failed_preflight_never_swaps(self):
        with patch.object(
            rainbow, "fetch", return_value=({}, b'{"tracks":{}}')
        ), patch.object(rainbow, "reload_edge") as reload:
            with self.assertRaisesRegex(ValueError, "differs"):
                rainbow.change(self.root, self.before, self.after)
            reload.assert_not_called()
        self.assertEqual(
            (self.root / "routes.conf").read_text(), rainbow.render(self.before)
        )

    def test_failed_acceptance_restores_previous_config(self):
        with patch.object(rainbow, "preflight"), patch.object(
            rainbow, "reload_edge"
        ) as reload, patch.object(rainbow, "wait_for_policy") as wait, patch.object(
            rainbow, "check", side_effect=ValueError("unhealthy")
        ):
            with self.assertRaisesRegex(ValueError, "unhealthy"):
                rainbow.change(self.root, self.before, self.after)
            self.assertEqual(reload.call_count, 2)
            self.assertEqual(wait.call_args_list, [call(self.after), call(self.before)])
        self.assertEqual(
            (self.root / "routes.conf").read_text(), rainbow.render(self.before)
        )
        self.assertFalse((self.root / "changes.jsonl").exists())

    def test_success_recorded(self):
        with patch.object(rainbow, "preflight"), patch.object(
            rainbow, "reload_edge"
        ), patch.object(rainbow, "wait_for_policy"), patch.object(rainbow, "check"):
            rainbow.change(self.root, self.before, self.after)
        entry = json.loads((self.root / "changes.jsonl").read_text())
        self.assertEqual(entry["before"], self.before)
        self.assertEqual(entry["after"], self.after)
