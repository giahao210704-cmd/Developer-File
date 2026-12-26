"""Read-only ADB preflight. Never print connection identifiers or customer data."""

import os
import sys

import oracledb

from .retail_feed import use_feed
from .storage import ADB_SETTINGS, adb_connect, check_schema


def main():
    missing = [key for key in ADB_SETTINGS if not os.getenv(key)]
    if missing:
        print("Missing settings: " + ", ".join(missing), file=sys.stderr)
        return 2
    stage = "mTLS connection"
    try:
        with adb_connect() as db, db.cursor() as cursor:
            stage = "workflow table access and workspace schema check"
            check_schema(cursor)
    except (oracledb.Error, RuntimeError, OSError, ValueError):
        print(f"ADB preflight failed during {stage}.", file=sys.stderr)
        return 1
    print("ADB mTLS and workspace tables are readable. Writes were not tested.")
    return 0


def deployment_check():
    """Fail closed when an ADB deployment has incomplete settings."""
    mode = os.getenv("WORKFLOW_STORE", "sqlite")
    try:
        protected = use_feed() or os.getenv("RETAIL_LLM", "local") != "local"
    except RuntimeError:
        return 2
    if protected and not os.getenv("STUDIO_PROXY_SECRET"):
        print("Retail deployment requires STUDIO_PROXY_SECRET.", file=sys.stderr)
        return 2
    if mode == "sqlite" and not any(os.getenv(k) for k in ADB_SETTINGS):
        return 0
    if mode != "adb":
        print("ADB settings require WORKFLOW_STORE=adb.", file=sys.stderr)
        return 2
    if not os.getenv("STUDIO_PROXY_SECRET"):
        print("ADB deployment requires STUDIO_PROXY_SECRET.", file=sys.stderr)
        return 2
    return main()


if __name__ == "__main__":
    raise SystemExit(main())
