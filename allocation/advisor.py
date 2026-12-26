"""Independently verify model recommendations against an allowlist and current plan."""

import json


def expected_action(plan):
    if plan["risk"]:
        return {"action": "RESTORE_MINIMUMS", "units": plan["risk"]}
    if any(r["missingCX"] for r in plan["rows"]):
        return {"action": "REFRESH_CX", "units": 0}
    if not plan["demand"]:
        return {"action": "CHECK_DEMAND", "units": 0}
    if plan["gap"]:
        return {"action": "REPLENISH", "units": plan["gap"]}
    return {"action": "REVIEW", "units": 0}


def prompt_for(plan):
    facts = {k: plan[k] for k in ("minimum", "available", "demand", "allocated")}
    facts["missingCX"] = any(r["missingCX"] for r in plan["rows"])
    return (
        'Return only JSON {"action":"CODE","units":integer}. '
        "First applicable rule wins. When supply is below contractual minimum, RESTORE_MINIMUMS "
        "with the difference. If CX is missing, REFRESH_CX with 0. If demand is zero, "
        "CHECK_DEMAND with 0. For any unfilled demand, REPLENISH with the total unfilled quantity. "
        "Otherwise REVIEW with 0. Snapshot " + json.dumps(facts)
    )


def check(plan, generate=None):
    expected = expected_action(plan)
    source = "Policy"
    if generate:
        try:
            result = json.loads(generate(prompt_for(plan)))
            if result == expected and type(result["units"]) is int:
                source = "OCI · policy verified"
            else:
                source = "Policy · model mismatch"
        except Exception:
            source = "Policy · model unavailable"
    messages = {
        "RESTORE_MINIMUMS": f"Add {plan['risk']:,} units to cover minimums before approval.",
        "REFRESH_CX": "Refresh missing CX records and recalculate before approval.",
        "CHECK_DEMAND": "Verify the demand snapshot before approval.",
        "REPLENISH": f"Replenish {plan['gap']:,} units to fill all orders.",
        "REVIEW": "All demand is covered. Review the allocation.",
    }
    return {**expected, "source": source, "message": messages[expected["action"]]}
