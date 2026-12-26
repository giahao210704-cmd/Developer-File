"""Stream validation milestones for the local, deterministic generator."""

import json
import re
from copy import deepcopy
from http.server import BaseHTTPRequestHandler

from control.engine import CAT, validate


def assemble(data):
    """Build the DEV workflow from the server-owned registry and bounded prompt directives."""
    if not isinstance(data, dict) or not isinstance(data.get("description"), str):
        raise TypeError("Invalid prompt")
    prompt = data["description"].strip()
    if not 1 <= len(prompt) <= 4000:
        raise ValueError("Invalid prompt")
    if "control" not in data:
        return data
    agent = next(
        (
            a
            for a in data.get("agents", [])
            if a.get("id") == "Invoice" and a.get("roles")
        ),
        None,
    )
    if not agent:
        raise ValueError("Missing Invoice agent")
    graph = deepcopy(CAT["graph"])
    if re.search(r"human approval|phê duyệt|duyệt thủ công", prompt, re.IGNORECASE):
        approval = dict(
            graph["nodes"][0],
            id="review",
            kind="Human Approval",
            title="Review inquiry",
            setting="",
            x=-25.5,
            y=510,
        )
        for n in graph["nodes"]:
            if n["id"] in ("lookup", "format", "done"):
                n["y"] += 102
        next(e for e in graph["links"] if e["target"] == "lookup")["target"] = "review"
        graph["links"].append({"source": "review", "target": "lookup", "port": "next"})
        graph["nodes"].insert(7, approval)
    data["control"] = graph
    data["name"] = "Payables · Invoice Inquiry"
    data["code"] = "PAYABLES_INVOICE_INQUIRY"
    data["domain"] = "ERP"
    data["nodes"][1].update(agent="Invoice", title="Review payables")
    data["nodes"][1].pop("inputWidget", None)
    data["widgets"] = [
        dict(
            data["widgets"][0],
            title="Payables overview",
            agent="Invoice",
            binding="Financial",
            kind="Insight Card",
            span=12,
        )
    ]
    data["widgets"][0].pop("table", None)
    data["askPrompt"] = "Ask Oracle · Choose Payables Agent"
    return data


def milestones(app):
    yield (
        isinstance(app, dict)
        and isinstance(app.get("description"), str)
        and bool(app["description"].strip())
    )
    yield bool(app.get("domain") and app.get("source"))
    agents = {a["id"] for a in app["agents"] if a["model"] and a["roles"]}
    yield bool(agents) and all(w["agent"] in agents for w in app["widgets"])
    yield bool(app["widgets"]) and all(
        w["kind"] and 3 <= w["span"] <= 12 for w in app["widgets"]
    )
    yield all(c["channel"] and c["recipients"] for c in app["comms"])
    nodes = app["nodes"]
    yield [n["type"] for n in nodes] == [
        "Trigger",
        "Agent",
        "Condition",
        "Approval",
        "API action",
    ]
    yield len(app["edges"]) == 4 and all(
        e["source"] == nodes[i]["id"] and e["target"] == nodes[i + 1]["id"]
        for i, e in enumerate(app["edges"])
    )
    if "control" in app:
        validate(app["control"])
    yield bool(app["roles"]) and len(agents) == 20


class Generation(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            length = int(self.headers.get("content-length", 0))
            if (
                self.headers.get_content_type() != "application/json"
                or not 0 < length <= 256000
            ):
                return self.send_error(400)
            data = assemble(json.loads(self.rfile.read(length)))
        except (
            ValueError,
            RecursionError,
            TypeError,
            KeyError,
            AttributeError,
            IndexError,
        ):
            return self.send_error(400)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store, no-transform")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        try:
            for index, ok in enumerate(milestones(data)):
                event = {"index": index, "ok": bool(ok)}
                if index == 7 and ok:
                    event["schema"] = data
                self.wfile.write(("data: " + json.dumps(event) + "\n\n").encode())
                self.wfile.flush()
                if not ok:
                    break
        except (
            ValueError,
            TypeError,
            KeyError,
            IndexError,
            AttributeError,
            BrokenPipeError,
            ConnectionResetError,
        ):
            pass
        self.close_connection = True
