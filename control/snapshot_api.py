"""Workspace read API v1. The existing gateway embeds this ASGI route next to legacy commands."""

import asyncio
from datetime import datetime, timezone
from email.message import Message
import json
import sqlite3
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import oracledb
from pydantic import BaseModel, ConfigDict, Field

from . import personas, widgets
from .business_state import Workspace
from .http import identity
from .operating import access_for
from .pillars import records, FIXTURE
from .storage import Conflict

PREFIX = "/api/fusion/v1/workspaces/"
Domain = Literal["erp", "scm", "talent", "cx"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Read(Strict):
    site: int = Field(ge=0)
    recordId: str = Field(min_length=1, max_length=64)
    stateRevision: int = Field(ge=0)
    locale: Literal["vi-VN", "en-US", "ar-AE", "ja-JP"] = "en-US"
    widgetId: str | None = Field(default=None, min_length=1, max_length=96)
    operation: Literal["read", "detail", "export"] = "read"


class Point(Strict):
    label: str = Field(min_length=1, max_length=160)
    value: float | int
    baseline: float | int | None = None
    recordId: str | None = None
    detail: str | None = None
    target: str | None = None
    status: Literal["pending", "ok", "alert"] | None = None


class Panel(Strict):
    widgetId: str
    patternId: Literal[
        "cardWidget",
        "chartWidget",
        "messageListWidget",
        "changeListWidget",
        "multiRecordWidget",
        "recordWidget",
        "sankeyWidget",
    ]
    source: Literal["database", "workspace", "sample", "workflow", "invalid", "missing", "stale"]
    points: list[Point] = Field(max_length=200)
    reviewed: bool | None = None
    revision: int | None = None
    validUntil: int | None = None


class Snapshot(Strict):
    version: Literal[1]
    readAt: datetime
    domain: Domain
    site: int
    stateRevision: int
    recordId: str
    panels: list[Panel] = Field(max_length=40)


def read(store, headers, domain, query):
    if headers.get("Sec-Fetch-Site") == "cross-site":
        raise PermissionError()
    owner, token = identity(headers, workspace=True, business=True)
    access = access_for(headers, domain)
    if access.machine or query.site >= (len(FIXTURE["sites"]) if domain == "scm" else 1):
        raise PermissionError()
    allowed = [r for r in records(domain, query.site) if access.permits(query.site, r["id"])]
    if not any(r["id"] == query.recordId for r in allowed):
        raise PermissionError()
    grants = personas.values(headers, "X-Fusion-Privileges") if access.scope is not None else None
    with store.transaction() as cur:
        state = Workspace(cur, owner, domain, query.site)
        if query.stateRevision != state.revision:
            raise Conflict()
        result = widgets.handle(
            cur,
            owner,
            access,
            domain,
            query.site,
            state.apply(allowed),
            state.revision,
            query.model_dump(exclude_none=True),
            grants,
        )
        if Workspace(cur, owner, domain, query.site).revision != state.revision:
            raise Conflict()
        return Snapshot(version=1, readAt=datetime.now(timezone.utc), **result), token


def create_app(store):
    app = FastAPI(
        title="Workspace snapshots",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        redirect_slashes=False,
    )

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        # Pydantic's default validation error includes input values.
        return JSONResponse(status_code=422, content={"detail": "Invalid read request"})

    @app.post(
        PREFIX + "{domain}/snapshot",
        response_model=Snapshot,
        response_model_exclude_none=True,
        responses={
            422: {"description": "Invalid read request"},
            403: {"description": "Access denied"},
            409: {"description": "Refresh the workspace"},
            503: {"description": "Storage unavailable"},
        },
    )
    def snapshot(domain: Domain, query: Read, request: Request, response: Response):
        """Read an authorized widget set at the caller's current workspace revision."""
        headers = Message()
        for key, value in request.headers.raw:
            headers[key.decode("latin-1")] = value.decode("latin-1")
        try:
            result, token = read(store, headers, domain, query)
        except PermissionError:
            raise HTTPException(403, "Access denied") from None
        except (TypeError, ValueError):
            raise HTTPException(422, "Invalid read request") from None
        except Conflict:
            raise HTTPException(409, "Refresh the workspace") from None
        except (oracledb.Error, sqlite3.Error, RuntimeError, OSError):
            raise HTTPException(503, "Storage unavailable") from None
        if token:
            response.set_cookie(
                "studio_dev", token, httponly=True, samesite="strict", path="/api/fusion", max_age=28800
            )
        response.headers["Cache-Control"] = "private, no-store"
        return result

    return app


def serve(handler):
    """Bridge bounded JSON reads to ASGI. Never forward external ASGI state or credentials in a URL."""
    url = urlsplit(handler.path)
    if (
        url.query
        or handler.headers.get_content_type() != "application/json"
        or handler.headers.get("Transfer-Encoding")
    ):
        return handler.reply(400, {})
    lengths = handler.headers.get_all("Content-Length", [])
    if (
        len(lengths) != 1
        or not lengths[0].isdigit()
        or len(lengths[0]) > 4
        or not 0 < int(lengths[0]) <= 4096
    ):
        return handler.reply(413, {})
    payload = handler.rfile.read(int(lengths[0]))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "method": "POST",
        "path": url.path,
        "scheme": "http",
        "http_version": "1.1",
        "query_string": b"",
        "headers": [
            (k.lower().encode("ascii"), v.encode("latin-1")) for k, v in handler.headers.items()
        ],
    }

    async def receive():
        return {"type": "http.request", "body": payload, "more_body": False}

    async def send(event):
        if event["type"] == "http.response.start":
            handler.send_response(event["status"])
            for k, v in event["headers"]:
                handler.send_header(k.decode("ascii"), v.decode("latin-1"))
            handler.end_headers()
        elif event["type"] == "http.response.body":
            handler.wfile.write(event.get("body", b""))

    asyncio.run(handler.server.snapshots(scope, receive, send))


if __name__ == "__main__":
    print(json.dumps(create_app(None).openapi(), indent=2, sort_keys=True))
