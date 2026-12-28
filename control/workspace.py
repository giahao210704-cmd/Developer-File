"""Private workspace storage. All locators come from server configuration or the DB."""
import hashlib
import json
import os
import platform
import re
import time
from pathlib import Path

import oracledb

from .personas import app_access
from .storage import Conflict

LIFETIME = 7 * 86400


def configured():
    return all(os.getenv(k) for k in (
        "STUDIO_PROXY_SECRET", "OCI_REGION", "STUDIO_OBJECT_NAMESPACE", "STUDIO_OBJECT_BUCKET"
    ))


def volume(store):
    """Report the mounted DB volume, never browse the host or infer media on overlayfs."""
    result = {"archive": configured(), "database": store.backend, "cpu": platform.machine()}
    if store.backend == "adb":
        return result
    with store.transaction() as cur:
        file = cur.execute("PRAGMA database_list").fetchone()[2]
    if not file:
        return {**result, "media": "RAM"}
    path = Path(file)
    try:
        stat = path.stat()
        device = Path(f"/sys/dev/block/{os.major(stat.st_dev)}:{os.minor(stat.st_dev)}").resolve()
        disk = device.parent if (device / "partition").exists() else device
        media = "Volume"
        if disk.name.startswith("nvme"):
            media = "NVMe"
        elif (disk / "queue/rotational").is_file():
            media = "HDD" if (disk / "queue/rotational").read_text().strip() == "1" else "SSD"
        device_id = f"{os.major(stat.st_dev)}:{os.minor(stat.st_dev)}"
        fs = ""
        if Path("/proc/self/mountinfo").is_file():
            with open("/proc/self/mountinfo") as mounts:
                for mount in mounts:
                    fields = mount.split()
                    if fields[2] == device_id and "-" in fields:
                        fs = fields[fields.index("-")+1]
                        break
        partition = device.name if device != disk else ""
        return {**result, "media": media, "partition": partition, "fs": fs, "file": path.name,
                "folder": path.parent.name, "mode": format(stat.st_mode & 0o777, "03o")}
    except OSError:
        return result


def object_client():
    import oci
    return oci.object_storage.ObjectStorageClient(
        config={"region": os.environ["OCI_REGION"]},
        signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
        timeout=(4, 12),
    )


def archive(handler, owner, store, sid, validate):
    if not configured():
        raise PermissionError()
    if not re.fullmatch("[a-f0-9]{32}", sid):
        raise ValueError()
    upload = handler.command == "POST"
    if upload:
        if (handler.headers.get_content_type() != "application/json"
                or handler.headers.get("Content-Length") != "2" or handler.rfile.read(2) != b"{}"):
            raise ValueError()
    with store.transaction() as cur:
        cur.execute(
            "SELECT payload FROM studio_application WHERE owner_id=:owner AND snapshot_id=:sid",
            {"owner": owner, "sid": sid},
        )
        row = cur.fetchone()
        if not row:
            raise PermissionError()
        app = json.loads(row[0].read() if hasattr(row[0], "read") else row[0])
    validate(app)
    app_access(handler.headers, app, "Read")
    if upload:
        app_access(handler.headers, app, "Update")
    content = json.dumps(app, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    # No arbitrary object paths, overwrites or unauthenticated URLs.
    args = (os.environ["STUDIO_OBJECT_NAMESPACE"], os.environ["STUDIO_OBJECT_BUCKET"],
            f"workspaces/{owner}/{sid}.json")
    try:
        client = object_client()
        if upload:
            try:
                client.put_object(*args, content, content_type="application/json", if_none_match="*")
            except Exception as exc:
                if getattr(exc, "status", None) != 412:
                    raise
        response = client.get_object(*args)
        try:
            if response.data.raw.read(len(content) + 1) != content:
                raise RuntimeError("Archive mismatch")
        finally:
            response.data.close()
    except Exception as exc:
        raise RuntimeError("Object storage unavailable") from exc
    return {"verified": sid} if upload else {"app": json.loads(content)}


def memory(handler, owner, store):
    """Explicit opt-in only. Never serialize agent receipts, tokens or tool output."""
    size = int(handler.headers.get("Content-Length", "0"))
    if (handler.command != "POST" or handler.headers.get_content_type() != "application/json"
            or not 0 < size <= 65536):
        raise ValueError()
    body = json.loads(handler.rfile.read(size))
    scope, op = body["scope"], body["operation"]
    if not isinstance(scope, str) or not 1 <= len(scope) <= 1024 or op not in ("load", "save", "clear"):
        raise ValueError()
    # Scope by the authenticated principal and current policy grants as well as the draft.
    key = hashlib.sha256(json.dumps([owner, scope, handler.headers.get("X-Studio-Roles"),
                                    handler.headers.get("X-Studio-Teams")]).encode()).hexdigest()
    params = {"owner": owner, "scope_id": key}
    where = " WHERE owner_id=:owner AND scope_id=:scope_id"
    now = int(time.time())
    with store.transaction() as cur:
        cur.execute("DELETE FROM studio_chat_memory WHERE expires_at <= :now", {"now": now})
        if op == "load":
            cur.execute("SELECT payload, revision FROM studio_chat_memory" + where, params)
            row = cur.fetchone()
            if not row:
                return {"turns": [], "revision": 0}
            return {"turns": json.loads(row[0].read() if hasattr(row[0], "read") else row[0]),
                    "revision": row[1]}
        if op == "clear":
            cur.execute("DELETE FROM studio_chat_memory" + where, params)
            return {"revision": 0}
        turns = body["turns"]
        if not isinstance(turns, list) or not 0 < len(turns) <= 12:
            raise ValueError()
        for pair in turns:
            if not isinstance(pair, list) or len(pair) != 3 or pair[2] not in ("build", "ask_oracle", "actions"):
                raise ValueError()
            for item in pair[:2]:
                if (not isinstance(item, str) or not 1 <= len(item) <= 3000
                        or re.search(r"(?i)(?:bearer\s+\S+|sk-[a-z0-9_-]{12,}|-----BEGIN .*KEY-----|(?:password|secret|token|api[_ -]?key)\s*[:=])", item)):
                    raise ValueError()
        rev = body["revision"]
        if type(rev) is not int or not 0 <= rev < 10**10:
            raise ValueError()
        params.update(payload=json.dumps(turns, ensure_ascii=False), expires=now + LIFETIME, rev=rev+1)
        if store.backend == "adb":
            cur.setinputsizes(payload=oracledb.DB_TYPE_CLOB)
        if rev:
            cur.execute("UPDATE studio_chat_memory SET payload=:payload, expires_at=:expires, revision=:rev"
                        + where + " AND revision=:previous", dict(params, previous=rev))
            if not cur.rowcount:
                raise Conflict()
        else:
            cur.execute("SELECT COUNT(*) FROM studio_chat_memory WHERE owner_id=:owner", {"owner": owner})
            if cur.fetchone()[0] >= 64:
                raise Conflict()
            cur.execute("INSERT INTO studio_chat_memory(owner_id,scope_id,payload,expires_at,revision)"
                        " VALUES (:owner,:scope_id,:payload,:expires,:rev)", params)
        return {"revision": rev+1}



def robotics(handler):
    """Read a bounded status frame from a read-only VM mount. There is no command API."""
    if handler.command != "GET":
        raise PermissionError()
    now = int(time.time())
    source = os.getenv("STUDIO_ROBOTICS_SOURCE", "demo")
    if source == "demo":
        return {"demo": True, "timestamp": now, "units": [
            {"id": "AMR-01", "zone": "A1", "battery": 87, "state": "Ready"},
            {"id": "AMR-02", "zone": "B2", "battery": 34, "state": "Charging"},
            {"id": "AMR-03", "zone": "C1", "battery": 16, "state": "Inspection"},
        ]}
    teams = {t.strip() for t in handler.headers.get("X-Studio-Teams", "").split(",")}
    if source != "mount" or not os.getenv("STUDIO_PROXY_SECRET") or "Robotics" not in teams:
        raise PermissionError()
    path = Path("/run/robotics/status.json")
    if path.is_symlink() or not path.is_file():
        raise RuntimeError()
    with path.open("rb") as stream:
        data = stream.read(32769)
    if len(data) > 32768:
        raise ValueError()
    frame = json.loads(data)
    units, stamp = frame["units"], frame["timestamp"]
    if type(stamp) is not int or not 0 <= stamp <= now + 5:
        raise ValueError()
    if not isinstance(units, list) or len(units) > 64:
        raise ValueError()
    seen = set()
    for unit in units:
        if not isinstance(unit, dict) or set(unit) != {"id", "zone", "state", "battery"}:
            raise ValueError()
        for field in ("id", "zone"):
            if not re.fullmatch(r"[A-Za-z0-9_. -]{1,40}", unit[field]):
                raise ValueError()
        if unit["id"] in seen or unit["state"] not in ("Ready", "Charging", "Inspection", "Offline"):
            raise ValueError()
        seen.add(unit["id"])
        if type(unit["battery"]) is not int or not 0 <= unit["battery"] <= 100:
            raise ValueError()
    return {"demo": False, "timestamp": stamp, "units": units}
