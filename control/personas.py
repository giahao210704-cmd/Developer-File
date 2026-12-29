"""Authorization for the Payables workflow and Studio draft storage.

The proxy authenticates identity, role assignments and trigger provenance.
Only the operator can mount a reviewed policy. Browser plans grant no access.
"""

import json
import os
import re
from pathlib import Path

PEOPLE = {
    "Employee": "Payables Explorer",
    "Manager": "Payables Manager",
    "Administrator": "Payables Administrator",
}
SERVICE = "Payables Automation"
BATCH = "ORA_DR_BATCH_JOB_MANAGER_DUTY"
RESOURCES = {"Business Object", "Document", "Deep Link", "Channel"}
PILLARS = {
    "ERP": {"Financial", "Cash Flow", "Budget", "Invoice", "Cost Intelligence"},
    "SCM": {"Inventory", "Procurement", "Forecasting", "Logistics", "Wastage"},
    "HCM": {"Recruitment", "Payroll", "Workforce", "Attendance", "Performance"},
    "CX": {"Sales", "Marketing", "Customer Service", "Retention", "Revenue"},
}


def require(ok):
    if not ok:
        raise PermissionError()


def validate_policy(p, team="Payables"):
    require(
        type(p) is dict and p.keys() == {"version", "team", "builder", "run", "service"}
    )
    require(type(p["version"]) is int and p["version"] == 1 and p["team"] == team)
    b, s, people = p["builder"], p["service"], p["run"]
    require(type(b) is dict and b.keys() == {"pillars", "resources", "visibility"})
    require(type(b["pillars"]) is list and set(b["pillars"]) <= set(PILLARS))
    require(b["visibility"] in ("Own runs", "All runs"))
    require(type(b["resources"]) is dict and b["resources"].keys() == RESOURCES)
    for rights in b["resources"].values():
        require(type(rights) is list and set(rights) <= {"Read", "Update", "Delete"})
    require(type(people) is dict and people.keys() == PEOPLE.keys())
    require(all(type(v) is bool for v in people.values()))
    require(
        type(s) is dict and s.keys() == {"subject", "enabled", "triggers", "schedule"}
    )
    require(type(s["enabled"]) is bool and type(s["schedule"]) is bool)
    require(
        type(s["subject"]) is str
        and (not s["subject"] or re.fullmatch(r"[a-zA-Z0-9_.@-]{1,100}", s["subject"]))
    )
    require(
        type(s["triggers"]) is list
        and set(s["triggers"]) <= {"REST", "Email", "Schedule"}
    )
    require(not s["enabled"] or s["subject"])
    require("Schedule" not in s["triggers"] or s["schedule"])
    return p


def policy():
    path = os.getenv(
        "STUDIO_ACCESS_POLICY", str(Path(__file__).with_name("personas.json"))
    )
    try:
        return validate_policy(json.loads(Path(path).read_text(encoding="utf-8")))
    except (ValueError, KeyError, OSError, TypeError) as exc:
        raise PermissionError() from exc


def unambiguous(headers):
    if hasattr(headers, "get_all"):
        for key in headers.keys():
            if key.lower().startswith(("x-studio-", "x-fusion-")):
                require(len(headers.get_all(key, [])) == 1)


def values(headers, key):
    if hasattr(headers, "get_all"):
        require(len(headers.get_all(key, [])) <= 1)
    return {x.strip() for x in headers.get(key, "").split(",") if x.strip()}


def human(headers):
    return (
        headers.get("X-Studio-Actor", "User") == "User"
        and not any(r.endswith(" Automation") for r in values(headers, "X-Studio-Roles"))
        and headers.get("X-Studio-Trigger", "Manual") == "Manual"
    )


def check_channel(headers):
    # Called only after the proxy secret, principal and team have been checked.
    p = policy()
    roles = values(headers, "X-Studio-Roles")
    subject = headers["X-Studio-Subject"].strip()
    s = p["service"]
    if human(headers):
        require(subject != s["subject"])
        require(
            ("Payables Designer" in roles and "ERP" in p["builder"]["pillars"])
            or any(
                people_role in roles and p["run"][person]
                for person, people_role in PEOPLE.items()
            )
        )
        return
    trigger = headers.get("X-Studio-Trigger")
    require(
        headers.get("X-Studio-Actor") == "Service"
        and s["enabled"]
        and s["subject"] == subject
    )
    require(
        SERVICE in roles
        and not roles.intersection(
            {
                *PEOPLE.values(),
                "Payables Designer",
                "Studio Designer",
                "Payables Approver",
            }
        )
    )
    require(trigger in s["triggers"])
    if trigger == "Schedule":
        require(s["schedule"] and BATCH in values(headers, "X-Fusion-Privileges"))


def workflow(headers, body, template):
    check_channel(headers)
    p = policy()
    roles = values(headers, "X-Studio-Roles")
    designing = (
        human(headers)
        and "Payables Designer" in roles
        and "ERP" in p["builder"]["pillars"]
    )
    if body.get("command") == "validate":
        require(designing)
        return
    if human(headers):
        require(any(p["run"][key] and name in roles for key, name in PEOPLE.items()))
    if body.get("command") in ("approve", "reject"):
        require(human(headers) and "Payables Approver" in roles and body.get("id"))
        return
    if not designing:
        require(
            body.get("command") == "run"
            and not body.get("id")
            and body.get("graph") == template
        )


def resource(headers, name, operation, plan=None):
    b = (plan or policy())["builder"]
    require(human(headers) and "Studio Designer" in values(headers, "X-Studio-Roles"))
    require(operation in b["resources"].get(name, []))


def app_access(headers, app, operation):
    if not os.getenv("STUDIO_PROXY_SECRET"):
        return
    if "business" in app:
        from .operating import TEAMS, configuration
        team = TEAMS[app["business"]]
        p = configuration(team)
        require(team in values(headers, "X-Studio-Teams") and team in p["builder"]["pillars"])
        require(headers["X-Studio-Subject"].strip() != p["service"]["subject"])
    else:
        p = policy()
    require(human(headers) and "Studio Designer" in values(headers, "X-Studio-Roles"))
    allowed = {a for pillar in p["builder"]["pillars"] for a in PILLARS[pillar]}
    active = {w["agent"] for w in app["widgets"]}
    flows = [app, *app.get("actions", [])]
    active.update(
        n["agent"]
        for flow in flows
        for n in flow["nodes"]
        if n["type"] in ("Agent", "LLM")
    )
    for team in app.get("teams", []):
        for cfg in (team.get("draft"), team.get("release")):
            if cfg:
                require("HCM" in p["builder"]["pillars"])
                active.update(a for a in cfg["workers"] if a != cfg["template"])
    require(active <= allowed)
    if app.get("control") or app.get("library"):
        require("ERP" in p["builder"]["pillars"])
    if app.get("documents"):
        resource(headers, "Document", operation, p)
    if app.get("comms"):
        resource(headers, "Channel", operation, p)
    if app.get("business") or app.get("connectors") or any(w.get("table") for w in app["widgets"]):
        resource(headers, "Business Object", operation, p)
    if any(n["type"] == "Navigate" for flow in flows for n in flow["nodes"]):
        resource(headers, "Deep Link", operation, p)
    if operation == "Update" and any(
        n.get("trigger") == "Schedule" for flow in flows for n in flow["nodes"]
    ):
        s = p["service"]
        require(s["enabled"] and s["schedule"] and "Schedule" in s["triggers"])
        require(BATCH in values(headers, "X-Fusion-Privileges"))


def all_metrics(headers):
    return bool(
        os.getenv("STUDIO_PROXY_SECRET")
        and human(headers)
        and "Payables Designer" in values(headers, "X-Studio-Roles")
        and "Payables Monitor" in values(headers, "X-Studio-Roles")
        and policy()["builder"]["visibility"] == "All runs"
        and "ERP" in policy()["builder"]["pillars"]
    )
