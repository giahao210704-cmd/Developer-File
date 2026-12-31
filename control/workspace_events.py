"""Process-local invalidation stream. Never send rows, subjects or grants in an event."""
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
    if domain in ("talent", "cx","erp","scm") and command in (
        "centerWrite","approve","reject","assignPlan","createPlan","place","dismissReminder","restoreReminders"
    ):
        with _lock:
            for listener in _subscribers.get((bind["owner"], domain), ()):
                listener.set()


def subscribe(handler, owner, domain):
    if (domain not in ("talent","cx","erp","scm") or handler.headers.get("Sec-Fetch-Site") == "cross-site"
            or handler.headers.get("Accept") != "text/event-stream"
            or access_for(handler.headers, domain).machine):
        raise PermissionError()
    if not _slots.acquire(blocking=False):
        raise RuntimeError("Stream capacity reached")
    key, listener = (owner, domain), Event()
    with _lock:
        _subscribers.setdefault(key, set()).add(listener)
    try:
        handler.send_response(200)
        handler.send_header("Content-Type", "text/event-stream")
        handler.send_header("Cache-Control", "private, no-store, no-transform")
        handler.send_header("X-Accel-Buffering", "no")
        handler.send_header("Connection", "close")
        handler.end_headers()
        handler.close_connection = True
        handler.wfile.write(b"retry: 1500\nevent: refresh\ndata: 1\n\n")
        handler.wfile.flush()
        # Reopen periodically for a fresh access check. All data requests reauthorize.
        end = monotonic()+55
        while monotonic()<end:
            changed = listener.wait(5)
            if changed:
                listener.clear()
            handler.wfile.write(b"event: refresh\ndata: 1\n\n" if changed else b": keepalive\n\n")
            handler.wfile.flush()
    except OSError:
        pass
    finally:
        with _lock:
            _subscribers[key].discard(listener)
            if not _subscribers[key]:
                del _subscribers[key]
        _slots.release()
