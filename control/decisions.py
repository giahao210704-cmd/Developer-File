"""Validated case lifecycle. Proposals, approvals and signatures never come from an LLM."""

import base64
from datetime import datetime, timezone
from contextlib import ExitStack
from hashlib import sha256
import json
import re
from pathlib import Path
from threading import Lock

_font_lock = Lock()
from io import BytesIO

from . import enterprise, experts
from .business_state import Workspace
from .decision_rules import BY_TOPIC, PLAYBOOKS, PRODUCTS, catalog
from .personas import require
from .storage import Conflict
from .workspace_events import after_commit


def text(value, limit=100):
    if not isinstance(value, str) or not value.strip() or not value.isprintable() or len(value) > limit:
        raise ValueError()
    return value.strip()


def integer(value, low=0, high=100000000):
    if type(value) != int or not low <= value <= high:
        raise ValueError()
    return value


def plan(domain, site, record, body):
    topic = experts.validate(domain, body["topicId"])
    block = BY_TOPIC[topic["id"]]
    rule = PLAYBOOKS[domain, block]
    method = rule["method"]
    inputs = body["inputs"]
    if not isinstance(inputs, dict):
        raise ValueError()
    fields = {"subject", "a", "b"}
    if method == "quote":
        fields.update(("sku", "months", "units", "consent", "need"))
    if set(inputs) != fields:
        raise ValueError()
    title = text(inputs["subject"], 80)
    a, b = integer(inputs["a"]), integer(inputs["b"])
    if (not a and not b) or (method in ("coverage", "conversion", "defects") and (a > b or not b)):
        raise ValueError()
    derived = {}
    if method == "quote":
        sku = text(inputs["sku"])
        if sku not in PRODUCTS:
            raise ValueError()
        item = PRODUCTS[sku]
        units = integer(inputs["units"], 1, 10000)
        months = integer(inputs["months"], 1, 60)
        integer(a, 1)
        integer(b, 0, 50)
        if type(inputs["consent"]) != bool:
            raise ValueError()
        need = text(inputs["need"], 160)
        gross = item["price"] * units * months
        value = gross * (100 - b) // 100
        cost = item["cost"] * units * months
        margin = round(100 * (value - cost) / value, 2)
        flags = []
        if value > a * 1000000:
            flags.append("budget")
        if cost * 100 > 80 * value:
            flags.append("margin")
        if b > 20:
            flags.append("discount")
        derived = dict(
            product=item["name"],
            sku=sku,
            unitPrice=item["price"],
            gross=gross,
            cost=cost,
            profit=value - cost,
            margin=margin,
            flags=flags,
            need=need,
        )
        level = "now" if flags else "next"
    else:
        if method == "margin" and a == 0:
            raise ValueError()
        if method == "absolute":
            value = abs(a - b)
        elif method == "margin":
            value = round((a - b) * 100 / a, 2)
        elif method in ("coverage", "defects", "conversion"):
            value = round(100 * a / b, 2)
        else:
            value = max(0, a - b)
        # Explicit operational thresholds, not rankings of people.
        if method in ("coverage", "conversion", "margin"):
            goal = {"coverage": 95, "conversion": 30, "margin": 20}[method]
            level = "now" if value < goal * 0.8 else "next" if value < goal else "watch"
            derived["target"] = goal
        elif method == "defects":
            level = "now" if value > 3 else "next" if value else "watch"
        else:
            level = "watch" if not value else "now" if value >= max(a, b) * 0.1 else "next"
    return dict(
        domain=domain,
        site=site,
        recordId=record["id"],
        sourceName=record["name"],
        subject=title,
        topicId=topic["id"],
        block=block,
        inputs=inputs,
        agent=topic["specialist"],
        value=value,
        level=level,
        details=derived,
    )


def snapshot(domain, site, rows, cur, owner, record_id):
    row = next((r for r in rows if r["id"] == record_id), None)
    require(row is not None)
    state = Workspace(cur, owner, domain, site)
    return state.apply([row])[0]


def stamp(case, row):
    return sha256(json.dumps([row, case], sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def report(case):
    from reportlab.pdfgen import canvas
    from reportlab.lib.utils import simpleSplit
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    with _font_lock:
        if "StudioLatin" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(
                TTFont("StudioLatin", str(Path(__file__).parent / "assets" / "StudioLatin.ttf"))
            )
    buf = BytesIO()
    pdf = canvas.Canvas(buf, pagesize=(595, 842))
    info = case["details"]
    rule = PLAYBOOKS[case["domain"], case["block"]]
    pdf.setTitle("Fusion | " + case["runId"])
    pdf.setFillColorRGB(0.03, 0.19, 0.24)
    pdf.rect(0, 726, 595, 116, fill=1, stroke=0)
    pdf.setFillColorRGB(1, 1, 1)
    pdf.setFont("Helvetica-Bold", 21)
    pdf.drawString(
        40, 784, "Cloud services proposal" if info.get("sku") else rule["title"].split("|")[0]
    )
    pdf.setFont("Helvetica", 11)
    pdf.drawString(40, 754, "Fusion DEV    /    " + case["phase"].upper() + "    /    " + case["runId"])
    values = [
        ("Subject", case["subject"]),
        ("Reference", case["sourceName"]),
        ("Prepared by", case["agent"]),
    ]
    if info.get("sku"):
        i = case["inputs"]
        values.extend(
            [
                ("Requirements", info["need"]),
                ("Product", info["product"]),
                ("Price per month", f'{info["unitPrice"]:,} VND'),
                ("Units", i["units"]),
                ("Months", i["months"]),
                ("Subtotal", f'{info["gross"]:,} VND'),
                ("Discount", str(i["b"]) + "%"),
                ("Net total", f'{case["value"]:,} VND'),
            ]
        )
    else:
        values.extend(
            (label.split("|")[0], case["inputs"][key]) for label, key in zip(rule["fields"], ("a", "b"))
        )
        values.append(
            (rule["metric"].split("|")[0], str(case["value"]) + " " + rule["unit"].split("|")[0])
        )
    if case.get("contract"):
        values.append(("Agreement", case["contract"]))
    y = 684
    for k, v in values:
        pdf.setFillColorRGB(0.11, 0.23, 0.27)
        pdf.setFont("Helvetica", 11)
        pdf.drawString(40, y, k)
        pdf.setFont("StudioLatin", 11)
        for line in simpleSplit(str(v), "StudioLatin", 11, 346):
            while line:
                n = len(line)
                while n > 1 and pdf.stringWidth(line[:n], "StudioLatin", 11) > 346:
                    n -= 1
                pdf.drawString(200, y, line[:n])
                line = line[n:]
                y -= 16
        pdf.setStrokeColorRGB(0.84, 0.88, 0.89)
        pdf.line(40, y, 553, y)
        y -= 24
    pdf.setFont("Helvetica", 10)
    pdf.drawString(40, 48, "DEV preview only. No message sent. No legal or tax document created.")
    pdf.save()
    return {"pdf": base64.b64encode(buf.getvalue()).decode()}


def apply_objects(cur, case, owner):
    rule = PLAYBOOKS[case["domain"], case["block"]]
    inp, details = case["inputs"], case["details"]

    def create(kind, pillar, values, identity=None):
        oid = enterprise.put(cur, owner, case, kind, pillar, values, identity)
        case["objects"].append(oid)
        return oid

    if rule["method"] != "quote":
        values = {
            "name": case["subject"],
            "value": case["value"],
            "topic": case["topicId"],
            "a": inp["a"],
            "b": inp["b"],
        }
        # These are review records, not automatic postings or employment decisions.
        kind = rule["kind"]
        create(kind, case["domain"], values)
        return
    if case["phase"] == "approved":
        # Use the exact normalized account identifier across deals within the same owner and site.
        from unicodedata import normalize

        name = normalize("NFC", case["subject"]).strip()
        key = sha256((str(case["site"]) + "|" + name).encode()).hexdigest()[:24]
        customer = create("Customer", "cx", {"name": name}, "CUS-" + key)
        lead = create("Lead", "cx", {"customer": customer, "need": details["need"]})
        opportunity = create(
            "Opportunity", "cx", {"lead": lead, "value": case["value"], "currency": "VND"}
        )
        create(
            "Quote",
            "cx",
            {
                "opportunity": opportunity,
                "product": inp["sku"],
                "value": case["value"],
                "units": inp["units"],
                "months": inp["months"],
                "currency": "VND",
            },
        )
        if inp["consent"]:
            create(
                "Draft", "cx", {"customer": customer, "quote": "QUOTE-" + case["runId"], "sent": False}
            )
    else:
        # The unique owner / order key also serializes concurrent signature submissions.
        order_id = "ORDER-" + sha256(case["contract"].upper().encode()).hexdigest()[:32]
        order = create(
            "Order",
            "scm",
            {
                "quote": "QUOTE-" + case["runId"],
                "product": inp["sku"],
                "units": inp["units"],
                "contract": case["contract"],
            },
            order_id,
        )
        sub = create(
            "Subscription", "cx", {"order": order, "months": inp["months"], "product": inp["sku"]}
        )
        create(
            "Invoice",
            "erp",
            {"subscription": sub, "value": case["value"], "currency": "VND", "posted": False},
        )


def handle(domain, site, rows, data, access, owner, store):
    require(not access.machine)
    op = data["operation"]
    if op == "list":
        with store.transaction() as cur:
            return {
                **catalog(domain),
                **enterprise.inbox(cur, domain, site, access, owner),
                "canSubmit": access.may_edit,
            }
    if op == "analyze":
        from .decision_models import evaluate

        return evaluate(domain, data)
    require(op in ("preview", "submit", "approve", "reject", "sign", "pdf"))
    rid = text(data["runId"])
    if not re.fullmatch("[a-f0-9]{32}", rid):
        raise ValueError()
    with ExitStack() as effects:
        # Register notifications outside the DB transaction. Never publish on rollback.
        bind = {"owner": owner}
        if op not in ("preview", "pdf"):
            for target in ({domain, "erp", "scm"} if op == "sign" else {domain}):
                effects.enter_context(after_commit(bind, target, "centerWrite"))
        cur = effects.enter_context(store.transaction())
        case, source = enterprise.get(cur, rid, domain, site, access, owner)
        bind["owner"] = source
        if op == "pdf":
            require(case is not None)
            return report(case)
        if op in ("preview", "submit"):
            if op == "submit":
                require(access.may_edit)
            row = snapshot(domain, site, rows, cur, owner, data["recordId"])
            proposal = plan(domain, site, row, data)
            sig = stamp(proposal, row)
            if op == "preview":
                return dict(proposal, runId=rid, stamp=sig, phase="preview", revision=0, objects=[])
            if case:
                if (
                    source != owner
                    or case["stamp"] != data["stamp"]
                    or any(case[k] != v for k, v in proposal.items())
                ):
                    raise Conflict()
                return enterprise.visible(case, source, owner, access)
            if sig != data["stamp"]:
                raise Conflict()
            if proposal["details"].get("flags"):
                raise ValueError()
            case = dict(
                proposal, runId=rid, revision=0, stamp=sig, phase="waiting", history=[], objects=[],
                approvalExpiresAt=int(datetime.now(timezone.utc).timestamp()) + 1800
            )
        else:
            require(case is not None)
            if op == "sign":
                require(owner == source and access.may_edit and case["details"].get("sku"))
                contract = text(data["contract"], 48)
                if data["signed"] is not True or not re.fullmatch(
                    r"[A-Za-z0-9][A-Za-z0-9_./-]{2,47}", contract
                ):
                    raise ValueError()
                if case["phase"] == "signed" and case["contract"] == contract:
                    return enterprise.visible(case, source, owner, access)
                if case["phase"] != "approved":
                    raise Conflict()
                if datetime.now(timezone.utc).timestamp() >= case.get("approvalExpiresAt", 0):
                    raise Conflict()
                case.update(contract=contract, phase="signed")
            else:
                require(access.approve and (access.scope is None or source != owner))
                target = (
                    ("approved" if case["details"].get("sku") else "completed")
                    if op == "approve"
                    else "rejected"
                )
                if case["phase"] == target and case["reviewer"] == owner:
                    return enterprise.visible(case, source, owner, access)
                if case["phase"] != "waiting":
                    raise Conflict()
                if op == "approve":
                    if datetime.now(timezone.utc).timestamp() >= case.get("approvalExpiresAt", 0):
                        raise Conflict()
                    row = snapshot(domain, site, rows, cur, source, case["recordId"])
                    if stamp(plan(domain, site, row, case), row) != case["stamp"]:
                        raise Conflict()
                case.update(phase=target, reviewer=owner)
            if integer(data["revision"]) != case["revision"]:
                raise Conflict()
        case["revision"] += 1
        case["time"] = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
        case["history"].append({"phase": case["phase"], "at": case["time"]})
        if op in ("approve", "sign"):
            apply_objects(cur, case, source)
        enterprise.persist(cur, case, source, owner)
        return enterprise.visible(case, source, owner, access)
