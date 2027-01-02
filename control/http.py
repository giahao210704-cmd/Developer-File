"""DEV sessions and optional IAM reverse proxy gate for the workflow API."""

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, urlsplit

import oracledb

from . import operating, personas, workspace_events
from .applications import applications
from .engine import CAT, validate
from .retail_agent import answer
from .retail_feed import use_feed
from .storage import Conflict


def identity(headers, *, workspace=False, sample=False, business=False):
    secret = os.getenv("STUDIO_PROXY_SECRET")
    if not secret and workspace and (os.getenv("STUDIO_BUSINESS_POLICY_DIR") or os.getenv("STUDIO_FUSION_ORIGIN")):
        raise PermissionError()
    principal = "demo"
    if secret:
        personas.unambiguous(headers)
        if not hmac.compare_digest(headers.get("X-Studio-Secret", ""), secret):
            raise PermissionError()
        principal = headers.get("X-Studio-Subject", "").strip()
        roles = {r.strip() for r in headers.get("X-Studio-Roles", "").split(",")}
        teams = {t.strip() for t in headers.get("X-Studio-Teams", "").split(",")}
        if workspace and business:
            operating.business_identity(headers)
            return hashlib.sha256(("studio:" + principal).encode()).hexdigest(), None
        if workspace or sample:
            personas.require(personas.human(headers))
            personas.require(principal != personas.policy()["service"]["subject"])
        if sample:
            if not principal or not (
                (
                    "Studio" in teams
                    and roles.intersection({"Studio Designer", "Studio Explorer"})
                )
                or (
                    not use_feed()
                    and "Payables" in teams
                    and roles.intersection({"Payables Explorer", "Payables Designer"})
                )
            ):
                raise PermissionError()
            return None, None
        if workspace:
            # Business operators may only access the scoped business endpoint.
            # Snapshot storage, export and other Builder operations remain designer-only.
            granted = "Studio Designer" in roles
            if not principal or not granted or "Studio" not in teams:
                raise PermissionError()
            # IAM subject is stable across browsers. DEV remains session-private.
            return hashlib.sha256(("studio:" + principal).encode()).hexdigest(), None
        if not principal or "Payables" not in teams:
            raise PermissionError()
        personas.check_channel(headers)
    elif os.getenv("WORKFLOW_STORE") == "adb" or (sample and use_feed()):
        raise PermissionError()
    if sample:
        return None, None
    cookie = SimpleCookie(headers.get("Cookie", "")).get("studio_dev")
    token = (
        cookie.value
        if cookie and re.fullmatch("[0-9a-f]{64}", cookie.value)
        else secrets.token_hex(32)
    )
    return hashlib.sha256((principal + ":" + token).encode()).hexdigest(), token


def authorize(headers, body):
    """Only preconfigured runs are available to a runtime-only proxy identity."""
    if not os.getenv("STUDIO_PROXY_SECRET"):
        return
    personas.workflow(headers, body, CAT["graph"])


def dispatch(handler, *, connection_check=False, workspace=False, sample=False):
    token = None
    try:
        business = workspace and "business" in parse_qs(urlsplit(handler.path).query)
        owner, token = identity(handler.headers, workspace=workspace, sample=sample, business=business)
        if business and handler.command=="GET":
            params = parse_qs(urlsplit(handler.path).query)
            if params.get("watch") == ["1"]:
                if len(params["business"]) != 1 or len(params.get("site", ["0"])) != 1:
                    raise ValueError()
                return workspace_events.subscribe(handler, owner, params["business"][0],
                                                  int(params.get("site", ["0"])[0]))
        store = handler.server.runs
        if sample:
            if handler.command == "POST":
                size = int(handler.headers.get("Content-Length", 0))
                if (
                    handler.headers.get_content_type() != "application/json"
                    or not 0 < size <= 8192
                ):
                    raise ValueError()
                result = answer(store, json.loads(handler.rfile.read(size)))
            else:
                result = store.retail(
                    parse_qs(urlsplit(handler.path).query)["source"][0]
                )
        elif workspace:
            result = applications(handler, owner, store)
        elif connection_check:
            result = store.check()
        elif handler.command == "GET":
            result = {"runs": store.latest(owner), "storage": store.backend}
            if personas.all_metrics(handler.headers):
                result["teamMetrics"] = store.team_metrics()
        else:
            size = int(handler.headers.get("Content-Length", 0))
            if (
                handler.headers.get_content_type() != "application/json"
                or not 0 < size <= 96000
            ):
                raise ValueError()
            body = json.loads(handler.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError()
            authorize(handler.headers, body)
            if body["command"] == "validate":
                validate(body["graph"])
                result = {"valid": True}
            else:
                result = store.save(owner, body)
        status = 200
    except PermissionError:
        status, result = (
            403,
            {"error": "Workflow access denied. Check session, role and team."},
        )
    except Conflict:
        status, result = (
            409,
            {
                "error": "Retail data changed. Refresh the workspace."
                if sample
                else "Run changed. Reload it from history."
            },
        )
    except (TypeError, ValueError, KeyError, AttributeError, RecursionError) as exc:
        status, result = (
            422,
            {
                "error": str(exc)
                if not workspace
                and not sample
                and type(exc) == ValueError
                and "literal" not in str(exc)
                and str(exc)
                else "Invalid workflow input."
            },
        )
    except (sqlite3.Error, oracledb.Error, RuntimeError, OSError):
        status, result = (
            503,
            {"error": "Workflow store unavailable. Verify the database configuration."},
        )
    if (status==200 and business and handler.command=="POST" and
            handler.headers.get("Accept")=="text/event-stream" and "widget" in result
            and "text" in result):
        # Stream only authorized, validated output. No unverified provider fragments.
        handler.send_response(200)
        if token:
            handler.send_header("Set-Cookie","studio_dev="+token+"; HttpOnly; Path=/api/fusion; SameSite=Strict; Max-Age=28800")
        handler.send_header("Content-Type","text/event-stream; charset=utf-8")
        handler.send_header("Cache-Control","private, no-store, no-transform")
        handler.send_header("X-Accel-Buffering","no")
        handler.send_header("Connection","close")
        handler.end_headers()
        handler.close_connection=True
        def emit(kind,value):
            payload=json.dumps({"type":kind,"value":value},ensure_ascii=False)
            handler.wfile.write(("data: "+payload+"\n\n").encode())
            handler.wfile.flush()
        try:
            emit("context",dict(result,text=""))
            for part in re.findall(r".{1,36}",result["text"],flags=re.S):
                emit("delta",part)
            emit("done",result["stateRevision"])
        except (OSError,UnicodeError):
            pass
        return
    data = json.dumps(result).encode()
    handler.send_response(status)
    if token:
        secure = "; Secure" if os.getenv("STUDIO_PROXY_SECRET") else ""
        handler.send_header(
            "Set-Cookie",
            "studio_dev="
            + token
            + "; HttpOnly; Path=/api/fusion; SameSite=Strict; Max-Age=28800"
            + secure,
        )
    handler.send_header("Cache-Control", "private, no-store")
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)
