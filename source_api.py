"""Bounded, read-only source adapters. No user-defined URLs, credentials or code."""

import base64
import json
import math
import os
import re
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from studio_api import NoRedirect, UPSTREAM_ERRORS, allowed, valid_url

GITHUB_REV = "c1ae94f8a20f7cc7f2a4360f24efcd285a675af6"
REPO = "giahao210704-cmd/fusion-agentic-app-mvp/CallAPI"
ORDER = json.loads((Path(__file__).parent / "data/CallAPI.json").read_text())
HF_ROWS = "https://datasets-server.huggingface.co/rows"


def read_json(url, authorization=None):
    headers = {"Accept": "application/json"}
    if authorization:
        headers["Authorization"] = authorization
    with build_opener(NoRedirect()).open(
        Request(url, headers=headers), timeout=12
    ) as r:
        data = r.read(1_048_577)
        if len(data) > 1_048_576:
            raise ValueError("Response too large")
        return json.loads(data), r.headers.get("X-Revision", "")[:80]


def scalar(value):
    return (
        value is None
        or type(value) is bool
        or type(value) is str
        and len(value) <= 250
        or type(value) in (int, float)
        and math.isfinite(value)
        and abs(value) <= 2**53 - 1
    )


def table(provider, reference, rows, revision=""):
    if (
        not isinstance(rows, list)
        or not rows
        or not all(isinstance(row, dict) for row in rows)
    ):
        raise ValueError("Expected records")
    columns = [
        key
        for key in rows[0]
        if key.strip() and len(key) <= 80 and all(scalar(row.get(key)) for row in rows)
    ][:8]
    if not columns:
        raise ValueError("No displayable columns")
    return {
        "provider": provider,
        "reference": reference,
        "revision": revision,
        "columns": columns,
        "rows": [[row.get(key) for key in columns] for row in rows[:25]],
    }


def field(body, name, pattern):
    value = body.get(name)
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ValueError(name)
    return value


def fetch_source(body, headers):
    provider = body.get("provider")
    if provider == "GitHub":
        return table(provider, REPO, [ORDER], GITHUB_REV)
    if provider == "Hugging Face":
        name = r"[\w-][\w.-]{0,95}"
        dataset = field(body, "dataset", name + "/" + name)
        config = field(body, "config", name)
        split = field(body, "split", name)
        query = urlencode(
            dict(dataset=dataset, config=config, split=split, offset=0, length=25)
        )
        payload, revision = read_json(HF_ROWS + "?" + query)
        rows = [r["row"] for r in payload["rows"][:25]]
        return table(provider, f"{dataset} · {config} / {split}", rows, revision)
    if provider == "ORDS":
        if not allowed(headers):
            raise PermissionError
        base = os.getenv("ORDS_BASE_URL", "").rstrip("/")
        username, password = os.getenv("ORDS_USER"), os.getenv("ORDS_PASSWORD")
        if not valid_url(base) or not username or not password or "?" in base:
            raise PermissionError
        po = field(body, "po", r"PO-[0-9]{1,18}")
        part = field(body, "part", r"header|lines")
        path = "/ords/fusion-agent/po/" + po + ("/lines" if part == "lines" else "")
        credential = base64.b64encode(f"{username}:{password}".encode()).decode()
        payload, revision = read_json(base + path, "Basic " + credential)
        rows = payload.get("items", [payload]) if isinstance(payload, dict) else payload
        if (
            not isinstance(rows, list)
            or not rows
            or any(
                not isinstance(r, dict) or r.get("po_number", po) != po for r in rows
            )
        ):
            raise ValueError("Unexpected order")
        if part == "header":
            rows = [{k: rows[0][k] for k in ORDER}]
        return table(provider, path, rows[:25], revision)
    raise ValueError("Unknown source")


class Source(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if (
                self.headers.get_content_type() != "application/json"
                or not 0 < length <= 2048
            ):
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError()
        except (ValueError, RecursionError):
            return Source.respond(
                self, 400, {"error": "Expected a JSON source request."}
            )
        try:
            result = fetch_source(body, self.headers)
        except PermissionError:
            return Source.respond(
                self,
                403,
                {
                    "error": "ORDS requires IAM authorization and a configured server connection."
                },
            )
        except HTTPError as exc:
            return Source.respond(
                self,
                502,
                {
                    "error": f"Source returned HTTP {exc.code}. Check access, dataset, config and split."
                },
            )
        except (KeyError, ValueError, TypeError, AttributeError):
            return Source.respond(
                self,
                422,
                {
                    "error": "Check the source fields. Expected non-empty rows with short scalar columns."
                },
            )
        except UPSTREAM_ERRORS:
            return Source.respond(
                self,
                502,
                {"error": "Data source unavailable. Check connectivity and retry."},
            )
        return Source.respond(self, 200, result)

    def respond(self, status, obj):
        content = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)
