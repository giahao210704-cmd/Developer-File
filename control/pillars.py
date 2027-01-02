"""Session-owned DEV business objects. No external writes or executable prompts."""
import json
import hashlib
import re
import secrets
import time
from pathlib import Path

from .business_blocks import read_blocks
from . import area_engine as engine, edits, scenarios, priorities, widget_import
from .business_state import Workspace
from .storage import Conflict
from .workspace_events import after_commit, publish
from .operating import access_for, TEAMS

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
        return [{"id": str(i), "name": n, "department": edits.DEPARTMENTS[i % 4],
                 "shift": edits.SHIFTS[(i // 4) % 3]} for i,n in enumerate(FIXTURE["people"])]
    if domain == "cx":
        return [{"id": str(i), "name": d[0], "amount":d[5], "probability":d[7], "discount":0, "contractMonths":12}
                for i,d in enumerate(FIXTURE["pipeline"])]
    raise ValueError()


def visible_run(run, access, own):
    # Never persist actor-specific presentation fields on the run.
    result = dict(run)
    if not access.monitor:
        result["history"] = run["history"][-1:]
        result.pop("decidedBy", None)
        result.pop("analysis", None)
    if access.scope is not None:
        result["canReview"] = access.approve and not own and run["status"] == "waiting"
    return result


def history(headers, owner, store, domain, queue):
    grants = {}
    for key in PREFIX if domain == "all" else [domain]:
        try:
            access = access_for(headers, key)
            if not access.machine:
                grants[key] = access
        except PermissionError:
            if domain != "all":
                raise
    if not grants:
        raise PermissionError()
    shared = any(a.scope is not None and (a.all_runs or (queue and a.approve)) for a in grants.values())
    result = []
    with store.transaction() as cursor:
        sql = "SELECT owner_id,payload FROM studio_business_run"
        if shared:
            cursor.execute(sql)
        else:
            cursor.execute(sql + " WHERE owner_id=:owner", {"owner":owner})
        for author, raw in cursor:
            run = json.loads(raw.read() if hasattr(raw,"read") else raw)
            access = grants.get(run["domain"])
            key = run["record"]["id"]
            if not access or not access.permits(run["site"], key):
                continue
            other = author != owner
            review = queue and access.approve and run["status"] == "waiting"
            if queue and not review:
                continue
            if other and (access.scope is None or not (review or access.all_runs)):
                continue
            projected = visible_run(run, access, not other)
            if run.get("proposal",{}).get("kind") == "edit":
                projected["changeField"] = run["proposal"]["field"]
            entry = {k:projected[k] for k in ("domain","site","status","runId","revision","history",
                     "quantity","transactionId","appId","version","sectionId","changeField") if k in projected}
            entry["recordId"] = key
            entry["readOnly"] = other and not review
            result.append(entry)
    result.sort(key=lambda r:r["history"][-1][1], reverse=True)
    return {"runs":result, "storage":store.backend, "canApprove":any(a.approve for a in grants.values()),
            "canStart":any(a.start for a in grants.values())}


PREFERENCES = ("dismissReminder", "restoreReminders")
TALENT_EDITS = ("place", "createPlan", "assignPlan")
READS = ("previewImport", "widgets", "load", "blocks", "ask", "advise", "evaluate")


def handle(handler, owner, store, domain):
    if domain not in (*PREFIX, "all"):
        raise ValueError()
    if handler.command != "POST" or handler.headers.get_content_type() != "application/json":
        raise ValueError()
    size = int(handler.headers.get("Content-Length",0))
    if not 0 < size <= 8192 or handler.headers.get("Sec-Fetch-Site") == "cross-site":
        raise PermissionError()
    data = json.loads(handler.rfile.read(size))
    if not isinstance(data, dict) or data.get("command") not in (
            *READS, *PREFERENCES, *TALENT_EDITS, "center", "start", "advance", "status", "approve", "reject", "history"):
        raise ValueError()
    if data["command"] == "history":
        return history(handler.headers, owner, store, domain, data.get("queue") is True)
    if domain == "all":
        raise ValueError()
    site = data.get("site",0)
    if type(site) != int or not 0 <= site < (len(FIXTURE["sites"]) if domain == "scm" else 1):
        raise ValueError()
    access = access_for(handler.headers, domain)
    approve, can_start = access.approve, access.start
    cmd = data["command"]
    if access.machine and cmd not in ("start", "status", "advance"):
        raise PermissionError()
    rows = [r for r in records(domain, site) if access.permits(site, r["id"])]
    if not rows or (cmd in ("ask","blocks","start","advise","evaluate") and access.scope is not None
                    and not access.permits(site, data.get("recordId"))):
        raise PermissionError()
    if "upload" in data:
        if cmd != "start" or "change" in data or not isinstance(data["upload"], dict):
            raise ValueError()
        widget_import.permit(store, access)
    if cmd == "previewImport":
        widget_import.permit(store, access)
        item = next((r for r in rows if r["id"] == data.get("recordId")), None)
        if not item:
            raise ValueError()
        with store.transaction() as cursor:
            state = Workspace(cursor, owner, domain, site)
            return widget_import.preview(state, domain, site, state.apply([item])[0], data, FIXTURE)
    if cmd == "widgets":
        from .widgets import handle as widgets
        from .personas import values
        grants = values(handler.headers, "X-Fusion-Privileges") if access.scope is not None else None
        with store.transaction() as cursor:
            state = Workspace(cursor, owner, domain, site)
            return widgets(cursor, owner, access, domain, site, state.apply(rows), state.revision, data, grants)
    if cmd=="center":
        from .decisions import handle as decision
        return decision(domain,site,rows,data,access,owner,store)
    if cmd in ("advise","evaluate"):
        if data.get("domain",domain) != domain:
            raise ValueError("Mismatched workspace")
        # Close the transaction before making any provider request.
        with store.transaction() as cursor:
            state = Workspace(cursor, owner, domain, site)
            rows = state.apply(rows)
            talent = state.talent()
        projection = read_blocks(domain, site, rows, dict(data,command="ask" if cmd=="advise" else "blocks"),
                                 can_start, approve)
        layers = engine.projections(domain, rows, FIXTURE, talent, projection["buffer"], access.scope is None)
        if cmd == "evaluate":
            if not (access.design or can_start):
                raise PermissionError()
            area = engine.definition(domain,data.get("layerId"))
            if "topicId" in data:
                engine.experts.validate(domain, data["topicId"], area["id"])
            if area["id"] not in layers:
                raise PermissionError()
            return {"stateRevision":state.revision,"layerId":area["id"],
                    "analysis":engine.analyze(layers[area["id"]]["series"],data.get("pattern"),
                                              data.get("scenario","normal"))}
        return engine.advise(domain, site, data, layers, projection["recordId"], state.revision, access,
                             projection["blocks"]["sections"]["record"], rows,
                             priorities.build(domain, site, rows, FIXTURE, talent))
    if cmd in (*READS, *PREFERENCES, *TALENT_EDITS):
        with after_commit({"owner":owner}, domain, cmd), store.transaction() as cursor:
            state = Workspace(cursor, owner, domain, site)
            if cmd in PREFERENCES:
                state.reminders(data, domain, rows)
                publish(cursor, owner, domain, site, "preferences")
            if cmd in TALENT_EDITS:
                if not can_start or domain != "talent":
                    raise PermissionError()
                people = data.get("people")
                if isinstance(people, list) and any(not access.permits(site, person) for person in people):
                    raise PermissionError()
                state.edit_talent(data, FIXTURE)
                publish(cursor, owner, domain, site, "talent")
            rows = state.apply(rows)
            if cmd in ("blocks", "ask"):
                result = read_blocks(domain, site, rows, data, can_start, approve)
                return {**result, "stateRevision":state.revision}
            result = {"patternId":domain+".records", "records":rows, "canApprove":approve,
                      "canImport":widget_import.local(store, access) and access.may_edit,
                      "canDesign":access.design, "canEdit":access.may_edit and domain in edits.FIELDS
                      and (domain != "scm" or access.scope is None),
                      "layers":engine.projections(domain, rows, FIXTURE, state.talent(), 0, access.scope is None),
                      "dismissed":[v for v in state.data.get("dismissed", []) if access.permits(site, v.split(":")[-1])],
                      "stateRevision":state.revision, "canStart":can_start, "storage":store.backend}
            result["priority"] = priorities.build(domain, site, rows, FIXTURE, state.talent())
            if domain in ("talent", "cx"):
                result["models"] = [m for m in scenarios.catalog(domain)
                                    if engine.experts.validate(domain,m["topicId"])["layerId"] in result["layers"]]
            if domain == "talent":
                talent = state.talent()
                result["talent"] = {
                    "grids": {tab:[v if access.permits(site,i) else 9 for i,v in enumerate(grid)]
                              for tab,grid in talent["grids"].items()},
                    "plans": {name:[i for i in members if access.permits(site,i)]
                              for name,members in talent["plans"].items()}
                }
            if access.scope is not None:
                result["scopeKey"] = hashlib.sha256(json.dumps([owner,sorted(access.scope)]).encode()).hexdigest()
            return result
    rid = data.get("runId")
    if not isinstance(rid, str) or not re.fullmatch("[a-f0-9]{32}",rid):
        raise ValueError()
    if cmd == "start" and not isinstance(data.get("recordId"), str):
        raise ValueError()
    if cmd in ("advance","approve","reject") and type(data.get("revision")) != int:
        raise ValueError()
    bind = {"owner":owner, "rid":rid}
    with after_commit(bind, domain, cmd), store.transaction() as cursor:
        # The reviewer is authenticated separately and may only decide a pending run.
        if access.scope is not None and approve and cmd in ("status", "approve", "reject"):
            cursor.execute("SELECT owner_id FROM studio_business_run WHERE run_id=:rid", {"rid":rid})
            match = cursor.fetchone()
            if not match or cursor.fetchone():
                raise PermissionError()
            bind["owner"] = match[0]
            if cmd != "status" and bind["owner"] == owner:
                raise PermissionError()
        own = owner == bind["owner"]
        cursor.execute("SELECT payload FROM studio_business_run" + WHERE,bind)
        row = cursor.fetchone()
        if row:
            run = json.loads(row[0].read() if hasattr(row[0],"read") else row[0])
            if run["site"] != site or run["domain"] != domain:
                raise PermissionError()
            if not access.permits(site, run["record"]["id"]):
                raise PermissionError()
            if not own and run["status"] != "waiting" and run.get("decidedBy") != owner:
                raise PermissionError()
            if run["proposal"]["kind"] == "import" and not widget_import.local(store, access):
                raise PermissionError()
            if cmd == "status":
                return visible_run(run, access, own)
            if cmd == "start":
                if not can_start:
                    raise PermissionError()
                if data.get("upload") != run["proposal"].get("importData"):
                    raise Conflict()
                previous = run["proposal"] if run["proposal"]["kind"] == "edit" else None
                if previous:
                    if not access.may_edit:
                        raise PermissionError()
                    if data.get("change") != {k:v for k,v in previous.items() if k != "kind"}:
                        raise Conflict()
                elif "change" in data:
                    raise Conflict()
                if (run["record"]["id"] != data["recordId"]
                        or run.get("pattern","chain") != data.get("pattern",run.get("pattern","chain"))
                        or run["buffer"] != data.get("buffer", run["buffer"])
                        or run.get("appId", "") != data.get("appId", "")
                        or run.get("version", 0) != data.get("version", 0)
                        or run.get("sectionId", "") != data.get("sectionId", "")):
                    raise Conflict()
                return visible_run(run, access, own)
        elif cmd == "start":
            if not can_start:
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
            item = workspace.apply([item])[0]
            if "upload" in data:
                widget_import.validate(workspace, domain, site, item, data["upload"])
                proposal = dict(kind="import", importData=data["upload"])
            elif "change" in data:
                if not access.may_edit or domain not in edits.FIELDS or (domain == "scm" and access.scope is not None):
                    raise PermissionError()
                proposal = workspace.change(domain, item, data["change"])
            else:
                proposal = workspace.proposal(domain, item, buffer, FIXTURE)
            pattern = data.get("pattern","chain")
            layer = engine.definition(domain, engine.DEFAULT[domain])
            projection = engine.project(layer, workspace.apply([item]), FIXTURE, workspace.talent(),
                                        buffer, access.scope is None)
            analysis = engine.analyze(projection["series"],pattern)
            if proposal["kind"]=="requisition" and proposal["ordered"] <= 0:
                raise Conflict()
            run = dict(proposal=proposal,sectionId=section_id,domain=domain,site=site,runId=rid,revision=1,record=item,buffer=buffer,
                       appId=app_id, version=version,
                       patternId="business.approval",status="read",
                       trigger=access.trigger, pattern=pattern, analysis=analysis,
                       approver=(TEAMS[domain] if access.scope is not None else "Business") + " Approver",history=[["read",int(time.time())]])
            cursor.execute("INSERT INTO studio_business_run (owner_id,run_id,revision,payload)"
                           " VALUES(:owner,:rid,1,:payload)",{**bind,"payload":json.dumps(run)})
            publish(cursor, owner, domain, site, "run", item["id"])
            return visible_run(run, access, own)
        else:
            raise PermissionError()
        state = run["status"]
        if cmd in ("approve","reject") and not approve:
            raise PermissionError()
        if state in ("approved","rejected") and cmd in ("approve","reject"):
            if (cmd == "approve") != (state == "approved"):
                raise Conflict()
            return visible_run(run, access, own)
        if run["revision"] != data["revision"]:
            raise Conflict()
        if cmd == "advance" and state in ("read","calculate"):
            if not can_start or (run["proposal"]["kind"] in ("edit", "import") and not access.may_edit):
                raise PermissionError()
            if state == "read":
                item = run["record"]
                if run["proposal"]["kind"] not in ("edit", "import"):
                    run["quantity"] = item.get("quantity",item.get("count",1)) + run["buffer"]
                run["status"] = "calculate"
            else:
                run["status"] = "waiting"
                run["approvalExpiresAt"] = int(time.time()) + 1800
        elif cmd in ("approve","reject") and state == "waiting":
            run["status"] = "approved" if cmd == "approve" else "rejected"
            run["decidedBy"] = owner
            if cmd == "approve":
                if time.time() >= run.get("approvalExpiresAt", 0):
                    raise Conflict()
                if domain == "scm" and run["proposal"]["kind"] == "edit" and access.scope is not None:
                    raise PermissionError()
                # Only the committed record is a receipt, never the browser request.
                prefix = "COUNT" if domain == "scm" and run["proposal"]["kind"] == "edit" else PREFIX[domain]
                if run["proposal"]["kind"] == "import":
                    prefix = "DATA"
                run["transactionId"] = "DEV-" + prefix + "-" + secrets.token_hex(6).upper()
                workspace = Workspace(cursor, bind["owner"], domain, site)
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
        publish(cursor, bind["owner"], domain, site, "run", run["record"]["id"])
        return visible_run(run, access, own)
