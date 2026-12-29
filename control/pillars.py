"""Session-owned DEV business objects. No external writes or executable prompts."""
import json
import os
import re
import secrets
import time
from pathlib import Path

from .business_blocks import read_blocks
from .business_state import Workspace
from .storage import Conflict

FIXTURE = json.loads((Path(__file__).resolve().parents[1] / "data" / "pillars.json").read_text())
WHERE = " WHERE owner_id=:owner AND run_id=:rid"
PREFIX = {"erp":"GL", "scm":"PR", "talent":"TR", "cx":"SR"}


def records(domain, site):
    if domain == "erp":
        return FIXTURE["exceptions"]
    if domain == "scm":
        wh = FIXTURE["sites"][site]
        return [dict(item, stock=stock, target=target, quantity=max(0, target-stock))
                for item, stock, target in zip(FIXTURE["products"], wh["stock"], wh["targets"])]
    if domain == "talent":
        return [{"id": str(i), "name": n} for i,n in enumerate(FIXTURE["people"])]
    if domain == "cx":
        return [{"id": str(i), "name": d[0], "amount":d[5], "probability":d[7]}
                for i,d in enumerate(FIXTURE["pipeline"])]
    raise ValueError()


def permission(headers, role):
    if not os.getenv("STUDIO_PROXY_SECRET"):
        return True  # isolated synthetic DEV session
    roles = {s.strip() for s in headers.get("X-Studio-Roles","").split(",")}
    return "Business " + role in roles


PREFERENCES = ("dismissReminder", "restoreReminders")
TALENT_EDITS = ("place", "createPlan", "assignPlan")
READS = ("load", "blocks", "ask")


def handle(handler, owner, store, domain):
    if domain not in (*PREFIX, "all"):
        raise ValueError()
    approve = permission(handler.headers, "Approver")
    if handler.command != "POST" or handler.headers.get_content_type() != "application/json":
        raise ValueError()
    size = int(handler.headers.get("Content-Length",0))
    if not 0 < size <= 8192 or handler.headers.get("Sec-Fetch-Site") == "cross-site":
        raise PermissionError()
    data = json.loads(handler.rfile.read(size))
    if not isinstance(data, dict) or data.get("command") not in (
            *READS, *PREFERENCES, *TALENT_EDITS, "start", "advance", "status", "approve", "reject", "history"):
        raise ValueError()
    if data["command"] == "history":
        # Scope every history read to the owner resolved by the authenticated request.
        # Only return projections, never a complete worker or an approval credential.
        with store.transaction() as cursor:
            cursor.execute("SELECT payload FROM studio_business_run WHERE owner_id=:owner", {"owner":owner})
            result = []
            for (raw,) in cursor:
                run = json.loads(raw.read() if hasattr(raw,"read") else raw)
                if domain != "all" and run["domain"] != domain:
                    continue
                entry = {key:run[key] for key in ("domain","site","status","runId","revision","history",
                         "quantity","transactionId","appId","version","sectionId") if key in run}
                entry["recordId"] = run["record"]["id"]
                result.append(entry)
        result.sort(key=lambda r:r["history"][-1][1], reverse=True)
        return {"runs":result, "storage":store.backend, "canApprove":approve,
                "canStart":permission(handler.headers, "Operator")}
    if domain == "all":
        raise ValueError()
    site = data.get("site",0)
    if type(site) != int or not 0 <= site < (len(FIXTURE["sites"]) if domain == "scm" else 1):
        raise ValueError()
    rows = records(domain, site)
    cmd = data["command"]
    if cmd in (*READS, *PREFERENCES, *TALENT_EDITS):
        can_start = permission(handler.headers, "Operator")
        with store.transaction() as cursor:
            state = Workspace(cursor, owner, domain, site)
            if cmd in PREFERENCES:
                state.reminders(data, domain, rows)
            if cmd in TALENT_EDITS:
                if not can_start or domain != "talent":
                    raise PermissionError()
                state.edit_talent(data, FIXTURE)
            rows = state.apply(rows)
            if cmd in ("blocks", "ask"):
                result = read_blocks(domain, site, rows, data, can_start, approve)
                return {**result, "stateRevision":state.revision}
            result = {"patternId":domain+".records", "records":rows, "canApprove":approve,
                      "dismissed":state.data.get("dismissed", []),
                      "stateRevision":state.revision, "canStart":can_start, "storage":store.backend}
            if domain == "talent":
                result["talent"] = state.talent()
            return result
    rid = data.get("runId")
    if not isinstance(rid, str) or not re.fullmatch("[a-f0-9]{32}",rid):
        raise ValueError()
    if cmd == "start" and not isinstance(data.get("recordId"), str):
        raise ValueError()
    if cmd in ("advance","approve","reject") and type(data.get("revision")) != int:
        raise ValueError()
    bind = {"owner":owner, "rid":rid}
    with store.transaction() as cursor:
        cursor.execute("SELECT payload FROM studio_business_run" + WHERE,bind)
        row = cursor.fetchone()
        if row:
            run = json.loads(row[0].read() if hasattr(row[0],"read") else row[0])
            if run["site"] != site or run["domain"] != domain:
                raise PermissionError()
            if cmd == "status":
                return run
            if cmd == "start":
                if not permission(handler.headers, "Operator"):
                    raise PermissionError()
                if (run["record"]["id"] != data["recordId"]
                        or run["buffer"] != data.get("buffer", run["buffer"])
                        or run.get("appId", "") != data.get("appId", "")
                        or run.get("version", 0) != data.get("version", 0)
                        or run.get("sectionId", "") != data.get("sectionId", "")):
                    raise Conflict()
                return run
        elif cmd == "start":
            if not permission(handler.headers, "Operator"):
                raise PermissionError()
            item = next((r for r in rows if r["id"] == data["recordId"]), None)
            if not item:
                raise ValueError()
            buffer = data.get("buffer",0)
            if type(buffer) != int or not 0 <= buffer <= (50 if domain == "scm" else 0):
                raise ValueError()
            app_id, version = data.get("appId",""), data.get("version",0)
            if (not isinstance(app_id, str) or not re.fullmatch("[A-Za-z0-9_-]{0,64}", app_id)
                    or type(version) != int or not 0 <= version <= 2**31-1):
                raise ValueError()
            section_id = data.get("sectionId", "")
            if not isinstance(section_id, str) or not re.fullmatch("[A-Za-z0-9_-]{0,64}", section_id):
                raise ValueError()
            workspace = Workspace(cursor, owner, domain, site)
            proposal = workspace.proposal(domain, item, buffer, FIXTURE)
            run = dict(proposal=proposal,sectionId=section_id,domain=domain,site=site,runId=rid,revision=1,record=item,buffer=buffer,
                       appId=app_id, version=version,
                       patternId="business.approval",status="read",
                       approver="Business Approver",history=[["read",int(time.time())]])
            cursor.execute("INSERT INTO studio_business_run (owner_id,run_id,revision,payload)"
                           " VALUES(:owner,:rid,1,:payload)",{**bind,"payload":json.dumps(run)})
            return run
        else:
            raise PermissionError()
        state = run["status"]
        if cmd in ("approve","reject") and not approve:
            raise PermissionError()
        if state in ("approved","rejected") and cmd in ("approve","reject"):
            if (cmd == "approve") != (state == "approved"):
                raise Conflict()
            return run
        if run["revision"] != data["revision"]:
            raise Conflict()
        if cmd == "advance" and state in ("read","calculate"):
            if not permission(handler.headers,"Operator"):
                raise PermissionError()
            if state == "read":
                item = run["record"]
                run["quantity"] = item.get("quantity",item.get("count",1)) + run["buffer"]
                run["status"] = "calculate"
            else:
                run["status"] = "waiting"
        elif cmd in ("approve","reject") and state == "waiting":
            run["status"] = "approved" if cmd == "approve" else "rejected"
            run["decidedBy"] = owner[:12]
            if cmd == "approve":
                # Only the committed record is a receipt, never the browser request.
                run["transactionId"] = "DEV-" + PREFIX[domain] + "-" + secrets.token_hex(6).upper()
                workspace = Workspace(cursor, owner, domain, site)
                run["effect"] = workspace.approve(run, rows, FIXTURE)
                run["stateRevision"] = workspace.revision
        else:
            raise ValueError()
        run["revision"] += 1
        run["history"].append([run["status"],int(time.time())])
        cursor.execute("UPDATE studio_business_run SET revision=revision+1, payload=:payload"
                       + WHERE + " AND revision=:expected",
                       {**bind,"payload":json.dumps(run),"expected":run["revision"]-1})
        if cursor.rowcount != 1:
            raise Conflict()
        return run
