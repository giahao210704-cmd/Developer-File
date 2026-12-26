"""Offline regression baseline and optional OCI Generic Chat sweep on synthetic cases."""

import argparse
import json
import math
import os
from pathlib import Path
from statistics import median
from time import perf_counter

from allocation.advisor import expected_action, prompt_for
from allocation.engine import calculate, demo


def cases():
    scenarios = []
    for supply, expected in [
        (10000, (3000, 0, 6)),
        (6000, (7000, 440, 0)),
        (13000, (0, 0, 12)),
        (0, (13000, 6440, 0)),
    ]:
        scenarios.append(
            (
                supply,
                {
                    "unfilled": expected[0],
                    "contract_gap": expected[1],
                    "full_accounts": expected[2],
                },
            )
        )
    return scenarios


def score(result, expected):
    return (
        isinstance(result, dict)
        and result.keys() == expected.keys()
        and all(type(result[k]) == type(v) and result[k] == v for k, v in expected.items())
    )


def facts(plan):
    return {
        "unfilled": plan["gap"],
        "contract_gap": plan["risk"],
        "full_accounts": sum(row["gap"] == 0 for row in plan["rows"]),
    }


def challenge(node, p):
    if node == "recommendation check":
        return prompt_for(p), expected_action(p)
    fields = {
        "inventory summary": (
            ["demand", "allocated"],
            "Sum unfilled demand (demand minus allocated) as unfilled.",
            ["unfilled"],
        ),
        "contract risk": (
            ["minimum", "allocated"],
            "Sum positive minimum minus allocated as contract_gap.",
            ["contract_gap"],
        ),
        "account coverage": (
            ["demand", "allocated"],
            "Count accounts fully allocated as full_accounts.",
            ["full_accounts"],
        ),
        "executive report": (
            ["demand", "minimum", "allocated"],
            "Sum demand minus allocated as unfilled, sum positive minimum shortfalls as contract_gap, and count fully covered accounts as full_accounts.",
            ["unfilled", "contract_gap", "full_accounts"],
        ),
    }
    keys, task, labels = fields[node]
    table = [[r[k] for k in keys] for r in p["rows"]]
    prompt = (
        "Return JSON with integer values only. "
        + task
        + " Columns: "
        + str(keys)
        + ". Data: "
        + json.dumps(table)
    )
    return prompt, {k: facts(p)[k] for k in labels}


def endpoint():
    import oci
    from oci.generative_ai_inference import models

    region = os.environ["OCI_REGION"]
    compartment = os.environ["OCI_COMPARTMENT_ID"]
    client = oci.generative_ai_inference.GenerativeAiInferenceClient(
        config={"region": region},
        signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
        service_endpoint=f"https://inference.generativeai.{region}.oci.oraclecloud.com",
        timeout=(10, 45),
        retry_strategy=oci.retry.NoneRetryStrategy(),
    )

    def ask(model, prompt):
        chat = models.GenericChatRequest(
            messages=[models.UserMessage(content=[models.TextContent(text=prompt)])],
            temperature=0,
            max_tokens=128,
        )
        req = models.ChatDetails(
            compartment_id=compartment,
            serving_mode=models.OnDemandServingMode(model_id=model),
            chat_request=chat,
        )
        result = client.chat(req).data.chat_response
        usage = getattr(result, "usage", None)
        return (
            result.choices[0].message.content[0].text,
            getattr(usage, "prompt_tokens", None),
            getattr(usage, "completion_tokens", None),
        )

    return ask


def run(node, model, repeat, ask=None, pricing=None):
    times = []
    success = errors = 0
    costs = []
    tokens = []
    source = demo()
    for _ in range(repeat):
        for supply, expected in cases():
            if ask:
                p = calculate(source, supply)
                prompt, expected = challenge(node, p)
            start = perf_counter()
            try:
                if ask:
                    answer, inp, out = ask(model, prompt)
                    if inp is not None and out is not None:
                        tokens.append(inp + out)
                        if pricing:
                            costs.append(
                                (
                                    inp * pricing["inputPerMillion"]
                                    + out * pricing["outputPerMillion"]
                                )
                                / 1e6
                            )
                    result = json.loads(answer)
                else:
                    result = facts(calculate(source, supply))
                success += score(result, expected)
            except Exception as exc:
                if not ask:
                    raise
                errors += 1
                print(model, node, type(exc).__name__)
            times.append((perf_counter() - start) * 1000)
    count = len(times)
    return dict(
        node=node,
        model=model,
        cases=count,
        correct=success,
        errors=errors,
        exactMatch=success / count,
        p50ms=round(median(times), 4),
        p95ms=round(sorted(times)[math.ceil(count * 0.95) - 1], 4),
        tokens=sum(tokens) if len(tokens) == count else None if ask else 0,
        aiUnits=None if ask else 0,
        usd=sum(costs) if len(costs) == count else None if ask else 0,
    )


def recommend(rows):
    accurate = [r for r in rows if r["exactMatch"] == 1 and r["errors"] == 0]
    if not accurate or any(r["usd"] is None for r in accurate):
        return None
    return min(accurate, key=lambda r: (r["usd"], r["p95ms"]))["model"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--models", type=Path, help="JSON model ID to price map. Enables paid calls."
    )
    parser.add_argument("--repeats", type=int, default=3)
    args = parser.parse_args()
    if not 1 <= args.repeats <= 100:
        parser.error("Specify 1-100 repeats.")
    results = {
        "baseline": run("allocation", "Python", 100),
        "llm": [],
        "recommended": {},
        "status": "No configured OCI sweep. Only the deterministic engine was measured.",
    }
    if args.models:
        prices = json.loads(args.models.read_text())
        ask = endpoint()
        for node in [
            "inventory summary",
            "contract risk",
            "account coverage",
            "recommendation check",
            "executive report",
        ]:
            rows = [run(node, model, args.repeats, ask, price) for model, price in prices.items()]
            results["llm"].extend(rows)
            results["recommended"][node] = recommend(rows)
        results["status"] = (
            "Synthetic numerical fidelity sweep. Review narrative quality separately."
        )
    target = Path("reports") / ("oci-sweep.json" if args.models else "baseline.json")
    target.write_text(json.dumps(results, indent=2) + "\n")
    print(results["baseline"])
