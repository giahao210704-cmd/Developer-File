"""Bounded SCM/HCM/CX proposals. No prompt, model response or client value is executable."""
from decimal import Decimal, ROUND_HALF_UP
import math
import re

from .experts import normalize
from .storage import Conflict

DEPARTMENTS = ("Operations", "Engineering", "Sales", "Finance")
SHIFTS = ("Morning", "Afternoon", "Night", "Off")
FIELDS = {
    "scm": {
        "stock": ("scm.inventory-control", "stock count|stock|on hand|ton kho thuc te|ton kho|so luong ton"),
    },
    "talent": {
        "department": ("talent.department-management", "department|phong ban|phong|bo phan"),
        "shift": ("talent.shift-scheduling", "shift|ca lam viec|ca lam|ca"),
    },
    "cx": {
        "probability": ("cx.opportunities", "win probability|probability|xac suat thang|xac suat|ty le thang"),
        "amount": ("cx.sales-pipeline", "deal value|amount|revenue|gia tri co hoi|gia tri|doanh so"),
        "discount": ("cx.discount-management", "discount|chiet khau|giam gia"),
        "contractMonths": ("cx.contract-management", "contract term|contract months|thoi han hop dong|ky han"),
    },
}
ENUMS = {
    "department": (DEPARTMENTS, ("van hanh", "ky thuat", "kinh doanh", "tai chinh")),
    "shift": (SHIFTS, ("sang", "chieu", "dem", "nghi")),
}


def quote(row):
    """Prices are in millions of USD. Apply a single percentage discount."""
    amount = Decimal(str(row["amount"])) * (100 - Decimal(str(row.get("discount", 0)))) / 100
    return float(amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def validate(domain, proposal, row, revision):
    if not isinstance(proposal, dict) or set(proposal) != {"field", "before", "after", "stateRevision"}:
        raise ValueError("Invalid proposal")
    field = proposal["field"]
    if not isinstance(field, str) or field not in FIELDS.get(domain, {}):
        raise PermissionError()
    after = proposal["after"]
    if field in ENUMS:
        if after not in ENUMS[field][0]:
            raise ValueError("Invalid assignment")
    else:
        if (type(after) not in (int, float) or not 0 <= after <= 1_000_000
                or not math.isfinite(after) or round(after, 2) != after):
            raise ValueError("Invalid numeric value")
        if (field == "stock" and type(after) is not int
                or field in ("probability", "discount") and after > 100
                or field == "contractMonths" and (type(after) is not int or not 1 <= after <= 120)):
            raise ValueError("Out of range")
    if (type(proposal["stateRevision"]) != int or proposal["stateRevision"] != revision
            or proposal["before"] != row[field] or type(proposal["before"]) is bool):
        raise Conflict()
    if after == row[field]:
        raise ValueError("Unchanged value")
    return {"kind": "edit", **proposal}


def parse(domain, question, row, revision):
    """Only one complete instruction about the selected, authorized record."""
    if domain not in FIELDS:
        return None
    q = normalize(question).strip(" .!?")
    if not re.match(r"^(?:(?:please|hay|vui long) )?(?:change|update|set|edit|doi|sua|cap nhat|chinh|dat|thay doi|dieu chinh)\b", q):
        return None
    q = re.sub(r"^(?:(?:please|hay|vui long) )?\S+(?: nhat| chinh| doi)? +", "", q)
    name = re.escape(normalize(row["name"]))
    if domain == "scm":
        name = "(?:" + name + "|" + re.escape(normalize(row["id"])) + ")"
    q = re.sub(r"(?<!\w)(?:(?:for|cua|cho) )?" + name + r"(?:'s)?(?!\w)", "", q)
    q = " ".join(q.split())
    for field, (_, pattern) in FIELDS[domain].items():
        match = re.fullmatch(r"(?:the )?(?:" + pattern + r")\s*(?:=|:|to |thanh |sang |la |len |ve |xuong )?\s*(.+)", q)
        if not match:
            continue
        raw = match[1].strip()
        if field in ENUMS:
            values, vi = ENUMS[field]
            raw = raw.removeprefix("ca ")
            options = {normalize(v): v for v in values} | dict(zip(vi, values))
            value = options.get(raw)
        else:
            unit = {"stock": "units?|san pham|cai", "probability": "%", "discount": "%", "amount": "m usd|million usd|trieu usd",
                    "contractMonths": "months?|thang"}[field]
            number = re.fullmatch(r"([0-9]{1,7}(?:[.,]\d{1,2})?)\s*(?:" + unit + r")?", raw)
            if not number:
                break
            value = float(number[1].replace(",", "."))
            if value.is_integer():
                value = int(value)
        change = dict(field=field, before=row[field], after=value, stateRevision=revision)
        validate(domain, change, row, revision)
        return change
    raise ValueError("Choose an editable field and a single value")


def restriction(domain, question, topic, lang):
    """Keep hiring decisions and regulated calculations out of the language model."""
    if domain != "talent":
        return None
    q = normalize(question)
    layer = topic and topic["layerId"]
    if layer in ("payroll", "benefits", "comp") or re.search(
            r"\b(payroll|payslip|tax|salary|insurance|wages?|luong|thue|bao hiem|khau tru|tien thuong)\b", q):
        return ("Use a validated local payroll engine for pay, insurance and tax. No posting was made.",
                "Lương, bảo hiểm và thuế cần hệ thống lương đã xác minh quy tắc địa phương. Chưa ghi giao dịch.")[lang == 1]
    if layer == "recruit" or re.search(r"\b(candidate|applicant|hire|hiring|tuyen|ung vien|cv)\b", q):
        return ("A human reviewer must check for bias and make hiring decisions.",
                "Người phụ trách phải kiểm tra thiên lệch và quyết định tuyển dụng.")[lang == 1]
    return None
