"""Shared widget registry and bounded data projections. No client-provided SQL or tool paths."""

from collections import Counter
from datetime import datetime, timezone
import time
import json
from pathlib import Path
import math
import uuid

from . import enterprise, experts
from .operating import TEAMS

ROOT = Path(__file__).resolve().parents[1]
GROUPS = json.loads((ROOT / "data/widgets.json").read_text(encoding="utf8"))
SAMPLES = json.loads(Path(__file__).with_name("widget_samples.json").read_text(encoding="utf8"))
KINDS = {
    "cardWidget",
    "chartWidget",
    "messageListWidget",
    "multiRecordWidget",
    "changeListWidget",
    "recordWidget",
    "sankeyWidget",
}
REGISTRY = {}
for group in GROUPS:
    for widget in group["widgets"]:
        wid = widget["widgetId"]
        if (
            wid in REGISTRY
            or widget["workspace"] != TEAMS[group["domain"]]
            or not wid.startswith(widget["workspace"].lower() + "." + group["id"] + ".")
            or widget["patternId"] not in KINDS
            or widget["permissions"] != [wid + ".read"]
            or widget["dataSource"] != {"type": "business_tool", "tool": "get_" + wid.replace(".", "_")}
        ):
            raise ValueError("Invalid registry entry")
        experts.validate(group["domain"], widget["topicId"])
        REGISTRY[wid] = group, widget


def number(value):
    return type(value) in (int, float) and abs(value) < 1e15 and math.isfinite(value)


def validate_points(wid, points):
    """Validate the full snapshot before publishing any point, including Sankey cycle detection."""
    kind = REGISTRY[wid][1]["patternId"]
    if not isinstance(points, list) or len(points) > 200 or (kind == "recordWidget" and len(points) > 1):
        raise ValueError("Invalid point count")
    edges = {}
    for p in points:
        if (
            not isinstance(p, dict)
            or p.keys() - {"label", "value", "baseline", "status", "target", "recordId", "detail"}
            or not number(p.get("value"))
            or not isinstance(p.get("label"), str)
            or not p["label"].strip()
            or any(
                not isinstance(p[k], str) or not 1 <= len(p[k]) <= 160
                for k in p.keys() - {"value", "baseline"}
            )
            or p.get("status", "ok") not in ("pending", "ok", "alert")
            or (("baseline" in p or kind == "changeListWidget") and not number(p.get("baseline")))
            or ("target" in p) != (kind == "sankeyWidget")
        ):
            raise ValueError("Invalid widget point")
        if kind == "sankeyWidget":
            if p["value"] <= 0:
                raise ValueError("Non-positive flow")
            edges.setdefault(p["label"], set()).add(p["target"])
    while edges:
        sources = set(edges).difference(*edges.values())
        if not sources:
            raise ValueError("Cyclic flow")
        for label in sources:
            del edges[label]
    return points


def projections(domain, rows, cases, objects, vi):
    def row(r, value, **extra):
        return dict(
            label=r.get("vi", r["name"]) if vi else r["name"], recordId=r["id"], value=value, **extra
        )

    out = {}
    if domain == "scm":
        stock = [
            row(
                r,
                r["stock"],
                baseline=r["target"],
                detail=r["id"],
                status="alert" if r["stock"] < r["target"] else "ok",
            )
            for r in rows
        ]
        out["scm.inventory.stock_level"] = stock
        out["scm.inventory.reorder_point"] = stock
        # Demand to order is separate from an inventory receipt.
        out["scm.procurement.supplier_risk"] = [
            row(r, r["quantity"], detail=r["supplier"], status="alert") for r in rows if r["quantity"]
        ]
    if domain == "erp":
        out["erp.accounting.period_close"] = [
            row(r, r["count"], status="alert" if r["count"] else "ok") for r in rows
        ]
        out["erp.risk.financial_exceptions"] = out["erp.accounting.period_close"]
        out["erp.risk.transaction_alerts"] = [
            p for p in out["erp.accounting.period_close"] if p["value"]
        ]
        out["erp.risk.approval_queue"] = [
            dict(label=c["subject"], value=1, status="pending") for c in cases if c["phase"] == "waiting"
        ][:200]
    if domain == "talent":
        departments = Counter(r["department"] for r in rows)
        out["hcm.core.department_records"] = [
            dict(label=dept, value=count) for dept, count in sorted(departments.items())
        ]
        out["hcm.core.organization_chart"] = [
            dict(label="Workforce" if not vi else "Nhân sự", target=dept, value=count)
            for dept, count in sorted(departments.items())
        ]
        out["hcm.core.employee_records"] = [row(r, 1, detail=r["department"], status="ok") for r in rows]
        out["hcm.workforce.shift_schedule"] = [row(r, 1, detail=r["shift"], status="ok") for r in rows]
    if domain == "cx":
        out["cx.cpq.discount_analysis"] = [
            row(r, r["discount"], baseline=r.get("priorDiscount", r["discount"])) for r in rows
        ]
        out["cx.sales.opportunities"] = [
            row(
                r,
                r["amount"],
                detail=str(r["probability"]) + "%",
                status="alert" if r["probability"] < 30 else "pending",
            )
            for r in rows
        ]
    for key, kind in (("cx.cpq.quotations", "Quote"), ("erp.ap.invoice_queue", "Invoice")):
        matches = [
            dict(label=o["title"], value=o["data"]["value"] / 1e6, status="ok")
            for o in objects
            if o["kind"] == kind and number(o["data"].get("value"))
        ]
        if matches:
            out[key] = matches[:200]
    return out


def panels(domain, rows, cases, objects, facts, demo, vi=False, authorized=None, metadata=None):
    # The existing workspace rows in this DEV build are illustrative. Delegated
    # identities see imported facts and real review objects only.
    live = projections(domain, rows if demo else [], cases, objects, vi)
    result = []
    for key, (g, w) in REGISTRY.items():
        if g["domain"] != domain or (authorized is not None and key not in authorized):
            continue
        points, source = [], "missing"
        try:
            if key in facts:
                points, source = facts[key], "database"
            elif key in live and (demo or live[key] or key == "erp.risk.approval_queue"):
                points, source = live[key], (
                    "workflow"
                    if key in {"erp.risk.approval_queue", "cx.cpq.quotations", "erp.ap.invoice_queue"}
                    else "workspace"
                )
            elif demo and key in SAMPLES:
                points, source = SAMPLES[key], "sample"
            validate_points(key, points)
        except ValueError:
            points, source = [], "invalid"
        meta = (metadata or {}).get(key, {})
        if "validUntil" in meta and meta["validUntil"] <= time.time():
            source, points = "stale", []
        result.append(dict(widgetId=key, patternId=w["patternId"], source=source, points=points, **meta))
    # Align on period, never combine samples and operational data. A single
    # result serves the chart, detail sheet, advisor and export.
    by_id = {p["widgetId"]: p for p in result}
    for metric, ref in (
        ("erp.overview.revenue", "erp.overview.operating_profit"),
        ("hcm.planning.labor_demand", "hcm.overview.headcount"),
    ):
        if metric not in by_id or ref not in by_id:
            continue
        left, right = by_id[metric], by_id[ref]
        if (left["source"] == right["source"] and left.get("reviewed") == right.get("reviewed")
                and left["source"] in ("database", "sample", "workspace")):
            lookup = {p["label"]: p["value"] for p in right["points"]}
            left["points"] = [
                (
                    dict(
                        p,
                        baseline=(
                            p["value"] - lookup[p["label"]] if domain == "erp" else lookup[p["label"]]
                        ),
                    )
                    if p["label"] in lookup and not (left.get("reviewed") and "baseline" in p)
                    else p
                )
                for p in left["points"]
            ]
    return result


def offline_snapshot(domain, site):
    from .pillars import records

    return dict(
        domain=domain,
        site=site,
        stateRevision=0,
        panels=panels(domain, records(domain, site), [], [], {}, True),
    )


def read_facts(cur, owner, domain, site, record, authorized):
    cur.execute(
        """SELECT widget_id,payload,revision FROM studio_widget_fact
        WHERE owner_id=:own AND pillar=:p AND site_no=:s AND record_id=:r""",
        dict(own=owner, p=domain, s=site, r=record),
    )
    facts, metadata = {}, {}
    for key, raw, revision in cur:
        if key not in authorized:
            continue
        try:
            payload = enterprise.decode(raw)
            if (
                not isinstance(payload, dict)
                or payload.get("version") != REGISTRY[key][1]["version"]
                or payload.get("unit") != REGISTRY[key][1]["config"]["unit"]
            ):
                raise ValueError()
            points = validate_points(key, payload.get("points"))
            if any(p.get("recordId", record) != record for p in points):
                raise ValueError()
            expires = payload.get("validUntil")
            if expires is not None and type(expires) is not int:
                raise ValueError()
            metadata[key] = {"revision": revision}
            if payload.get("origin") == "review":
                metadata[key]["reviewed"] = True
            if expires is not None:
                metadata[key]["validUntil"] = expires
            facts[key] = points
        except (ValueError, TypeError):
            facts[key] = None
    return facts, metadata


def audit(cur, owner, domain, site, key, operation):
    cur.execute(
        """INSERT INTO studio_widget_access VALUES(:eid,:own,:p,:s,:wid,:op,:ts)""",
        dict(
            eid=uuid.uuid4().hex,
            own=owner,
            p=domain,
            s=site,
            wid=key,
            op=operation,
            ts=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        ),
    )


def handle(cur, owner, access, domain, site, rows, revision, data, grants=None):
    key = data.get("widgetId")
    record = data.get("recordId", rows[0]["id"])
    if (
        access.machine
        or data.get("domain", domain) != domain
        or not isinstance(record, str)
        or record not in {r["id"] for r in rows}
        or not access.permits(site, record)
    ):
        raise PermissionError()
    if key is not None and (
        not isinstance(key, str) or key not in REGISTRY or REGISTRY[key][0]["domain"] != domain
    ):
        raise PermissionError()
    op = data.get("operation", "read")
    if op not in ("read", "analysis", "export", "detail") or (op != "read" and key is None):
        raise ValueError()
    if any(k in data for k in ("sql", "tool", "patternId", "dataSource", "points", "permissions")):
        raise ValueError()
    authorized = {
        wid
        for wid, (g, w) in REGISTRY.items()
        if g["domain"] == domain
        and (
            access.scope is None
            or (
                grants
                and (TEAMS[domain] + "_WIDGET_READ" in grants or set(w["permissions"]).issubset(grants))
            )
        )
    }
    if not authorized or (key and key not in authorized):
        raise PermissionError()
    facts, metadata = read_facts(cur, owner, domain, site, record, authorized)
    book = enterprise.inbox(cur, domain, site, access, owner)
    vi = str(data.get("locale", "")).startswith("vi")
    all_panels = panels(
        domain, rows, book["cases"], book["objects"], facts, access.scope is None, vi, authorized, metadata
    )
    base = dict(domain=domain, site=site, stateRevision=revision, recordId=record)
    audit(cur, owner, domain, site, key or "*", op)
    if key is None:
        return dict(base, panels=all_panels)
    group, w = REGISTRY[key]
    panel = next(p for p in all_panels if p["widgetId"] == key)
    if op == "export" and panel["source"] in ("stale", "missing", "invalid"):
        from .storage import Conflict

        raise Conflict()
    if op != "analysis":
        return dict(base, panels=[panel])
    title = w["vi" if vi else "title"]
    points = panel["points"]
    note = group["advice"][int(vi)]
    if not points:
        text = title + (" · Chưa có số liệu khả dụng." if vi else " · No data available.")
        if panel["source"] == "stale":
            text = title + (
                " · Dữ liệu đã hết hạn. Cần đồng bộ lại."
                if vi
                else " · Snapshot expired. Refresh the source."
            )
    else:

        def fmt(n):
            unit = w["config"]["unit"]
            if unit == "M" and abs(n) >= 1000:
                unit, n = "B", n / 1000
            suff = {
                "B": ("B ₫", " tỷ ₫"),
                "M": ("M ₫", " triệu ₫"),
                "USD": ("M USD", " triệu USD"),
                "n": ("", ""),
            }
            amount = f"{n:,.3f}".rstrip("0").rstrip(".")
            if vi:
                amount = amount.translate(str.maketrans(".,", ",."))
            return amount + suff.get(unit, (unit, unit))[int(vi)]

        p = (
            points[-1]
            if w["config"].get("chartType") in ("line", "bar")
            else next((r for r in points if r.get("status") == "alert"), points[0])
        )
        p = next((point for point in points if point.get("recordId") == record), p)
        text = f"{title} · {p['label']} — {fmt(p['value'])}"
        if "target" in p:
            text += " → " + p["target"]
        if "baseline" in p:
            label = {
                "erp.overview.revenue": (". Operating cost ", ". Chi phí hoạt động "),
                "cx.overview.revenue": (". Forecast ", ". Dự báo "),
                "hcm.planning.labor_demand": (". Headcount ", ". Nhân sự hiện có "),
                "scm.demand.demand_forecast": (". Available inventory ", ". Hàng khả dụng "),
            }.get(key, (" vs ", " so với "))
            text += label[int(vi)] + fmt(p["baseline"])
        if key == "scm.inventory.stock_level" and "baseline" in p:
            gap = max(0, p["baseline"] - p["value"])
            actual, threshold = fmt(p["value"]), fmt(p["baseline"])
            text = f"{record} · {p['label']} — " + (
                f"Tồn kho {actual}, ngưỡng {threshold}. "
                + (f"Thiếu {fmt(gap)} sản phẩm." if gap else "Đã đủ hàng.")
                if vi
                else f"On hand {actual}, threshold {threshold}. "
                + (f"Short by {fmt(gap)} units." if gap else "Stock is sufficient.")
            )
        else:
            text += ". " + note
    return dict(base, widget=panel, text=text)
