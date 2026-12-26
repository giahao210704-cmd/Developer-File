"""Add a read index to an existing studio schema without replacing user data."""

import os

from control.storage import RunStore, check_schema


def migrate(store):
    with store.transaction() as cur:
        check_schema(cur)
        if store.backend == "adb":
            cur.execute(
                "SELECT 1 FROM user_indexes WHERE index_name='STUDIO_RUN_APP_REV'"
            )
            if not cur.fetchone():
                cur.execute(
                    "CREATE INDEX studio_run_app_rev ON studio_workflow_run(owner_id,revision)"
                )
        else:
            cur.execute(
                "CREATE INDEX IF NOT EXISTS studio_run_app_rev ON studio_workflow_run(owner_id,revision)"
            )


if __name__ == "__main__":
    if (
        os.getenv("WORKFLOW_STORE") == "adb"
        and os.getenv("STUDIO_ADB_MIGRATE") != "approved"
    ):
        raise SystemExit("A protected schema-owner job must approve ADB migration")
    migrate(RunStore(os.getenv("WORKFLOW_DB", "studio-runs.sqlite3")))
    print("Studio schema checked and migration 002 applied")
