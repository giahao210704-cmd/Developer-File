"""Add a read index to an existing studio schema without replacing user data."""

import os

from control.storage import RunStore, check_schema


def migrate(store):
    with store.transaction() as cur:
        check_schema(cur)
        from . import enterprise
        enterprise.migrate(cur,store.backend=="adb")
        if store.backend == "adb":
            cur.execute("SELECT 1 FROM user_tables WHERE table_name='STUDIO_BUSINESS_RUN'")
            if not cur.fetchone():
                cur.execute("""CREATE TABLE STUDIO_BUSINESS_RUN (
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  run_id VARCHAR2(36 CHAR) NOT NULL,
  revision NUMBER(12) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  PRIMARY KEY (owner_id, run_id)
)""")
            cur.execute("SELECT 1 FROM user_tables WHERE table_name='STUDIO_BUSINESS_STATE'")
            if not cur.fetchone():
                cur.execute("""CREATE TABLE STUDIO_BUSINESS_STATE (
  owner_id VARCHAR2(64 CHAR) NOT NULL,
  scope_id VARCHAR2(40 CHAR) NOT NULL,
  revision NUMBER(12) NOT NULL,
  payload CLOB NOT NULL CHECK (payload IS JSON),
  PRIMARY KEY (owner_id, scope_id)
)""")
            cur.execute("SELECT 1 FROM user_tables WHERE table_name='STUDIO_CHAT_MEMORY'")
            if not cur.fetchone():
                cur.execute(
                    "CREATE TABLE studio_chat_memory (owner_id VARCHAR2(64 CHAR) NOT NULL,"
                    "scope_id VARCHAR2(64 CHAR) NOT NULL, payload CLOB NOT NULL CHECK (payload IS JSON),"
                    "expires_at NUMBER(12) NOT NULL, revision NUMBER(12) NOT NULL,"
                    "PRIMARY KEY(owner_id,scope_id))"
                )
            cur.execute("SELECT 1 FROM user_indexes WHERE index_name='STUDIO_CHAT_TTL'")
            if not cur.fetchone():
                cur.execute("CREATE INDEX studio_chat_ttl ON studio_chat_memory(expires_at)")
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
    print("Studio schema checked and migration 003 applied")
