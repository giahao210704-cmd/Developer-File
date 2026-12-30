"""Private, immutable application definitions. Loading a revision never executes it."""

import json
import os
import re
import secrets
from urllib.parse import parse_qs, urlsplit

import oracledb

from .business_blocks import manifest
from .personas import app_access
from . import workspace, speech_jobs, pillars, area_engine

PATH = "/api/fusion/applications"
MAX_SIZE = 2_000_000
FIELDS = {
    "id",
    "name",
    "code",
    "description",
    "domain",
    "business",
    "businessPanels",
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


def validate_graph(flow):
    """Check the chain by traversing edges, independent of canvas order."""
    nodes = {node["id"]: node for node in flow["nodes"]}
    if not nodes or len(nodes) != len(flow["nodes"]):
        raise ValueError("Duplicate or missing step")
    edges = {edge["source"]: edge["target"] for edge in flow["edges"]}
    if len(edges) != len(flow["edges"]) or len(edges) != len(nodes) - 1:
        raise ValueError("Expected a single chain")
    (key,) = [key for key, node in nodes.items() if node["type"] == "Trigger"]
    preserved = approved = False
    while key is not None:
        step = nodes.pop(key, None)
        if not step:
            raise ValueError("Invalid action connection")
        kind = step["type"]
        if kind == "Preserve":
            preserved = True
            approved = False
        elif kind == "Navigate":
            if not preserved or step.get("destination", "Widget") not in (
                "Widget",
                "Priority Actions",
                "Communications",
            ):
                raise ValueError("Invalid navigation")
        elif kind == "Approval":
            if step["role"] not in ("CEO", "COO", "CFO", "Store Manager"):
                raise ValueError("Unknown reviewer")
            approved = True
        elif kind in ("Command", "API action"):
            if not approved or (kind == "Command" and not preserved):
                raise ValueError("Missing context or approval")
            if step["command"] not in (
                "Draft transfer",
                "Request staffing",
                "Prepare brief",
            ):
                raise ValueError("Unsupported command")
            approved = False
        elif kind not in ("Trigger", "Agent", "Condition", "LLM", "Refresh"):
            raise ValueError("Unsupported step")
        key = edges.get(key)
    if nodes:
        raise ValueError("Unreachable step")


def validate_framework(app):
    formats = ("Email", "Text", "PowerPoint", "PDF")
    messages = {message["id"]: message for message in app["comms"]}
    actions = app.get("actions", [])
    if not isinstance(actions, list) or len({a["id"] for a in actions}) != len(actions):
        raise ValueError("Invalid actions")
    for action in [app, *actions]:
        validate_graph(action)
    if "businessPanels" in app:
        layout = app["businessPanels"]
        if (not isinstance(layout, dict) or layout.get("domain") not in pillars.PREFIX
                or layout.get("domain") != app.get("business")):
            raise ValueError("Invalid business workspace")
        links = layout.get("ids")
        valid = {w["id"] for w in app["widgets"]}
        if not isinstance(links, list) or len(links) > 4:
            raise ValueError("Invalid section links")
        ids = [i for i in links if i is not None]
        if any(not isinstance(i, str) or i not in valid for i in ids) or len(ids) != len(set(ids)):
            raise ValueError("Invalid section reference")
    for slot in app["widgets"]:
        if "topicId" in slot:
            if not slot.get("layerId") or not app.get("business"):
                raise ValueError("Missing topic layer")
            area_engine.experts.validate(app["business"], slot["topicId"], slot["layerId"])
        if "layerId" in slot:
            area = area_engine.definition(app.get("business"), slot["layerId"])
            if slot.get("table") or slot.get("agent") != area["agent"] or slot.get("pattern","chain") not in area_engine.PATTERNS:
                raise ValueError("Invalid business layer binding")
        if slot.get("orchestration", "Workflow") not in ("Workflow", "Supervisor Team"):
            raise ValueError("Invalid orchestration")
        if "actionId" in slot and not any(a["id"] == slot["actionId"] for a in actions):
            raise ValueError("Unknown action")
        if "outreach" not in slot:
            continue
        route = slot["outreach"]
        if route["mode"] == "Agent-generated":
            if route["channel"] not in formats:
                raise ValueError("Invalid format")
        elif route["mode"] == "App-defined":
            m = messages.get(route["messageId"])
            if (
                not m
                or m["channel"] not in formats
                or (m.get("applicable") and slot["agent"] not in m["applicable"])
            ):
                raise ValueError("Invalid message binding")
        else:
            raise ValueError("Unknown outreach mode")


def validate(app):
    if not isinstance(app, dict) or app.keys() - FIELDS:
        raise ValueError()
    if "business" in app and app["business"] not in tuple(pillars.PREFIX):
        raise ValueError("Unsupported workspace")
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
    validate_framework(app)


def applications(handler, owner, store):
    query = parse_qs(urlsplit(handler.path).query)
    if "business" in query:
        return pillars.handle(handler, owner, store, query["business"][0])
    if "speech" in query:
        return speech_jobs.handle(handler, owner, query)
    if "robotics" in query:
        return workspace.robotics(handler)
    if "memory" in query:
        return workspace.memory(handler, owner, store)
    if "archive" in query:
        return workspace.archive(handler, owner, store, query["archive"][0], validate)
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
        app_access(handler.headers, app, "Update")
        blocks = manifest(app)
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
        return {"storage": store.backend, "snapshot": params["sid"], **blocks}
    volume = workspace.volume(store)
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
            app = json.loads(row[0].read() if hasattr(row[0], "read") else row[0])
            app_access(handler.headers, app, "Read")
            return {"storage": store.backend, "app": app, **manifest(app)}
        offset = int(query.get("offset", ["0"])[0])
        if not 0 <= offset <= 1000000:
            raise ValueError()
        limit = (
            " OFFSET :skip ROWS FETCH NEXT 21 ROWS ONLY"
            if store.backend == "adb"
            else " LIMIT 21 OFFSET :skip"
        )
        check_access = bool(os.getenv("STUDIO_PROXY_SECRET"))
        columns = "snapshot_id,app_id,title,created_at" + (",payload" if check_access else "")
        cur.execute(
            "SELECT " + columns + " FROM studio_application "
            "WHERE owner_id=:owner ORDER BY created_at DESC,snapshot_id" + limit,
            dict(params, skip=offset),
        )
        rows = cur.fetchall()
        versions = []
        for sid, aid, name, created, *payload in rows[:20]:
            if check_access:
                raw = payload[0]
                try:
                    app_access(handler.headers, json.loads(raw.read() if hasattr(raw, "read") else raw), "Read")
                except PermissionError:
                    continue
            versions.append({"snapshot": sid, "id": aid, "name": name, "created": str(created)})
        return {
            "storage": store.backend,
            "more": len(rows) > 20,
            "volume": volume,
            "versions": versions,
        }
