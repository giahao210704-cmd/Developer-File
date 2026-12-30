"""Server-side grants for the four business teams. Never trust browser drafts."""

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlencode, urlsplit

from studio_api import upstream

from . import personas
from .personas import require, values

TEAMS = {"erp": "ERP", "scm": "SCM", "talent": "HCM", "cx": "CX"}


def configuration(team, suffix=""):
    require(team in TEAMS.values())
    try:
        path = Path(os.environ["STUDIO_BUSINESS_POLICY_DIR"]) / (team + suffix + ".json")
        obj = json.loads(path.read_text(encoding="utf-8"))
        return obj if suffix else personas.validate_policy(obj, team)
    except (OSError, KeyError, ValueError, TypeError):
        raise PermissionError() from None


def business_identity(headers):
    """Called only behind the gateway secret check, before selecting a resource."""
    roles = values(headers, "X-Studio-Roles")
    teams = values(headers, "X-Studio-Teams")
    subject = headers.get("X-Studio-Subject", "").strip()
    require("Studio" in teams and subject)
    machine = headers.get("X-Studio-Actor", "User") == "Service"
    if machine:
        require(len(roles) == 1 and any(roles == {t + " Automation"} and t in teams for t in TEAMS.values()))
    else:
        require(personas.human(headers) and not any(r.endswith(" Automation") for r in roles))
        require(any(r in roles for r in ("Studio Designer", "Business Operator", "Business Viewer",
                                         "Business Approver")) or any(
            team in teams and roles.intersection(team + " " + role for role in
              (*personas.PEOPLE, "Viewer", "Monitor", "Approver")) for team in TEAMS.values()
        ))


def delegated_ids(headers, team):
    """Only intersection with IDs returned by Fusion for THIS identity. No token cache."""
    subject = headers.get("X-Studio-Subject", "").strip()
    require(subject and headers.get("X-Fusion-Token-Subject") == subject)
    token = headers.get("X-Fusion-User-Token", "")
    require(re.fullmatch(r"[A-Za-z0-9._~+/-]{1,12000}={0,2}", token))
    config = configuration(team, ".resource")
    try:
        origin = urlsplit(os.environ["STUDIO_FUSION_ORIGIN"])
        require(origin.scheme == "https" and origin.hostname and origin.port in (None, 443)
                and origin.username is None and origin.password is None and origin.path in ("", "/")
                and not origin.query and not origin.fragment)
        path, field, links = config["path"], config["field"], config["records"]
        require(re.fullmatch(r"/[a-zA-Z]+RestApi/resources/[0-9]+(?:\.[0-9]+)*/[a-zA-Z][a-zA-Z0-9_]*", path))
        require(re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_]*", field))
        require(isinstance(links, dict) and 0 < len(links) <= 256)
        require(all(re.fullmatch(r"[0-9]+:[\w-]+", k) and isinstance(v, str)
                    and re.fullmatch(r"[\w.-]{1,128}", v) for k, v in links.items()))
        require(len(set(links.values())) == len(links))
        # Restrict the GET to mapped non-secret identifiers. Never follow a pagination link.
        query = urlencode({"fields": field, "onlyData": "true", "limit": len(links),
                           "q": " or ".join(field + "='" + v + "'" for v in links.values())})
        result = upstream("https://" + origin.hostname + path + "?" + query, token)
        items = result["items"]
        require(isinstance(items, list) and len(items) <= len(links))
        allowed = {str(item[field]) for item in items if type(item[field]) in (int, str)}
        require(len(allowed) == len(items) and allowed <= set(links.values()))
        return frozenset(key for key, value in links.items() if value in allowed)
    except (TypeError, KeyError, ValueError, OSError, AttributeError):
        raise PermissionError() from None


@dataclass(frozen=True)
class Access:
    start: bool = False
    approve: bool = False
    monitor: bool = False
    all_runs: bool = False
    design: bool = False
    machine: bool = False
    scope: frozenset | None = None  # None only for the isolated sample database
    trigger: str = "Manual"

    edit: bool = False

    @property
    def may_edit(self):
        return self.start and not self.machine and (self.scope is None or self.edit)

    def permits(self, site, key):
        return self.scope is None or f"{site}:{key}" in self.scope


def access_for(headers, domain):
    if not os.getenv("STUDIO_PROXY_SECRET"):
        require(not os.getenv("STUDIO_BUSINESS_POLICY_DIR") and not os.getenv("STUDIO_FUSION_ORIGIN"))
        return Access(start=True, approve=True, monitor=True, design=True)
    team = TEAMS[domain]
    business_identity(headers)
    require(team in values(headers, "X-Studio-Teams"))
    plan = configuration(team)
    roles = values(headers, "X-Studio-Roles")
    subject = headers["X-Studio-Subject"].strip()
    service = plan["service"]
    machine = headers.get("X-Studio-Actor") == "Service"
    trigger = headers.get("X-Studio-Trigger", "Manual")
    if machine:
        require(roles == {team + " Automation"} and service["enabled"] and service["subject"] == subject)
        require(trigger in service["triggers"])
        if trigger == "Schedule":
            require(service["schedule"] and personas.BATCH in values(headers, "X-Fusion-Privileges"))
    else:
        require(subject != service["subject"])
    design = "Studio Designer" in roles and team in plan["builder"]["pillars"]
    monitor = team + " Monitor" in roles
    start = machine or any(granted and team + " " + name in roles for name, granted in plan["run"].items())
    approve = team + " Approver" in roles
    # A designer does not gain runtime read or invoke rights from design privileges.
    require(start or approve or monitor or team + " Viewer" in roles)
    scope = delegated_ids(headers, team)
    require(scope)
    return Access(start, approve, monitor,
                  monitor and design and plan["builder"]["visibility"] == "All runs",
                  design, machine, scope, trigger,
                  team + "_WORKSPACE_EDIT" in values(headers, "X-Fusion-Privileges"))
