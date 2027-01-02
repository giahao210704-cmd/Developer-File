"""Small, reviewed CSV snapshots for the local business workspace.

The browser never supplies the owner, SQL, data source or executable tools.
A preview is read only. The same invariants are checked again on submission
and inside the approval transaction.
"""

import csv
import io
import json
import re
import sqlite3

from . import widgets, enterprise
from .storage import Conflict

STOCK = "scm.inventory.stock_level"
WORKFLOW = {"cx.cpq.quotations", "erp.ap.invoice_queue"}
BINDING = {"widgetId", "recordId", "site", "unit"}
COLUMNS = {"label", "value", "baseline", "status", "target", "detail"}
WHERE = " WHERE owner_id=:own AND pillar=:p AND site_no=:s AND widget_id=:wid AND record_id=:r"


def local(store, access):
    return store.backend == "sqlite" and access.scope is None and not access.machine


def permit(store, access):
    if not local(store, access) or not access.may_edit or not access.start:
        raise PermissionError()


def definition(domain, key):
    if (
        not isinstance(key, str)
        or key not in widgets.REGISTRY
        or widgets.REGISTRY[key][0]["domain"] != domain
    ):
        raise PermissionError()
    return widgets.REGISTRY[key][1]


def validate(state, domain, site, item, data):
    if not isinstance(data, dict) or set(data) != BINDING | {
        "points",
        "sourceRevision",
        "stateRevision",
    }:
        raise ValueError()
    key = data["widgetId"]
    widget = definition(domain, key)
    if key in WORKFLOW or key in widgets.projections(domain, [item], [], [], False):
        raise PermissionError()
    if (
        type(data["site"]) is not int
        or site != data["site"]
        or item["id"] != data["recordId"]
        or data["unit"] != widget["config"]["unit"]
    ):
        raise ValueError()
    if type(data["stateRevision"]) is not int or data["stateRevision"] != state.revision:
        raise Conflict()
    points = widgets.validate_points(key, data["points"])
    if not 1 <= len(points) <= 24 or len(json.dumps(data, ensure_ascii=False).encode()) > 5400:
        raise ValueError()
    seen = set()
    for point in points:
        identity = (point["label"], point.get("target"))
        if (
            identity in seen
            or set(point) - COLUMNS
            or any(
                not v.isprintable() or v != v.strip() or v.startswith(("=", "+", "-", "@"))
                for v in point.values()
                if isinstance(v, str)
            )
        ):
            raise ValueError()
        seen.add(identity)
    params = dict(own=state.bind["owner"], p=domain, s=site, r=item["id"], wid=key)
    state.cursor.execute("SELECT revision,payload FROM studio_widget_fact" + WHERE, params)
    prev = state.cursor.fetchone()
    expected = data["sourceRevision"]
    if type(expected) is not int or expected != (prev[0] if prev else 0):
        raise Conflict()
    if prev and enterprise.decode(prev[1]).get("origin") != "review":
        raise PermissionError()
    return params


def parse_number(value):
    if not re.fullmatch(r"[+-]?[0-9]{1,15}(?:\.[0-9]{1,8})?", value):
        raise ValueError()
    return float(value) if "." in value else int(value)


def preview(state, domain, site, item, data, fixture):
    key = data.get("widgetId")
    widget = definition(domain, key)
    raw = data.get("csv")
    if not isinstance(raw, str) or len(raw.encode()) > 4096 or data.get("domain", domain) != domain:
        raise ValueError()
    try:
        reader = csv.reader(io.StringIO(raw.removeprefix("\ufeff"), newline=""), strict=True)
        header = next(reader)
        if not header or len(set(header)) != len(header):
            raise ValueError()
        rows = [dict(zip(header, row, strict=True)) for row in reader]
    except (StopIteration, csv.Error) as exc:
        raise ValueError() from exc
    if key == STOCK:
        if set(header) != {"warehouse", "sku", "count"} or len(rows) != 1:
            raise ValueError()
        row = rows[0]
        if (
            row["warehouse"] != fixture["sites"][site]["code"]
            or row["sku"] != item["id"]
            or not re.fullmatch("[0-9]{1,7}", row["count"])
        ):
            raise ValueError()
        return state.change(
            domain,
            item,
            dict(
                field="stock",
                before=item["stock"],
                after=int(row["count"]),
                stateRevision=data.get("stateRevision"),
            ),
        )
    if not (BINDING | {"label", "value"} <= set(header) <= BINDING | COLUMNS):
        raise ValueError()
    binding = dict(widgetId=key, recordId=item["id"], site=site, unit=widget["config"]["unit"])
    points = []
    for row in rows:
        if any(row[col] != str(val) for col, val in binding.items()):
            raise ValueError()
        points.append(
            {
                k: parse_number(v) if k in ("value", "baseline") else v
                for k, v in row.items()
                if k in COLUMNS and v
            }
        )
    upload = dict(
        binding,
        points=points,
        sourceRevision=data.get("sourceRevision"),
        stateRevision=data.get("stateRevision"),
    )
    validate(state, domain, site, item, upload)
    return dict(kind="import", importData=upload)


def commit(state, domain, site, item, data):
    params = validate(state, domain, site, item, data)
    expected = data["sourceRevision"]
    body = dict(
        version=widgets.REGISTRY[params["wid"]][1]["version"],
        unit=data["unit"],
        points=data["points"],
        origin="review",
    )
    params.update(body=json.dumps(body, ensure_ascii=False, allow_nan=False), rev=expected + 1)
    if expected:
        state.cursor.execute(
            "UPDATE studio_widget_fact SET payload=:body,revision=:rev"
            + WHERE
            + " AND revision=:expected",
            dict(params, expected=expected),
        )
        if state.cursor.rowcount != 1:
            raise Conflict()
    else:
        try:
            state.cursor.execute(
                "INSERT INTO studio_widget_fact VALUES (:own,:p,:s,:wid,:r,:rev,:body)", params
            )
        except sqlite3.IntegrityError as exc:
            raise Conflict() from exc
    widgets.audit(state.cursor, params["own"], domain, site, params["wid"], "reviewImport")
    state.save()
