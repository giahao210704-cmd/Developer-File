"""Deterministic single-SKU allocation, one demand line per account."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Callable

HERE = Path(__file__).parent
DEFINITION = json.loads((HERE / "definition.json").read_text())
POLICY = DEFINITION["policy"]
WEIGHTS = DEFINITION["weights"]
LIMIT = 1_000_000_000


class DataError(ValueError):
    pass


def demo():
    return json.loads((HERE / "demo.json").read_text())


def read_sources(fetch: Callable) -> dict:
    """Read a single planning snapshot. Only CX may degrade to zero points."""
    data = {}
    for name, spec in DEFINITION["bindings"].items():
        try:
            data[name] = fetch(name)
        except PermissionError:
            raise
        except (KeyError, OSError, ValueError) as exc:
            if spec["critical"]:
                raise DataError(f"{spec['service']} unavailable. Calculation stopped.") from exc
            data[name] = []
    return data


def number(value, label, maximum=LIMIT):
    if type(value) is not int or not 0 <= value <= maximum:
        raise DataError(f"{label} must be an integer from 0 to {maximum}.")
    return value


def label(value, field):
    if (
        not isinstance(value, str)
        or not value.strip()
        or len(value) > 96
        or not value.isprintable()
    ):
        raise DataError(f"Invalid {field}.")
    return re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]+", "[redacted]", value.strip())


def index(rows, source):
    if not isinstance(rows, list):
        raise DataError(f"Expected a list for {source}.")
    result = {}
    for row in rows:
        if not isinstance(row, dict):
            raise DataError(f"Invalid {source} record.")
        key = label(row.get("id"), source + " ID")
        if key in result:
            raise DataError(f"Duplicate {source} record for {key}.")
        result[key] = row
    return result


def rank(data):
    accounts = index(data["accounts"], "account")
    orders = index(data["orders"], "order")
    contracts = index(data["contracts"], "contract")
    sales = index(data["sales"], "opportunity")
    if not orders or orders.keys() != accounts.keys() or contracts.keys() != accounts.keys():
        raise DataError("Account, order and contract IDs must match exactly.")
    if sales.keys() - accounts.keys():
        raise DataError("Unmatched opportunity.")
    if sum(WEIGHTS.values()) != 100 or min(WEIGHTS.values()) < 0:
        raise DataError("Invalid scoring weights.")
    rows = []
    for key, order in orders.items():
        account, contract = accounts[key], contracts[key]
        if type(account.get("strategic")) is not bool:
            raise DataError("Missing strategic classification.")
        demand = number(order.get("demand"), "Demand")
        minimum = number(contract.get("minimum"), "Minimum", demand)
        days = number(order.get("days"), "Days to delivery")
        sla = number(contract.get("sla"), "SLA priority", 100)
        cx = sales.get(key)
        probability = number(cx.get("probability"), "Close probability", 100) if cx else 0
        revenue = number(cx.get("revenue"), "Revenue", 10**12) if cx else 0
        factors = {
            "strategic": int(account["strategic"]),
            "revenue": min(1, revenue / POLICY["revenueCapUSD"]),
            "sla": sla / 100,
            "probability": probability / 100,
            "urgency": max(0, 1 - days / POLICY["urgencyWindowDays"]),
        }
        points = {k: round(weight * factors[k], 2) for k, weight in WEIGHTS.items()}
        rows.append(
            dict(
                id=key,
                name=label(account.get("name"), "account name"),
                region=label(account.get("region"), "region"),
                contract=label(contract.get("contract"), "contract"),
                strategic=account["strategic"],
                demand=demand,
                minimum=minimum,
                days=days,
                sla=sla,
                revenue=revenue,
                probability=probability,
                missingCX=not cx,
                score=round(sum(points.values()), 2),
                points=points,
            )
        )
    return sorted(rows, key=lambda r: (-r["score"], r["days"], r["id"]))


def distribute(rows, supply):
    minimum = sum(r["minimum"] for r in rows)
    if supply < minimum:
        shares = [divmod(supply * r["minimum"], minimum) for r in rows]
        units = [q for q, _ in shares]
        # Largest remainders first. Stable sorting breaks ties in priority order.
        order = sorted(range(len(rows)), key=lambda i: -shares[i][1])
        for i in order[: supply - sum(units)]:
            units[i] += 1
        return units
    remaining = supply - minimum
    units = []
    for row in rows:
        extra = min(remaining, row["demand"] - row["minimum"])
        remaining -= extra
        units.append(row["minimum"] + extra)
    return units


def calculate(data, available=None):
    sources = read_sources(data.__getitem__)
    stock = sources["stock"]
    if not isinstance(stock, dict):
        raise DataError("Inventory unavailable.")
    base = number(stock.get("available"), "Inventory")
    prior = number(stock.get("priorAvailable"), "Prior inventory")
    supply = number(available, "Supply") if available is not None else base
    rows = rank(sources)
    minimum = sum(r["minimum"] for r in rows)
    demand = sum(r["demand"] for r in rows)
    units = distribute(rows, supply)
    regions = {}
    for i, (row, qty, before) in enumerate(zip(rows, units, distribute(rows, prior)), 1):
        row.update(
            rank=i, allocated=qty, gap=row["demand"] - qty, risk=max(0, row["minimum"] - qty)
        )
        if supply < minimum:
            reason = f"Supply covers {supply:,} of {minimum:,} committed units. Proportional share: {qty:,} units after rounding."
        else:
            reason = (
                f"{row['minimum']:,} committed units plus {qty - row['minimum']:,} units at priority #{i}. "
                + (
                    "Demand fully covered."
                    if not row["gap"]
                    else f"{row['gap']:,} units wait for replenishment."
                )
            )
        row["reason"] = reason
        region = regions.setdefault(
            row["region"], {"name": row["region"], "demand": 0, "allocated": 0, "previous": 0}
        )
        region["allocated"] += qty
        region["previous"] += before
        region["demand"] += row["demand"]
    allocated = sum(units)
    for region in regions.values():
        region["share"] = round(100 * region["allocated"] / allocated, 1) if allocated else 0
        previous = min(demand, prior)
        region["priorShare"] = round(100 * region["previous"] / previous, 1) if previous else 0
    warnings = []
    if minimum > supply:
        warnings.append(f"Contract shortfall of {minimum - supply:,} units. Approval blocked.")
    missing = sum(row["missingCX"] for row in rows)
    if missing:
        warnings.append(
            f"CX data missing for {missing} account(s). Revenue and probability contribute zero. Approval blocked."
        )
    if not demand:
        warnings.append("No open demand. Approval blocked.")
    return dict(
        sku=label(stock.get("sku"), "SKU"),
        warehouse=label(stock.get("warehouse"), "warehouse"),
        available=supply,
        base=base,
        prior=prior,
        minimum=minimum,
        demand=demand,
        allocated=allocated,
        gap=demand - allocated,
        surplus=supply - allocated,
        risk=max(0, minimum - supply),
        coverage=round(100 * allocated / demand, 1) if demand else 0,
        warnings=warnings,
        rows=rows,
        regions=sorted(regions.values(), key=lambda r: -r["allocated"]),
        policy=POLICY,
        weights=WEIGHTS,
    )
