"""Single business unit per deployment. Only the server assigns actor and role."""

import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from .connectors import load_gateway
from .engine import DEFINITION, DataError, calculate, demo, label, number


class Conflict(Exception):
    pass


def snapshot():
    filename = os.getenv("ALLOCATION_SNAPSHOT")
    gateway = os.getenv("ALLOCATION_GATEWAY")
    if gateway:
        if filename:
            raise DataError("Select either a file or gateway snapshot.")
        return load_gateway(
            gateway, os.getenv("ALLOCATION_SNAPSHOT_ID"), os.getenv("ALLOCATION_TOKEN_FILE")
        )
    if not filename:
        return demo(), "Demo data"
    try:
        item = json.loads(Path(filename).read_text())
        if item["businessUnit"] != DEFINITION["businessUnit"]:
            raise DataError("Snapshot outside this business unit.")
        if not isinstance(item["data"], dict):
            raise DataError("Expected a data object.")
        return item["data"], label(item["snapshotId"], "snapshot ID")
    except (KeyError, TypeError, OSError, json.JSONDecodeError) as exc:
        raise DataError("Snapshot unavailable. Check the configured data source.") from exc


class PlanningService:
    def __init__(self, db, role="admin", actor="DEV Admin", loader=snapshot):
        self.path = db
        self.role = role
        self.actor = label(actor, "actor")
        self.loader = loader
        self.permissions = DEFINITION["governance"]["roles"][role]
        with closing(sqlite3.connect(db)) as conn, conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS events(
                revision INTEGER PRIMARY KEY, time TEXT, status TEXT, actor TEXT,
                reason TEXT, source TEXT, plan TEXT)""")

    def _append(self, conn, status, reason, source, plan):
        conn.execute(
            "INSERT INTO events(time,status,actor,reason,source,plan) VALUES(?,?,?,?,?,?)",
            (
                datetime.now(timezone.utc).isoformat(timespec="seconds"),
                status,
                self.actor,
                reason,
                source,
                json.dumps(plan),
            ),
        )

    def execute(self, command=None):
        if command is not None and not isinstance(command, dict):
            raise DataError("Invalid request.")
        action = "read" if command is None else command.get("action")
        if action not in self.permissions or action == "export":
            raise PermissionError("Action unavailable for this role.")
        with closing(sqlite3.connect(self.path, timeout=10)) as conn, conn:
            conn.row_factory = sqlite3.Row
            conn.execute("BEGIN IMMEDIATE")
            current = conn.execute("SELECT * FROM events ORDER BY revision DESC LIMIT 1").fetchone()
            if not current:
                if action != "read":
                    raise Conflict("Load the initial plan before making changes.")
                data, source = self.loader()
                self._append(conn, "Pending review", "Initial scenario", source, calculate(data))
            elif action != "read":
                if (
                    type(command.get("revision")) is not int
                    or current["revision"] != command["revision"]
                ):
                    raise Conflict("This plan changed. Refresh before continuing.")
                if action == "recalculate":
                    data, source = self.loader()
                    supply = number(command.get("available"), "Supply")
                    self._append(
                        conn, "Pending review", "Recalculated", source, calculate(data, supply)
                    )
                else:
                    plan = json.loads(current["plan"])
                    if current["status"] != "Pending review":
                        raise Conflict("Decision already recorded. Calculate a new scenario.")
                    if action == "approve" and plan["warnings"]:
                        raise DataError("Review blocked by missing data or unmet constraints.")
                    reason = label(command.get("reason"), "decision note")
                    self._append(
                        conn,
                        "Approved" if action == "approve" else "Rejected",
                        reason,
                        current["source"],
                        plan,
                    )
            history = []
            for event in conn.execute("SELECT * FROM events ORDER BY revision DESC LIMIT 100"):
                record = dict(event)
                saved = json.loads(record.pop("plan"))
                if not history:
                    result = saved
                history.append(
                    {
                        **record,
                        "available": saved["available"],
                        "allocated": saved["allocated"],
                        "gap": saved["gap"],
                        "risk": saved["risk"],
                    }
                )
            return {
                **result,
                **history[0],
                "history": history,
                "definition": DEFINITION,
                "permissions": self.permissions,
                "role": self.role,
            }
