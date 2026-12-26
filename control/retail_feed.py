"""Bounded, versioned retail aggregates. No notebook code is evaluated here."""

import csv
import hashlib
import io
import json
import os
import re
import tempfile
import unicodedata
from pathlib import Path

COLUMNS = ("district", "city", "revenue_bn", "stock_risk", "readiness", "fulfilment")
NETWORK = "Vietnam retail network"
SOURCES = (NETWORK, "Hà Nội", "Hồ Chí Minh City", "Đà Nẵng")
MAX_BYTES = 65536


def use_feed():
    selected = os.getenv("STUDIO_RETAIL_SOURCE", "sample")
    if selected not in ("sample", "jupyter"):
        raise RuntimeError("Unknown retail source.")
    return selected == "jupyter"


def normalize(rows):
    if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
        raise ValueError("Expected between 1 and 100 district aggregates.")
    result = []
    seen = set()
    for index, row in enumerate(rows, start=2):
        if (
            not isinstance(row, list)
            or len(row) != len(COLUMNS)
            or not isinstance(row[0], str)
        ):
            raise ValueError(f"Unexpected columns on row {index}.")
        name, city, revenue, *counts = [
            unicodedata.normalize("NFC", str(v).strip()) for v in row
        ]
        if (
            not re.fullmatch(r"[^\W_][\w .'-]{0,79}", name)
            or name.casefold() in seen
            or city not in SOURCES[1:]
            or not re.fullmatch(r"[0-9]{1,7}(?:\.[0-9]{1,2})?", revenue)
            or any(not re.fullmatch(r"[0-9]{1,8}", n) for n in counts)
            or max(map(int, counts[1:])) > 100
        ):
            raise ValueError(f"Invalid or duplicate district aggregate on row {index}.")
        seen.add(name.casefold())
        result.append([name, city, float(revenue), *map(int, counts)])
    return sorted(result, key=lambda row: (-row[2], row[0]))


def parse_export(raw):
    if len(raw) > MAX_BYTES:
        raise ValueError("Export exceeds 64 KiB.")
    reader = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
    if tuple(next(reader, [])) != COLUMNS:
        raise ValueError("Expected exactly " + ",".join(COLUMNS))
    return normalize(list(reader))


def export_frame(frame, destination):
    """Jupyter adapter for a pre-aggregated pandas DataFrame, never a raw HR table."""
    raw = frame.to_csv(index=False).encode("utf-8")
    rows = parse_export(raw)
    path = Path(destination)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        try:
            tmp.write(raw)
            tmp.flush()
            os.fsync(tmp.fileno())
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    return len(rows)


def encode(rows):
    payload = json.dumps(normalize(rows), ensure_ascii=False, separators=(",", ":"))
    return payload, hashlib.sha256(payload.encode()).hexdigest()


def read_feed(cursor, source):
    cursor.execute("SELECT revision,payload FROM studio_retail_feed WHERE slot=1")
    item = cursor.fetchone()
    if not item or not item[0] or not item[1]:
        raise RuntimeError("Missing retail snapshot.")
    revision, payload = item
    try:
        if hasattr(payload, "read"):
            payload = payload.read(1, MAX_BYTES + 1)
        if len(payload) > MAX_BYTES:
            raise ValueError()
        rows = normalize(json.loads(payload))
        if encode(rows)[1] != revision:
            raise ValueError()
    except (ValueError, TypeError, RecursionError) as error:
        raise RuntimeError("Invalid retail snapshot.") from error
    selected = [row for row in rows if source == NETWORK or row[1] == source]
    if not selected:
        raise RuntimeError("No data for this source.")
    return {"revision": revision, "rows": selected}
