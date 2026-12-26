import unittest

from control.migrate import migrate
from control.storage import RunStore


class Migration(unittest.TestCase):
    def test_upgrade_is_repeatable_and_preserves_data(self):
        store = RunStore()
        self.addCleanup(store.db.close)
        with store.transaction() as cur:
            cur.execute(
                "INSERT INTO studio_workflow_run(run_id,owner_id,revision,payload) VALUES (?,?,?,?)",
                ("run", "owner", 1, "{}"),
            )
        migrate(store)
        migrate(store)
        with store.transaction() as cur:
            cur.execute("SELECT run_id FROM studio_workflow_run")
            self.assertEqual(cur.fetchall(), [("run",)])
            cur.execute("PRAGMA index_list('studio_workflow_run')")
            self.assertIn("studio_run_app_rev", [row[1] for row in cur.fetchall()])
