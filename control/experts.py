"""Versioned, read-only topic routing. Topics never add a data grant."""
from collections import defaultdict
from functools import lru_cache
import json
import math
from pathlib import Path
import re
import unicodedata

GROUPS = json.loads((Path(__file__).resolve().parents[1] / "data/specialists.json").read_text(encoding="utf-8"))
TOPICS = {t["id"]: t for g in GROUPS for t in g["topics"]}
ALIASES = {
    "erp.general-ledger": ["GL", "sổ cái"],
    "erp.accounts-payable": ["AP", "payables", "phải trả"],
    "erp.accounts-receivable": ["AR", "receivables", "phải thu"],
    "erp.purchase-order": ["PO", "đơn mua"],
    "erp.purchase-requisition": ["PR", "đề nghị mua"],
    "erp.period-close": ["khóa sổ", "đóng kỳ", "financial close"],
    "erp.p-l-analytics": ["P&L", "lãi lỗ"],
    "erp.segregation-of-duties": ["SoD"],
    "erp.tax-management": ["thuế", "tax"],
    "scm.purchase-order": ["PO", "đơn mua"],
    "scm.purchase-requisition": ["PR", "đề nghị mua"],
    "scm.material-requirements-planning": ["MRP"],
    "scm.bill-of-materials": ["BOM"],
    "scm.sales-operations-planning": ["S&OP"],
    "scm.stock-replenishment": ["bổ sung hàng", "replenish", "đặt hàng tối ưu", "economic order quantity", "EOQ"],
    "scm.inventory-control": ["tồn kho", "stock levels"],
    "scm.cycle-counting": ["kiểm kê", "cycle count"],
    "scm.cost-variance-analysis": ["chênh lệch giá thành", "cost variance"],
    "scm.demand-management": ["dự báo nhu cầu", "demand forecasting"],
    "scm.route-optimization": ["VRP", "tối ưu tuyến"],
    "scm.quality-inspection": ["kiểm định"],
}


def normalize(value):
    text = unicodedata.normalize("NFKC", value).casefold().replace("đ", "d")
    return " ".join("".join(c for c in unicodedata.normalize("NFD", text)
                            if unicodedata.category(c) != "Mn").split())


def words(text):
    return re.findall(r"\w+", normalize(text))


def validate(domain, topic_id, layer_id=None):
    topic = TOPICS.get(topic_id) if isinstance(topic_id, str) else None
    if not topic or not isinstance(domain, str) or not topic_id.startswith(domain + ".") or (
            layer_id is not None and layer_id != topic["layerId"]):
        raise ValueError("Invalid topic binding")
    return topic


@lru_cache(maxsize=4)
def index(domain):
    # An ambiguous translation must not silently choose a different block.
    matches = defaultdict(set)
    for group in GROUPS:
        if group["domain"] != domain:
            continue
        for topic in group["topics"]:
            key = topic["id"]
            for phrase in [*topic["title"], *ALIASES.get(key, [])]:
                matches[tuple(words(phrase))].add(key)
    return {key: next(iter(ids)) for key, ids in matches.items() if len(ids) == 1}


def resolve(domain, data, area, catalog):
    preferred = data.get("layerId")
    if "topicId" in data:
        return validate(domain, data["topicId"], preferred)
    tokens = words(data["question"])
    lookup = index(domain)
    # A named layer takes precedence over a shorter overlapping phrase.
    exact = any(tokens == words(title) for a in catalog for title in a["title"] + a["metric"])
    for size in range(min(9, len(tokens)), 0, -1):
        for i in range(len(tokens) - size + 1):
            key = lookup.get(tuple(tokens[i:i + size]))
            if key and (not preferred or TOPICS[key]["layerId"] == preferred):
                if not exact or TOPICS[key]["layerId"] == area["id"]:
                    return TOPICS[key]
    if not exact and not preferred and data.get("previousTopicId") and re.search(
            r"\b(next|what about|why|that|above|tiep theo|vi sao|o tren|nay|thi sao|thu tuc)\b",
            " ".join(tokens)):
        return validate(domain, data["previousTopicId"])
    return None


def economic_order(question, lang):
    # Explicit scenario inputs only. No annual demand extrapolation from a snapshot.
    prompt = ("Enter annual demand D, ordering cost S and annual holding cost per unit H.",
              "Nhập nhu cầu năm D, chi phí mỗi lần đặt S và chi phí lưu kho mỗi đơn vị mỗi năm H.",
              "年間需要 D、発注費 S、年間単位保管費 H を入力してください。",
              "أدخل الطلب السنوي D وتكلفة الطلب S وتكلفة تخزين الوحدة سنويًا H.")[lang]
    pairs = re.findall(r"\b([dsh])\s*[:=]\s*([0-9]{1,12}(?:[.][0-9]{1,6})?)(?=\s|$|;|,\s)", normalize(question))
    values = {key: float(value) for key, value in pairs}
    if len(pairs) != 3 or set(values) != set("dsh") or min(values.values()) <= 0:
        return {"method": "EOQ", "status": "needsData"}, prompt + " D=1200 S=50 H=3"
    d, s, h = (values[key] for key in "dsh")
    optimal = math.sqrt(2 * d * s / h)
    low, high = max(1, math.floor(optimal)), math.ceil(optimal)
    units = min([low, high], key=lambda q: d * s / q + q * h / 2)
    result = {"method": "EOQ", "status": "ready", "inputs": values, "units": units}
    note = ("units per order at constant demand", "sản phẩm mỗi lần đặt với nhu cầu ổn định",
            "個／回（需要一定）", "وحدة لكل طلب عند ثبات الطلب")[lang]
    return result, f"EOQ = √(2DS/H) ≈ {units} {note}."
