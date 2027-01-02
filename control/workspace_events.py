"""Durable, owner-scoped invalidations with a process-local wake-up hint. Never send rows, subjects or grants in an event."""

import hashlib
import json
from datetime import datetime, timezone
from uuid import uuid4

from contextlib import contextmanager
from threading import Event, Lock, BoundedSemaphore
from time import monotonic

from .operating import access_for

_subscribers = {}
_lock = Lock()
_slots = BoundedSemaphore(128)


@contextmanager
def after_commit(bind, domain, command):
    # Enclose the store transaction so rollbacks cannot signal an update. For review,
    # bind["owner"] is resolved by the authorization check inside the transaction.
    yield
    if domain in ("talent", "cx", "erp", "scm") and command in (
        "centerWrite",
        "approve",
        "reject",
        "assignPlan",
        "createPlan",
        "place",
        "dismissReminder",
        "restoreReminders",
    ):
        with _lock:
            for listener in _subscribers.get((bind["owner"], domain), ()):
                listener.set()


WHERE = " WHERE owner_id=:own AND pillar=:p AND site_no=:s"
KINDS = {"preferences", "talent", "run", "decision", "import"}


def publish(cur, owner, domain, site, kind, record=None):
    """Append inside the writer transaction. A racing insert fails with Conflict and rolls back."""
    from .enterprise import write
    from .operating import TEAMS

    if kind not in KINDS or domain not in TEAMS:
        raise ValueError("Unknown business event")
    params = dict(own=owner, p=domain, s=site)
    cur.execute("SELECT MAX(sequence_no) FROM studio_sync_event" + WHERE, params)
    seq = (cur.fetchone()[0] or 0) + 1
    write(
        cur,
        "INSERT INTO studio_sync_event VALUES(:own,:p,:s,:seq,:eid,:kind,:rec,:ts)",
        dict(
            params,
            seq=seq,
            eid=uuid4().hex,
            kind=kind,
            rec=record,
            ts=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        ),
    )
    # This is a replay window, not an audit trail. Older cursors require a new snapshot.
    if seq > 256:
        cur.execute(
            "DELETE FROM studio_sync_event" + WHERE + " AND sequence_no<=:floor",
            dict(params, floor=seq - 256),
        )


def authorized(headers, domain, site):
    from .pillars import PREFIX, FIXTURE, records

    if domain not in PREFIX or site not in range(len(FIXTURE["sites"]) if domain == "scm" else 1):
        raise PermissionError()
    grant = access_for(headers, domain)
    allowed = sorted(row["id"] for row in records(domain, site) if grant.permits(site, row["id"]))
    if grant.machine or not allowed:
        raise PermissionError()
    return allowed


def frame(store, owner, domain, site, allowed, last="", reconnect=False):
    """One current snapshot supersedes all missed invalidations. No replay of commands."""
    scope = hashlib.sha256(json.dumps([owner, domain, site, allowed]).encode()).hexdigest()[:24]
    params = dict(own=owner, p=domain, s=site)
    ids = {"r" + str(i): key for i, key in enumerate(allowed)}
    if not ids:
        raise PermissionError()
    params.update(ids)
    query = (
        "SELECT event_id FROM studio_sync_event"
        + WHERE
        + " AND (record_id IS NULL OR record_id IN ("
        + ",".join(":" + key for key in ids)
        + ")) ORDER BY sequence_no DESC"
    )
    with store.transaction() as cur:
        cur.execute(query, params)
        head = cur.fetchone()
        eid = scope + "." + (head[0] if head else "0")
        if last == eid and not reconnect:
            return eid, b": keepalive\n\n"
        reason = "snapshot" if reconnect else "update"
        if reconnect and last:
            if last == eid:
                reason = "current"
            elif last.startswith(scope + ".") and any(scope + "." + row[0] == last for row in cur):
                reason = "replay"
            else:
                reason = "reset"
    data = json.dumps(dict(version=1, domain=domain, site=site, reason=reason), separators=(",", ":"))
    return eid, f"id: {eid}\nevent: refresh\ndata: {data}\n\n".encode()


def subscribe(handler, owner, domain, site=0):
    if (
        handler.headers.get("Sec-Fetch-Site") == "cross-site"
        or handler.headers.get("Accept") != "text/event-stream"
    ):
        raise PermissionError()
    allowed = authorized(handler.headers, domain, site)
    if not _slots.acquire(blocking=False):
        raise RuntimeError("Stream capacity reached")
    key, listener = (owner, domain), Event()
    with _lock:
        _subscribers.setdefault(key, set()).add(listener)
    try:
        store = handler.server.runs
        cursor, payload = frame(
            store, owner, domain, site, allowed, handler.headers.get("Last-Event-ID", ""), True
        )
        handler.send_response(200)
        handler.send_header("Content-Type", "text/event-stream")
        handler.send_header("Cache-Control", "private, no-store, no-transform")
        handler.send_header("X-Accel-Buffering", "no")
        handler.send_header("Connection", "close")
        handler.end_headers()
        handler.close_connection = True
        handler.wfile.write(b"retry: 1500\n" + payload)
        handler.wfile.flush()
        end = monotonic() + 55
        while monotonic() < end:
            listener.wait(2)
            listener.clear()
            cursor, payload = frame(store, owner, domain, site, allowed, cursor)
            if not payload.startswith(b":"):
                try:
                    if authorized(handler.headers, domain, site) != allowed:
                        return
                except PermissionError:
                    return
            handler.wfile.write(payload)
            handler.wfile.flush()
    except OSError:
        pass
    finally:
        with _lock:
            _subscribers[key].discard(listener)
            if not _subscribers[key]:
                del _subscribers[key]
        _slots.release()
