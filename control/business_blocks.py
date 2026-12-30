"""Read-only Fusion DEV projections. Actions are issued by the approval service only."""

import re

WORKFLOWS = {
    "erp": ("close", "Cost Intelligence", "pending"),
    "scm": ("replenish", "Inventory", "units"),
    "talent": ("succession", "Performance", "people"),
    "cx": ("opportunity", "Sales", "M USD"),
}


def manifest(app):
    """The six design components refer to an immutable, validated definition."""
    domain = app.get("business")
    if not domain:
        return {}
    slots = app["widgets"]
    return {"blocks": {
        "ask": {"enabled": app.get("askEnabled", True)},
        "summary": {"enabled": app["summary"], "columns": app["columns"]},
        "sections": [{"id": w["id"], "agent": w["agent"]} for w in slots],
        "widgets": [
            {"sectionId": w["id"], "patternId": w["kind"],
             **({"topicId": w["topicId"]} if w.get("topicId") else {}),
             **({"layerId": w["layerId"], "pattern": w.get("pattern", "chain")} if w.get("layerId") else {})}
            for w in slots
        ],
        "actions": {"workflow": WORKFLOWS[domain][0], "steps": len(app["nodes"]),
                    "ids": [a["id"] for a in app.get("actions", [])]},
        "communications": [{"id": c["id"], "channel": c["channel"]} for c in app["comms"]],
    }}


def read_blocks(domain, site, rows, data, can_start, can_approve):
    record_id = data.get("recordId")
    if not isinstance(record_id, str):
        raise ValueError("Select a record")
    selected = next((r for r in rows if r["id"] == record_id), None)
    buffer = data.get("buffer", 0)
    if not selected or type(buffer) is not int or not 0 <= buffer <= (50 if domain == "scm" else 0):
        raise ValueError("Invalid selection")
    operation, agent, unit = WORKFLOWS[domain]

    def metric(row):
        if domain == "scm":
            return 0 if row.get("ordered") else row["quantity"] + buffer
        if domain == "erp":
            return row["count"]
        if domain == "cx":
            return row["amount"]
        return 1

    question = data.get("question", "")
    if data["command"] == "ask":
        if not isinstance(question, str) or not question.strip() or len(question) > 2000:
            raise ValueError("Invalid question")
        query = question.casefold()
        for row in rows:
            code = row["id"].casefold()
            if ((domain in ("erp", "scm") and re.search(r"(?<!\w)" + re.escape(code) + r"(?!\w)", query))
                    or any(row[key].casefold() in query for key in ("name", "vi") if row.get(key))):
                selected = row
                break
    else:
        query = ""
    every = re.search(r"\b(all|total|tất cả|toàn bộ|tổng)\b|すべて|合計|الجميع|جميع|الإجمالي", query)
    metrics = [{"id": r["id"], "value": metric(r)} for r in rows]
    total = round(sum(m["value"] for m in metrics), 2)
    return {
        "domain": domain, "site": site, "recordId": selected["id"], "buffer": buffer,
        "blocks": {
            "ask": {"patternId": "business.answer", "records": rows if every else [selected]},
            "summary": {"patternId": "business.summary", "total": total,
                        "count": len(rows), "unit": unit},
            "sections": {"patternId": "business.section", "agent": agent, "record": selected},
            "widgets": {"patternId": domain + ".metrics", "series": metrics},
            "actions": {"patternId": "business.approval", "workflow": operation,
                        "steps": ["read", "calculate", "waiting", "approved"],
                        "canStart": can_start and "transactionId" not in selected, "canApprove": can_approve},
            "communications": {"patternId": "business.draft", "record": selected,
                               "value": metric(selected), "delivery": "review"},
        },
    }
