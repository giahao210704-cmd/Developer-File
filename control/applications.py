"""Private, immutable application definitions. Loading a revision never executes it."""

import json
import re
import secrets
from urllib.parse import parse_qs, urlsplit

import oracledb

PATH = "/api/fusion/applications"
MAX_SIZE = 2_000_000
FIELDS = {
    "id",
    "name",
    "code",
    "description",
    "domain",
    "source",
    "summary",
    "columns",
    "refresh",
    "roles",
    "agents",
    "widgets",
    "comms",
    "nodes",
    "edges",
    "schedule",
    "documents",
    "connectors",
    "policyModel",
    "control",
    "flowId",
    "flowEdited",
    "library",
    "subtitle",
    "askEnabled",
    "askPrompt",
    "summaryFocus",
    "summaryPrompt",
    "suggest",
    "teams",
    "actions",
}


def validate(app):
    if not isinstance(app, dict) or app.keys() - FIELDS:
        raise ValueError()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", app["id"]):
        raise ValueError()
    if not re.fullmatch(r"[A-Z][A-Z0-9_]{1,59}", app["code"]):
        raise ValueError()
    if not isinstance(app["name"], str) or not 0 < len(app["name"].strip()) <= 160:
        raise ValueError()
    if not all(
        isinstance(app[k], str) for k in ("description", "domain", "source", "schedule")
    ):
        raise ValueError()
    if type(app["summary"]) is not bool or app["columns"] not in (1, 2, 3):
        raise ValueError()
    if not isinstance(app["roles"], list) or not app["roles"]:
        raise ValueError()
    for key in ("agents", "widgets", "nodes", "edges", "comms"):
        rows = app[key]
        if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
            raise ValueError()
        if len({r["id"] for r in rows}) != len(rows):
            raise ValueError()
    if len(app["agents"]) != 20 or not app["widgets"] or not app["nodes"]:
        raise ValueError()
    agents = {a["id"] for a in app["agents"] if a["roles"] and a["model"]}
    if any(
        w["agent"] not in agents or not 3 <= w["span"] <= 12 for w in app["widgets"]
    ):
        raise ValueError()
    nodes = {n["id"] for n in app["nodes"]}
    if any(e["source"] not in nodes or e["target"] not in nodes for e in app["edges"]):
        raise ValueError()


def applications(handler, owner, store):
    params = {"owner": owner}
    if handler.command == "POST":
        size = int(handler.headers.get("Content-Length", 0))
        if (
            handler.headers.get_content_type() != "application/json"
            or not 0 < size <= MAX_SIZE
        ):
            raise ValueError()
        app = json.loads(handler.rfile.read(size))
        validate(app)
        params.update(
            sid=secrets.token_hex(16),
            appid=app["id"],
            title=app["name"].strip(),
            payload=json.dumps(app, ensure_ascii=False, allow_nan=False),
        )
        with store.transaction() as cur:
            if store.backend == "adb":
                cur.setinputsizes(payload=oracledb.DB_TYPE_CLOB)
            cur.execute(
                "INSERT INTO studio_application (snapshot_id,owner_id,app_id,title,payload) "
                "VALUES (:sid,:owner,:appid,:title,:payload)",
                params,
            )
        return {"storage": store.backend, "snapshot": params["sid"]}
    query = parse_qs(urlsplit(handler.path).query)
    with store.transaction() as cur:
        if "snapshot" in query:
            sid = query["snapshot"][0]
            if not re.fullmatch("[0-9a-f]{32}", sid):
                raise ValueError()
            cur.execute(
                "SELECT payload FROM studio_application WHERE owner_id=:owner AND snapshot_id=:sid",
                dict(params, sid=sid),
            )
            row = cur.fetchone()
            if not row:
                raise PermissionError()
            return {
                "storage": store.backend,
                "app": json.loads(row[0].read() if hasattr(row[0], "read") else row[0]),
            }
        offset = int(query.get("offset", ["0"])[0])
        if not 0 <= offset <= 1000000:
            raise ValueError()
        limit = (
            " OFFSET :skip ROWS FETCH NEXT 21 ROWS ONLY"
            if store.backend == "adb"
            else " LIMIT 21 OFFSET :skip"
        )
        cur.execute(
            "SELECT snapshot_id,app_id,title,created_at FROM studio_application "
            "WHERE owner_id=:owner ORDER BY created_at DESC,snapshot_id" + limit,
            dict(params, skip=offset),
        )
        rows = cur.fetchall()
        return {
            "storage": store.backend,
            "more": len(rows) > 20,
            "versions": [
                {"snapshot": sid, "id": aid, "name": name, "created": str(created)}
                for sid, aid, name, created in rows[:20]
            ],
        }
