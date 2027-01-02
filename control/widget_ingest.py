"""Trusted ETL entry point. Validate an entire batch and reject stale revisions atomically."""

import argparse
import json
import os
import re
from pathlib import Path

from .enterprise import write
from .workspace_events import publish
from .pillars import records, FIXTURE
from .storage import RunStore, Conflict
from .widgets import REGISTRY, audit, validate_points


def prepare(batch):
    if not isinstance(batch, list) or not 1 <= len(batch) <= 1000:
        raise ValueError("Expected 1–1000 snapshots")
    seen = set()
    items = []
    for row in batch:
        if not isinstance(row, dict) or set(row) - {"validUntil"} != {
            "ownerId",
            "site",
            "widgetId",
            "recordId",
            "revision",
            "version",
            "unit",
            "points",
        }:
            raise ValueError("Invalid binding")
        owner, site, wid, rid, rev = (
            row[k] for k in ("ownerId", "site", "widgetId", "recordId", "revision")
        )
        if not isinstance(wid, str) or wid not in REGISTRY:
            raise ValueError("Unknown widget")
        group, w = REGISTRY[wid]
        domain = group["domain"]
        if (
            not isinstance(owner, str)
            or not re.fullmatch("[a-f0-9]{64}", owner)
            or type(site) != int
            or not 0 <= site < (len(FIXTURE["sites"]) if domain == "scm" else 1)
            or not isinstance(rid, str)
            or not any(r["id"] == rid for r in records(domain, site))
            or type(rev) != int
            or not 1 <= rev < 2**53
            or row["version"] != w["version"]
            or row["unit"] != w["config"]["unit"]
            or (owner, site, wid, rid) in seen
        ):
            raise ValueError("Unexpected owner, record, revision, version or unit")
        seen.add((owner, site, wid, rid))
        points = validate_points(wid, row["points"])
        if any(p.get("recordId", rid) != rid for p in points):
            raise ValueError("Cross-record snapshot")
        if wid == "scm.inventory.stock_level" and (
            len(points) != 1
            or any(type(points[0].get(k)) is not int or points[0][k] < 0 for k in ("value", "baseline"))
        ):
            raise ValueError("Expected one stock count and threshold")
        payload = dict(points=points, version=w["version"], unit=row["unit"])
        if "validUntil" in row:
            if type(row["validUntil"]) is not int or not 0 < row["validUntil"] <= 253402300799:
                raise ValueError("Expected expiry in Unix seconds")
            payload["validUntil"] = row["validUntil"]
        body = json.dumps(
            payload,
            allow_nan=False,
            ensure_ascii=False,
        )
        items.append(dict(own=owner, p=domain, s=site, wid=wid, r=rid, rev=rev, body=body))
    return items


def ingest(store, batch):
    items = prepare(batch)
    with store.transaction() as cur:
        for params in items:
            where = "owner_id=:own AND pillar=:p AND site_no=:s AND widget_id=:wid AND record_id=:r"
            key = {k: params[k] for k in ("own", "p", "s", "wid", "r")}
            cur.execute("SELECT revision FROM studio_widget_fact WHERE " + where, key)
            current = cur.fetchone()
            if current:
                write(
                    cur,
                    "UPDATE studio_widget_fact SET payload=:body,revision=:rev WHERE "
                    + where
                    + " AND revision<:rev",
                    params,
                )
                if cur.rowcount != 1:
                    raise Conflict("Stale snapshot")
            else:
                write(
                    cur, "INSERT INTO studio_widget_fact VALUES (:own,:p,:s,:wid,:r,:rev,:body)", params
                )
            audit(cur, params["own"], params["p"], params["s"], params["wid"], "ingest")
        for scope in sorted({(i["own"], i["p"], i["s"], i["r"]) for i in items}):
            publish(cur, *scope[:3], "import", scope[3])
    return len(items)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batch", type=Path)
    parser.add_argument(
        "--apply", action="store_true", help="Commit validated snapshots to the configured store"
    )
    args = parser.parse_args()
    if args.batch.stat().st_size > 16 * 1024 * 1024:
        parser.error("Batch exceeds 16 MiB")
    batch = json.loads(args.batch.read_text(encoding="utf8"))
    print(f"Validated {len(prepare(batch))} widget snapshots")
    if args.apply:
        count = ingest(RunStore(os.getenv("WORKFLOW_DB", "studio-runs.sqlite3")), batch)
        print(f"Committed {count} widget snapshots")
