"""Read-only tool bindings for a mapped, consistent Fusion snapshot."""

import json
from pathlib import Path
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .engine import DEFINITION, DataError, label, read_sources


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def load_gateway(base, snapshot_id, token_file, opener=None):
    """GET five projections from a tenant-controlled integration gateway."""
    url = urlsplit(base)
    if url.scheme != "https" or not url.hostname or url.username or url.query or url.fragment:
        raise DataError("Configure a valid HTTPS gateway.")
    if not snapshot_id or snapshot_id in (".", "..") or not token_file:
        raise DataError("Snapshot ID and a mounted token file are required.")
    snapshot_id = label(snapshot_id, "snapshot ID")
    try:
        token = Path(token_file).read_text().strip()
    except OSError as exc:
        raise DataError("Gateway identity unavailable.") from exc
    if not token:
        raise DataError("Gateway identity unavailable.")
    client = opener or build_opener(NoRedirect)

    def fetch(name):
        endpoint = f"{base.rstrip('/')}/snapshots/{quote(snapshot_id, safe='')}/{name}"
        req = Request(
            endpoint, headers={"Accept": "application/json", "Authorization": "Bearer " + token}
        )
        with client.open(req, timeout=6) as resp:
            data = resp.read(4_000_001)
            if len(data) > 4_000_000:
                raise DataError("Snapshot exceeds size limit.")
            payload = json.loads(data)
        if (
            not isinstance(payload, dict)
            or payload.get("snapshotId") != snapshot_id
            or payload.get("businessUnit") != DEFINITION["businessUnit"]
        ):
            raise PermissionError("Snapshot scope mismatch.")
        return payload["data"]

    return read_sources(fetch), snapshot_id
