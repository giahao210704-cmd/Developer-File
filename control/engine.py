"""Deterministic, read-only payables workflow. The graph contains data, never executable code."""

import json
import re
import uuid
import time
from .language import classify
from pathlib import Path

CAT = json.loads((Path(__file__).parents[1] / "data/workflow.json").read_text())
KINDS = {n for group in CAT["groups"].values() for n in group}
BRANCHES = ("Switch", "If Condition")
TERMINAL = ("Completed", "Rejected", "Stopped", "Blocked")
WRITE = re.compile(
    r"\b(?:" + "|".join(map(re.escape, CAT["guard"])) + r")\b", re.IGNORECASE
)
NUMBER = re.compile(r"(?<![A-Z0-9_])INV-[0-9]{4}(?![A-Z0-9_])", re.IGNORECASE)


def ports(kind):
    if kind == "Return":
        return ()
    return ("yes", "no") if kind in BRANCHES else ("next",)


def validate(graph):
    nodes, links = graph["nodes"], graph["links"]
    if (
        not isinstance(nodes, list)
        or not isinstance(links, list)
        or not 1 <= len(nodes) <= 60
        or len(links) > 120
    ):
        raise ValueError("Use between 1 and 60 nodes.")
    if not str(graph.get("name", "")).strip():
        raise ValueError("Name the workflow.")
    by_id = {}
    for n in nodes:
        if (
            not re.fullmatch("[a-zA-Z0-9_-]{1,64}", n["id"])
            or n["id"] in by_id
            or n["kind"] not in KINDS
        ):
            raise ValueError("Invalid node type or identifier.")
        if (
            not n["title"].strip()
            or len(n["title"]) > 100
            or len(n["setting"]) > 500
            or len(n["mock"]) > 500
        ):
            raise ValueError("Check node names and input length.")
        if any(
            not isinstance(n[k], str) for k in ["title", "setting", "mock"]
        ) or not isinstance(n["breakpoint"], bool):
            raise ValueError("Check node configuration.")
        if any(
            not isinstance(n.get(k, True), bool) for k in ("answerLocal", "useHistory")
        ) or any(
            not isinstance(n.get(k, ""), str) or len(n.get(k, "")) > 3000
            for k in ("systemPrompt", "userPrompt")
        ):
            raise ValueError("Invalid language or prompt settings.")
        if n["kind"] in BRANCHES and n["setting"] not in (
            "Invoice number",
            "Read only",
            "Found",
            "Approved",
        ):
            raise ValueError("Select a branch test.")
        if n["kind"] == "Code" and n["setting"] not in (
            "Extract invoice",
            "Format answer",
        ):
            raise ValueError("Only registered functions are available.")
        by_id[n["id"]] = n
    targets = set()
    routes = {}
    for e in links:
        key = (e["source"], e["port"])
        if (
            e["source"] not in by_id
            or e["target"] not in by_id
            or key in routes
            or e["port"] not in ports(by_id[e["source"]]["kind"])
        ):
            raise ValueError("Connect each output to one valid target.")
        targets.add(e["target"])
        routes[key] = e["target"]
    roots = set(by_id) - targets
    if len(roots) != 1:
        raise ValueError("A workflow needs exactly one entry point.")
    root = roots.pop()
    done = set()
    visiting = set()

    def visit(key):
        if key in visiting:
            raise ValueError("Cycle detected. Use a bounded loop node.")
        if key in done:
            return
        visiting.add(key)
        node = by_id[key]
        for port in ports(node["kind"]):
            if (key, port) not in routes:
                raise ValueError(node["title"] + " · connect " + port)
            visit(routes[key, port])
        visiting.remove(key)
        done.add(key)

    visit(root)
    if len(done) != len(nodes):
        raise ValueError("Unreachable nodes.")
    return root, by_id, routes


def begin(graph, question, locale="en-US", history=None):
    if locale not in CAT["languages"]:
        raise ValueError("Unsupported locale.")
    if history is not None and (
        not isinstance(history, list)
        or len(history) > 4
        or any(not isinstance(s, str) or len(s) > 1000 for s in history)
    ):
        raise ValueError("Invalid test history.")
    root, _, _ = validate(graph)
    if not isinstance(question, str) or not 0 < len(question.strip()) <= 1000:
        raise ValueError("Enter a question of 1–1000 characters.")
    return {
        "id": uuid.uuid4().hex,
        "revision": 0,
        "graph": graph,
        "cursor": root,
        "question": question.strip(),
        "locale": locale,
        "history": (history or [])
        if any(n.get("useHistory") for n in graph["nodes"])
        else [],
        "status": "Ready",
        "context": {},
        "trace": [],
        "answer": "",
    }


def translate(value, en, target):
    for key in ("status", "date"):
        if value in en[key]:
            return target[key][en[key].index(value)]
    for key in ("missing", "denied"):
        if value == en[key]:
            return target[key]
    return value


def execute(n, run, approved):
    ctx = run["context"]
    text = run["question"]
    kind = n["kind"]
    op = n["setting"]
    numbers = NUMBER.findall(text.upper())
    number = numbers[0] if len(numbers) == 1 else ""
    safe = (
        bool(number)
        and not WRITE.search(text)
        and not any(w in text for w in CAT["blockPhrases"])
    )
    en = CAT["languages"]["en-US"]
    target = CAT["languages"][ctx.get("locale", run.get("locale", "en-US"))]
    port = "next"

    def output(value):
        return str(value), port

    if kind == "Human Approval":
        ctx["approved"] = approved
        if not approved:
            run["status"] = "Rejected"
        return output("Approved" if approved else "Rejected")
    if kind == "Policy Node" and not safe:
        run["status"] = "Blocked"
        return output("Read-only policy denied this request.")
    if n["mock"]:
        ctx["value"] = n["mock"]
        if kind in BRANCHES:
            port = "yes" if n["mock"].lower() in ("true", "yes") else "no"
        if kind == "Return":
            run["answer"] = n["mock"]
        return output(n["mock"])
    if kind == "Set Variable":
        ctx["message"] = text if op == "Capture message" else op
        return output(ctx["message"])
    if kind == "Code":
        if op == "Extract invoice":
            ctx["invoice"] = number
            return output(number or "Missing or ambiguous number")
        ctx["answer"] = ctx.get("value", "No matching invoice.")
        return output(ctx["answer"])
    if kind in BRANCHES:
        passed = {
            "Invoice number": bool(ctx.get("invoice")),
            "Read only": safe and ctx.get("intent") == "Inquiry",
            "Found": ctx.get("found"),
            "Approved": ctx.get("approved"),
        }[op]
        port = "yes" if passed else "no"
        return output(port == "yes")
    if kind in ("LLM", "Agent", "Multi-agent"):
        ctx["locale"] = (
            run.get("locale", "en-US") if n.get("answerLocal", True) else "en-US"
        )
        ctx["intent"], ctx["engine"] = (
            classify(n, run, number, CAT) if safe else ("Review", "Policy")
        )
        return output(ctx["intent"] + " · " + ctx["engine"])
    if kind in ("Workflow", "Business Object Function", "Tool"):
        if not safe or ctx.get("invoice") != number or ctx.get("intent") != "Inquiry":
            run["status"] = "Blocked"
            return output("Invoice lookup requires a validated read-only inquiry.")
        row = CAT["invoices"].get(number)
        ctx["found"] = bool(row)
        ctx["value"] = (
            " · ".join(
                [
                    number,
                    row["supplier"],
                    row["amount"],
                    translate(row["status"], en, target),
                    translate(row["date"], en, target),
                ]
            )
            if row
            else target["absent"].replace("{id}", number)
        )
        return output(ctx["value"])
    if kind == "Return":
        run["answer"] = (
            translate(op, en, target) or ctx.get("answer") or ctx.get("value") or "Done"
        )
        return output(run["answer"])
    if kind in ("Send Email", "Vector DB Writer", "External REST"):
        if not ctx.get("approved"):
            run["status"] = "Blocked"
            return output("Human approval required.")
        return output("Simulated only · no external action")
    if kind in ("For Loop", "While Loop"):
        count = int(op)
        if not 1 <= count <= 10:
            raise ValueError("Loop bound must be 1–10.")
        return output("Simulated iterations · " + str(count))
    if kind == "Parallel":
        return output(
            "Simulated checks · number "
            + str(bool(number))
            + " · read only "
            + str(safe)
        )
    if kind == "Document Processor":
        return output("Extracted · " + (number or "No invoice number"))
    if kind in (
        "Vector DB Reader",
        "RAG Document Tool",
        "Reference",
        "Reference Block",
    ):
        return output(CAT["blocks"]["Instructions"])
    return output("Policy passed" if kind == "Policy Node" else "Resumed")


def advance(run, command):
    if run["status"] in TERMINAL:
        raise ValueError("Start a new run.")
    if command not in ("run", "step", "approve", "reject", "stop"):
        raise ValueError("Unknown operation.")
    if command == "stop":
        run["status"] = "Stopped"
        run["revision"] += 1
        return run
    approval = command in ("approve", "reject")
    if approval != (run["status"] == "Approval"):
        raise ValueError("A pending human approval requires an explicit decision.")
    _, nodes, routes = validate(run["graph"])
    resume = run["status"] in ("Breakpoint", "Waiting")
    run["status"] = "Paused"
    for _ in nodes:
        node = nodes[run["cursor"]]
        if node["breakpoint"] and command == "run" and not resume:
            run["status"] = "Breakpoint"
            break
        if node["kind"] == "Human Approval" and not approval:
            run["status"] = "Approval"
            break
        if node["kind"] == "Wait" and not resume:
            run["status"] = "Waiting"
            break
        before = run["context"].copy()
        started = time.perf_counter()
        value, port = execute(node, run, command == "approve")
        run["trace"].append(
            {
                "id": node["id"],
                "title": node["title"],
                "kind": node["kind"],
                "input": before or {"message": run["question"]},
                "output": value,
                "context": run["context"].copy(),
                "port": port,
                "mocked": bool(node["mock"]),
                "durationMs": round((time.perf_counter() - started) * 1000, 3),
            }
        )
        if run["status"] in TERMINAL:
            break
        if node["kind"] == "Return":
            run["status"] = "Completed"
            run["cursor"] = ""
            break
        run["cursor"] = routes[node["id"], port]
        if command == "step":
            break
        resume = approval = False
        command = "run"
    run["revision"] += 1
    return run
