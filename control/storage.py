"""Session-owned workflow snapshots. A failed ADB connection never switches to SQLite."""

import json
import os
import re
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

from .engine import advance, begin
from .retail_feed import NETWORK, SOURCES, read_feed, use_feed


class Conflict(Exception):
    pass


def adb_connect(pool_max=0):
    import oracledb

    if any(not os.getenv(key) for key in ADB_SETTINGS):
        raise RuntimeError("Incomplete ADB connection settings.")
    directory = os.environ["ADB_WALLET_DIR"]
    if not all(
        (Path(directory) / name).is_file() for name in ("tnsnames.ora", "ewallet.pem")
    ):
        raise RuntimeError("Incomplete ADB mTLS wallet.")
    alias = os.environ["ADB_DSN"]
    if not re.fullmatch(r"[a-zA-Z0-9_.-]+", alias):
        raise RuntimeError("ADB_DSN must be a local TNS alias.")
    params = (oracledb.PoolParams if pool_max else oracledb.ConnectParams)(config_dir=directory)
    params.parse_connect_string(alias)
    protocols = params.protocol
    if isinstance(protocols, str):
        protocols = [protocols]
    if not protocols or any(protocol != "tcps" for protocol in protocols):
        raise RuntimeError("All ADB addresses must use TCPS.")
    # Set these after resolving the wallet alias so its retry and DN settings
    # cannot weaken verification or stall the workflow when the network is down.
    params.set(
        wallet_location=directory,
        wallet_password=os.environ["ADB_WALLET_PASSWORD"],
        ssl_server_dn_match=True,
        tcp_connect_timeout=8,
        retry_count=0,
    )
    if pool_max:
        if not 1 <= pool_max <= 8:
            raise RuntimeError("Invalid pool limit")
        return oracledb.create_pool(
            user=os.environ["ADB_USER"], password=os.environ["ADB_PASSWORD"],
            params=params, min=0, max=pool_max, increment=1, timeout=60,
            getmode=oracledb.POOL_GETMODE_TIMEDWAIT, wait_timeout=5000,
            max_lifetime_session=1800, stmtcachesize=30,
        )
    return oracledb.connect(
        user=os.environ["ADB_USER"],
        password=os.environ["ADB_PASSWORD"],
        params=params,
    )


ADB_SETTINGS = (
    "ADB_DSN",
    "ADB_USER",
    "ADB_PASSWORD",
    "ADB_WALLET_DIR",
    "ADB_WALLET_PASSWORD",
)


RETAIL_SELECT = "SELECT district,city,revenue_bn,stock_risk,readiness,fulfilment FROM studio_retail_sample"


def check_schema(cursor):
    """Check core relations before installing optional extensions."""
    cursor.execute(
        "SELECT run_id,owner_id,revision,payload,updated_at "
        "FROM studio_workflow_run WHERE 1=0"
    )
    cursor.execute(
        "SELECT snapshot_id,owner_id,app_id,title,payload,created_at FROM studio_application WHERE 1=0"
    )
    if use_feed():
        read_feed(cursor, NETWORK)
    else:
        cursor.execute(RETAIL_SELECT + " WHERE 1=0")


class RunStore:
    def __init__(self, path=None):
        self.backend = os.environ.get("WORKFLOW_STORE", "sqlite")
        if self.backend not in ("sqlite", "adb"):
            raise ValueError("Unknown workflow store.")
        self.lock = threading.RLock()
        self.pool = None
        if self.backend == "adb" and os.getenv("STUDIO_ADB_POOL_MAX"):
            self.pool = adb_connect(int(os.environ["STUDIO_ADB_POOL_MAX"]))
        if self.backend == "sqlite":
            if path and str(path) != ":memory:":
                # Create new workspaces privately without changing existing operator ACLs.
                try:
                    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                except FileExistsError:
                    pass
                else:
                    os.close(fd)
            self.db = sqlite3.connect(path or ":memory:", check_same_thread=False)
            self.db.execute("PRAGMA foreign_keys=ON")
            from . import enterprise
            enterprise.migrate(self.db.cursor(),False)
            self.db.execute(
                "CREATE TABLE IF NOT EXISTS studio_workflow_run (run_id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL, updated_at DEFAULT CURRENT_TIMESTAMP)"
            )

            self.db.execute(
                "CREATE TABLE IF NOT EXISTS studio_application (snapshot_id TEXT PRIMARY KEY,"
                "owner_id TEXT NOT NULL,app_id TEXT NOT NULL,title TEXT NOT NULL,payload TEXT NOT NULL,"
                "created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))"
            )
            self.db.execute(
                "CREATE INDEX IF NOT EXISTS studio_app_owner ON studio_application(owner_id,created_at,snapshot_id)"
            )

            self.db.execute(
                "CREATE TABLE IF NOT EXISTS studio_chat_memory (owner_id TEXT NOT NULL,"
                "scope_id TEXT NOT NULL, payload TEXT NOT NULL, expires_at INTEGER NOT NULL,"
                "revision INTEGER NOT NULL, PRIMARY KEY(owner_id,scope_id))"
            )
            self.db.execute(
                "CREATE INDEX IF NOT EXISTS studio_chat_ttl ON studio_chat_memory(expires_at)"
            )
            self.db.execute(
                "CREATE TABLE IF NOT EXISTS studio_business_run (owner_id TEXT NOT NULL,"
                "run_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL,"
                "PRIMARY KEY(owner_id,run_id))"
            )
            self.db.execute(
                "CREATE TABLE IF NOT EXISTS studio_business_state (owner_id TEXT NOT NULL,"
                "scope_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL,"
                "PRIMARY KEY(owner_id,scope_id))"
            )
            # Share the same synthetic dataset between DEV and the ADB migration.
            with self.db:
                self.db.execute(
                    "CREATE TABLE IF NOT EXISTS studio_retail_sample (district TEXT PRIMARY KEY,city TEXT,revenue_bn REAL,stock_risk INTEGER,readiness INTEGER,fulfilment INTEGER)"
                )
                for sql in (
                    Path(__file__)
                    .with_name("schema.sql")
                    .read_text(encoding="utf8")
                    .splitlines()
                ):
                    if sql.startswith("INSERT INTO STUDIO_RETAIL_SAMPLE "):
                        self.db.execute(
                            sql.replace("INSERT INTO", "INSERT OR IGNORE INTO", 1)
                        )

    def retail(self, source):
        if source not in SOURCES:
            raise ValueError("Unknown retail source.")
        with self.transaction() as cur:
            if use_feed():
                return {"storage": self.backend, **read_feed(cur, source)}
            cur.execute(
                RETAIL_SELECT
                + " WHERE (:region='Vietnam retail network' OR city=:region) ORDER BY revenue_bn DESC",
                {"region": source},
            )
            data = cur.fetchmany(101)
        if not 0 < len(data) <= 100:
            raise RuntimeError("Synthetic retail data unavailable.")
        return {"storage": self.backend, "rows": data}

    @contextmanager
    def transaction(self):
        if self.backend == "adb":
            with (self.pool.acquire() if self.pool else adb_connect()) as db, db.cursor() as cur:
                yield cur
                db.commit()
        else:
            with self.lock, self.db:
                yield self.db.cursor()

    def check(self):
        with self.transaction() as cursor:
            check_schema(cursor)
        return {"storage": self.backend, "readable": True}

    def save(self, owner, body):
        with self.transaction() as cur:
            params = {"owner": owner, "rid": body.get("id")}
            if params["rid"]:
                cur.execute(
                    "SELECT payload FROM studio_workflow_run WHERE owner_id=:owner AND run_id=:rid",
                    params,
                )
                row = cur.fetchone()
                if not row:
                    raise PermissionError()
                run = json.loads(row[0].read() if hasattr(row[0], "read") else row[0])
                if run["revision"] != body.get("revision"):
                    raise Conflict()
            else:
                run = begin(
                    body["graph"],
                    body["question"],
                    body.get("locale", "en-US"),
                    body.get("history"),
                )
            start = run["revision"]
            advance(run, body["command"])
            params.update(
                rid=run["id"],
                rev=run["revision"],
                payload=json.dumps(run, ensure_ascii=False),
            )
            if self.backend == "adb":
                import oracledb

                cur.setinputsizes(payload=oracledb.DB_TYPE_CLOB)
            if start == 0:
                cur.execute(
                    "INSERT INTO studio_workflow_run (run_id,owner_id,revision,payload) VALUES (:rid,:owner,:rev,:payload)",
                    params,
                )
            else:
                cur.execute(
                    "UPDATE studio_workflow_run SET revision=:rev,payload=:payload,updated_at=CURRENT_TIMESTAMP WHERE run_id=:rid AND owner_id=:owner AND revision=:prev",
                    dict(params, prev=start),
                )
                if cur.rowcount != 1:
                    raise Conflict()
        return self.view(run)

    def view(self, run):
        return dict(run, storage=self.backend)

    def team_metrics(self):
        # This store contains only Payables simulations. Never expose user inputs or row data.
        with self.transaction() as cur:
            cur.execute("SELECT COUNT(*), MAX(updated_at) FROM studio_workflow_run")
            count, updated = cur.fetchone()
            return {"total": int(count), "updated": str(updated) if updated else None}

    def latest(self, owner):
        with self.transaction() as cur:
            suffix = (
                " FETCH FIRST 12 ROWS ONLY" if self.backend == "adb" else " LIMIT 12"
            )
            cur.execute(
                "SELECT payload FROM studio_workflow_run WHERE owner_id=:owner ORDER BY updated_at DESC"
                + suffix,
                {"owner": owner},
            )
            return [
                self.view(json.loads(p.read() if hasattr(p, "read") else p))
                for (p,) in cur.fetchall()
            ]
