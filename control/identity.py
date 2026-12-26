"""Per-request identity propagation for the read-only Team Management agent."""

import hmac
import json
import os
import re
import secrets
import threading
import time
from http.cookies import CookieError, SimpleCookie
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit

from studio_api import UPSTREAM_ERRORS, upstream

from . import personas

PATH = "/api/fusion/team"
RESOURCE = "/hcmRestApi/resources/11.13.18.05/workers"
# Synthetic identities exist only on the DEV side of the boundary.
DEMO = {
    "south": (
        "Linh Trần",
        "Hồ Chí Minh City",
        {"1001": "Nguyễn Minh Anh", "1002": "Trần Quốc Bảo"},
    ),
    "north": ("Hà Lê", "Hà Nội", {"2001": "Đỗ Thu Trang", "2002": "Lê Hoàng An"}),
}
_session_lock = threading.Lock()
_sessions = {}


def mode():
    selected = os.getenv("HCM_MODE", "dev")
    if selected == "fusion":
        return selected
    if (
        selected != "dev"
        or os.getenv("STUDIO_PROXY_SECRET")
        or any(
            os.getenv(key)
            for key in ("HCM_FUSION_ORIGIN", "HCM_MANAGER_ROLE", "HCM_WORKER_PRIVILEGE")
        )
    ):
        raise PermissionError()
    return selected


def one(headers, key):
    fields = (
        headers.get_all(key, [])
        if hasattr(headers, "get_all")
        else [headers.get(key, "")]
    )
    if len(fields) != 1 or not fields[0].strip():
        raise PermissionError()
    return fields[0].strip()


def claims(headers):
    """The SSO gateway validates the token and its binding to this user on every request."""
    secret = os.getenv("STUDIO_PROXY_SECRET")
    if not secret or not hmac.compare_digest(one(headers, "X-Studio-Secret"), secret):
        raise PermissionError()
    personas.unambiguous(headers)
    subject = one(headers, "X-Studio-Subject")
    personas.require(personas.human(headers))
    personas.require(subject != personas.policy()["service"]["subject"])
    role = os.getenv("HCM_MANAGER_ROLE")
    privilege = os.getenv("HCM_WORKER_PRIVILEGE")
    if not role or not privilege or one(headers, "X-Fusion-Token-Subject") != subject:
        raise PermissionError()
    for expected, key in [
        (role, "X-Studio-Roles"),
        (privilege, "X-Fusion-Privileges"),
        ("Team Management", "X-Studio-Teams"),
    ]:
        if expected not in {item.strip() for item in one(headers, key).split(",")}:
            raise PermissionError()
    scope = one(headers, "X-Fusion-Data-Scope")
    token = one(headers, "X-Fusion-User-Token")
    if not re.fullmatch(r"[A-Za-z0-9._~+/-]{1,12000}={0,2}", token):
        raise PermissionError()
    return {
        "subject": subject,
        "role": role,
        "privilege": privilege,
        "scope": scope,
    }, token


def worker(token, number):
    """A single GET for this user. Never forward arbitrary fields, URLs, errors, or links."""
    origin = urlsplit(os.environ.get("HCM_FUSION_ORIGIN", ""))
    if (
        origin.scheme != "https"
        or not origin.hostname
        or origin.username is not None
        or origin.password is not None
        or origin.port not in (None, 443)
        or origin.path not in ("", "/")
        or origin.query
        or origin.fragment
    ):
        raise PermissionError()
    query = urlencode(
        {
            "q": f"PersonNumber='{number}'",
            "fields": "PersonNumber;names:DisplayName",
            "onlyData": "true",
            "limit": 2,
        }
    )
    try:
        result = upstream("https://" + origin.hostname + RESOURCE + "?" + query, token)
    except HTTPError as exc:
        if exc.code in (401, 403, 404):
            raise PermissionError() from None
        raise
    # Reject ambiguous matches and redact every attribute outside the literal projection.
    if not isinstance(result, dict):
        raise PermissionError()
    rows = result.get("items")
    if not isinstance(rows, list) or len(rows) != 1 or result.get("hasMore"):
        raise PermissionError()
    row = rows[0]
    if not isinstance(row, dict) or row.get("PersonNumber") != number:
        raise PermissionError()
    names = row.get("names", [])
    if isinstance(names, dict):
        if names.get("hasMore"):
            raise PermissionError()
        names = names.get("items", [])
    if not isinstance(names, list) or len(names) != 1 or not isinstance(names[0], dict):
        raise PermissionError()
    name = names[0].get("DisplayName")
    if not isinstance(name, str) or not name.strip() or len(name) > 200:
        raise PermissionError()
    return {"number": number, "name": name}


def resolve(headers, body):
    env = mode()
    if not isinstance(body, dict):
        raise TypeError()
    command = body.get("command")
    if command not in ("session", "signin", "signout", "lookup"):
        raise ValueError()
    expected = {"command"}
    if command == "lookup":
        expected.add("number")
    if command == "signin" and env == "dev":
        expected.add("profile")
    if set(body) != expected:
        raise ValueError()
    cookie = None
    if env == "dev":
        jar = SimpleCookie(headers.get("Cookie", ""))
        current = jar.get("studio_team")
        sid = current.value if current else ""
        with _session_lock:
            now = time.monotonic()
            for key in list(_sessions):
                if _sessions[key][1] <= now:
                    del _sessions[key]
            if command in ("signin", "signout"):
                _sessions.pop(sid, None)
                if command == "signout":
                    return {"mode": "dev", "session": None}, ""
                profile = body["profile"]
                if profile not in DEMO:
                    raise ValueError()
                if len(_sessions) >= 512:
                    raise PermissionError()
                cookie = sid = secrets.token_hex(32)
                _sessions[sid] = (profile, now + 900)
            if sid not in _sessions:
                if command == "session":
                    return {"mode": "dev", "session": None}, None
                raise PermissionError()
            profile = _sessions[sid][0]
        subject, scope, visible = DEMO[profile]
        context = {
            "subject": subject,
            "scope": scope,
            "role": "Line Manager",
            "privilege": "Read team workers",
        }
    else:
        if command in ("signin", "signout"):
            raise PermissionError()
        context, token = claims(headers)
    result = {"mode": env, "session": context}
    if command == "lookup":
        number = body["number"]
        if not isinstance(number, str) or not re.fullmatch(r"[0-9]{1,16}", number):
            raise ValueError()
        if env == "dev":
            if number not in visible:
                raise PermissionError()
            person = {"number": number, "name": visible[number]}
        else:
            person = worker(token, number)
        result["worker"] = person
        result["reference"] = "HCM · workers · " + number
    return result, cookie


def handle(handler):
    cookie = None
    try:
        if handler.path != PATH:
            raise ValueError()
        if handler.command == "GET":
            body = {"command": "session"}
        else:
            size = int(handler.headers.get("Content-Length", "0"))
            if (
                not 0 < size <= 512
                or handler.headers.get_content_type() != "application/json"
                or handler.headers.get("Sec-Fetch-Site") == "cross-site"
            ):
                raise ValueError()
            body = json.loads(handler.rfile.read(size))
        result, cookie = resolve(handler.headers, body)
        status = 200
    except PermissionError:
        result, status = {"error": "Access denied"}, 403
    except (ValueError, TypeError, CookieError):
        result, status = {"error": "Invalid request"}, 422
    except UPSTREAM_ERRORS:
        result, status = {"error": "Fusion unavailable"}, 503
    data = json.dumps(result).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Cache-Control", "private, no-store")
    handler.send_header("Content-Length", str(len(data)))
    if cookie is not None:
        handler.send_header(
            "Set-Cookie",
            f"studio_team={cookie}; HttpOnly; Path={PATH}; SameSite=Strict; Max-Age={900 if cookie else 0}",
        )
    handler.end_headers()
    handler.wfile.write(data)
