"""Validate a CSV snapshot by default. Writes need an explicit target and --apply."""

import argparse
import csv
import json
import os
import sqlite3
import sys
from pathlib import Path

import oracledb

from .retail_feed import MAX_BYTES, NETWORK, encode, parse_export, read_feed
from .storage import RunStore


def sync(store, rows):
    payload, revision = encode(rows)
    with store.transaction() as cursor:
        if store.backend == "sqlite":
            cursor.execute(
                "CREATE TABLE IF NOT EXISTS studio_retail_feed (slot INTEGER PRIMARY KEY CHECK(slot=1),revision TEXT,payload TEXT,updated_at TEXT)"
            )
            cursor.execute("INSERT OR IGNORE INTO studio_retail_feed(slot) VALUES(1)")
        cursor.execute(
            "SELECT revision FROM studio_retail_feed WHERE slot=1"
            + (" FOR UPDATE" if store.backend == "adb" else "")
        )
        current = cursor.fetchone()
        if not current:
            raise RuntimeError("Feed migration missing.")
        changed = current[0] != revision
        if changed:
            if store.backend == "adb":
                cursor.setinputsizes(payload=oracledb.DB_TYPE_CLOB)
            cursor.execute(
                "UPDATE studio_retail_feed SET revision=:revision,payload=:payload,updated_at=CURRENT_TIMESTAMP WHERE slot=1",
                {"revision": revision, "payload": payload},
            )
        if read_feed(cursor, NETWORK)["revision"] != revision:
            raise RuntimeError("Retail verification failed.")
    return changed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--target", choices=("sqlite", "adb"))
    parser.add_argument("--db", type=Path)
    args = parser.parse_args()
    if args.apply and (
        not args.target
        or args.target != os.getenv("WORKFLOW_STORE", "sqlite")
        or (args.target == "sqlite") != bool(args.db)
    ):
        parser.error("Select the configured store explicitly. Only sqlite needs --db.")
    try:
        with args.csv.open("rb") as f:
            rows = parse_export(f.read(MAX_BYTES + 1))
        status = "validated"
        if args.apply:
            store = RunStore(args.db)
            try:
                status = "updated" if sync(store, rows) else "unchanged"
            finally:
                if store.backend == "sqlite":
                    store.db.close()
        print(
            json.dumps(
                {"status": status, "districts": len(rows), "revision": encode(rows)[1]}
            )
        )
        return 0
    except (
        csv.Error,
        ValueError,
        OSError,
        oracledb.Error,
        sqlite3.Error,
        RuntimeError,
    ):
        print(
            "Retail sync failed. Check the export, access and feed migration.",
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
