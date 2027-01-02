"""Owner-scoped, revisioned decisions and the canonical object registry."""

import json
import sqlite3
import oracledb

from . import foundation
from .storage import Conflict
from .personas import require

# One object ID per owning workspace. Cross-pillar projections reference the same
# customer, product, quote and order by ID. All changes share the caller's transaction.
DDL = {
    "STUDIO_SYNC_EVENT": """(
    owner_id VARCHAR2(64) NOT NULL, pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    sequence_no INTEGER NOT NULL, event_id VARCHAR2(32) NOT NULL UNIQUE,
    event_kind VARCHAR2(16) NOT NULL, record_id VARCHAR2(64), event_time VARCHAR2(32) NOT NULL,
    PRIMARY KEY(owner_id,pillar,site_no,sequence_no))""",
    "STUDIO_WIDGET_FACT": """(
    owner_id VARCHAR2(64) NOT NULL, pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    widget_id VARCHAR2(96) NOT NULL, record_id VARCHAR2(64) NOT NULL,
    revision INTEGER NOT NULL, payload CLOB NOT NULL CHECK(payload IS JSON),
    PRIMARY KEY(owner_id,pillar,site_no,widget_id,record_id))""",
    "STUDIO_WIDGET_ACCESS": """(
    event_id VARCHAR2(32) PRIMARY KEY, owner_id VARCHAR2(64) NOT NULL,
    pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL,
    widget_id VARCHAR2(96) NOT NULL, operation VARCHAR2(16) NOT NULL,
    event_time VARCHAR2(32) NOT NULL)""",
    "STUDIO_ACTION_CASE": """(
    run_id VARCHAR2(32) PRIMARY KEY, owner_id VARCHAR2(64) NOT NULL,
    pillar VARCHAR2(8) NOT NULL, site_no INTEGER NOT NULL, record_id VARCHAR2(64) NOT NULL,
    revision INTEGER NOT NULL, phase VARCHAR2(16) NOT NULL,
    payload CLOB NOT NULL CHECK(payload IS JSON))""",
    "STUDIO_BUSINESS_OBJECT": """(
    owner_id VARCHAR2(64) NOT NULL, object_id VARCHAR2(96) NOT NULL,
    object_kind VARCHAR2(32) NOT NULL, run_id VARCHAR2(32) NOT NULL REFERENCES studio_action_case(run_id),
    pillar VARCHAR2(8) NOT NULL, payload CLOB NOT NULL CHECK(payload IS JSON),
    PRIMARY KEY(owner_id,object_id))""",
    "STUDIO_ACTION_EVENT": """(
    run_id VARCHAR2(32) NOT NULL REFERENCES studio_action_case(run_id),
    revision INTEGER NOT NULL, actor_id VARCHAR2(64) NOT NULL,
    phase VARCHAR2(16) NOT NULL, event_time VARCHAR2(32) NOT NULL,
    PRIMARY KEY(run_id,revision))""",
}
INDEXES = {
    "STUDIO_ACTION_INBOX": "studio_action_case(pillar,site_no,phase,owner_id)",
    "STUDIO_OBJ_LOOKUP": "studio_business_object(owner_id,pillar,run_id)",
}


def migrate(cur, adb):
    for name, ddl in (*DDL.items(), *foundation.definitions()):
        if adb:
            cur.execute("SELECT 1 FROM user_tables WHERE table_name=:nm", nm=name)
            if cur.fetchone():
                continue
            cur.execute("CREATE TABLE " + name + ddl)
        else:
            cur.execute(
                "CREATE TABLE IF NOT EXISTS "
                + name
                + ddl.replace("payload IS JSON", "json_valid(payload)")
            )
    for name, spec in INDEXES.items():
        if adb:
            cur.execute("SELECT 1 FROM user_indexes WHERE index_name=:nm", nm=name)
            if not cur.fetchone():
                cur.execute("CREATE INDEX " + name + " ON " + spec)
        else:
            cur.execute("CREATE INDEX IF NOT EXISTS " + name + " ON " + spec)


def decode(raw):
    return json.loads(raw.read() if hasattr(raw, "read") else raw)


def write(cur, sql, params):
    try:
        if "body" in params and not isinstance(cur, sqlite3.Cursor):
            cur.setinputsizes(body=oracledb.DB_TYPE_CLOB)
        cur.execute(sql, params)
    except (sqlite3.IntegrityError, oracledb.IntegrityError):
        raise Conflict() from None


def persist(cur, case, owner, actor):
    rid, rev = case["runId"], case["revision"]
    params = {
        "rid": rid,
        "rev": rev,
        "state": case["phase"],
        "body": json.dumps(case, ensure_ascii=False),
    }
    if rev == 1:
        write(
            cur,
            "INSERT INTO studio_action_case VALUES(:rid,:own,:p,:s,:k,:rev,:state,:body)",
            dict(params, own=owner, p=case["domain"], s=case["site"], k=case["recordId"]),
        )
    else:
        write(
            cur,
            "UPDATE studio_action_case SET phase=:state,revision=:rev,payload=:body "
            "WHERE run_id=:rid AND revision=:prior AND owner_id=:own",
            dict(params, prior=rev - 1, own=owner),
        )
        if cur.rowcount != 1:
            raise Conflict()
    from .workspace_events import publish
    publish(cur, owner, case["domain"], case["site"], "decision", case["recordId"])
    if case["phase"] == "signed" and case["domain"] == "cx":
        for pillar in ("erp", "scm"):
            publish(cur, owner, pillar, 0, "decision")
    foundation.project(cur, case, owner, actor, write)
    write(
        cur,
        "INSERT INTO studio_action_event VALUES(:rid,:rev,:actor,:state,:ts)",
        dict(rid=rid, rev=rev, actor=actor, state=case["phase"], ts=case["time"]),
    )


def put(cur, owner, case, kind, pillar, extra=None, identity=None):
    key = identity or kind.upper() + "-" + case["runId"]
    if identity:
        cur.execute(
            "SELECT object_kind,payload FROM studio_business_object WHERE owner_id=:own AND object_id=:oid",
            dict(own=owner, oid=key),
        )
        match = cur.fetchone()
        if match:
            if match[0] != kind or decode(match[1]) != extra:
                raise Conflict()
            return key
    write(
        cur,
        "INSERT INTO studio_business_object VALUES(:own,:oid,:kind,:rid,:p,:body)",
        dict(
            own=owner,
            oid=key,
            kind=kind,
            rid=case["runId"],
            p=pillar,
            body=json.dumps(extra or {}, ensure_ascii=False),
        ),
    )
    return key


def get(cur, rid, domain, site, access, owner):
    cur.execute("SELECT owner_id,payload FROM studio_action_case WHERE run_id=:rid", dict(rid=rid))
    row = cur.fetchone()
    if not row:
        return None, owner
    source, raw = row
    case = decode(raw)
    require(case["domain"] == domain and case["site"] == site and access.permits(site, case["recordId"]))
    require(
        source == owner
        or (
            access.scope is not None
            and access.approve
            and (case["phase"] == "waiting" or case.get("reviewer") == owner)
        )
    )
    return case, source


def visible(case, source, actor, access):
    own = source == actor
    data = {k: v for k, v in case.items() if k not in ("reviewer", "history", "stamp")}
    if access.monitor and (own or access.all_runs):
        data["history"] = case["history"]
    data["canReview"] = (
        access.approve and case["phase"] == "waiting" and (access.scope is None or not own)
    )
    data["canSign"] = own and access.may_edit and case["phase"] == "approved"
    return data


def inbox(cur, domain, site, access, owner):
    params = dict(own=owner, p=domain, s=site)
    extra = " OR phase='waiting'" if access.approve and access.scope is not None else ""
    cur.execute(
        "SELECT owner_id,record_id,payload FROM studio_action_case WHERE pillar=:p AND site_no=:s "
        "AND (owner_id=:own" + extra + ")",
        params,
    )
    cases = []
    for source, key, raw in cur:
        if access.permits(site, key):
            cases.append(visible(decode(raw), source, owner, access))
    cases.sort(key=lambda x: x["time"], reverse=True)
    cases.sort(key=lambda x: x["phase"] != "waiting")
    # No cross-team reads under delegated IAM. A second team must have an
    # explicit mapping before a remote object can be resolved.
    cur.execute(
        """SELECT o.object_id,o.object_kind,o.run_id,o.pillar,o.payload,
                    c.pillar,c.site_no,c.record_id,c.payload FROM studio_business_object o
                    JOIN studio_action_case c ON o.run_id=c.run_id AND o.owner_id=c.owner_id
                    WHERE o.owner_id=:own AND (o.pillar=:p OR (c.pillar=:orig AND c.site_no=:s))""",
        dict(params, orig=domain),
    )
    objects = []
    for oid, kind, rid, pillar, raw, orig, s, key, run in cur:
        if orig == domain and (s != site or not access.permits(site, key)):
            continue
        if orig != domain and (access.scope is not None or site != 0):
            continue
        case = decode(run)
        payload = decode(raw)
        objects.append(
            dict(
                id=oid,
                kind=kind,
                runId=rid,
                pillar=pillar,
                source=orig,
                title=payload.get("name", case["subject"]),
                data=payload,
                time=case["time"],
            )
        )
    return dict(cases=cases, objects=sorted(objects, key=lambda v: v["time"], reverse=True))
