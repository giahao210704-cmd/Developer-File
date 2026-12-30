"""Compile a UTF-8 business dictionary from definitions, never from session records."""
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import sys

from .area_engine import AGGREGATIONS, CATALOG, KINDS
from .experts import ALIASES, GROUPS, words


def compile_catalog(groups=GROUPS, catalog=CATALOG):
    """Fail the release on invalid foreign keys, repeated names or incomplete translations."""
    layers = {(d, a["id"]): a for d, areas in catalog.items() for a in areas}
    if len(layers) != sum(map(len, catalog.values())):
        raise ValueError("Duplicate layer ID")
    seen_blocks, seen_ids, names, rows = set(), set(), set(), []
    for group in groups:
        d = group["domain"]
        block_key = d, group["id"]
        if block_key in seen_blocks or not group["topics"]:
            raise ValueError("Duplicate or empty block")
        seen_blocks.add(block_key)
        for topic in group["topics"]:
            key = topic["id"]
            if key in seen_ids or not re.fullmatch(re.escape(d) + r"\.[a-z0-9-]+", key):
                raise ValueError("Invalid topic ID")
            seen_ids.add(key)
            if (d, topic["layerId"]) not in layers:
                raise ValueError("Missing metric source")
            area = layers[d, topic["layerId"]]
            if area["kind"] not in KINDS or not topic["specialist"].strip():
                raise ValueError("Invalid agent or widget")
            for pair in (group["title"], topic["title"], topic["step"]):
                if len(pair) != 2 or not all(value.strip() for value in pair):
                    raise ValueError("Translations required")
            for lang, title in enumerate(topic["title"]):
                name = d, lang, tuple(words(title))
                if name in names:
                    raise ValueError("Duplicate localized topic")
                names.add(name)
            rows.append(dict(
                pillar="HCM" if d == "talent" else d.upper(),
                block_id=".".join(block_key), block=group["title"][0], block_vi=group["title"][1],
                topic_id=key, topic=topic["title"][0], topic_vi=topic["title"][1],
                specialist=topic["specialist"], assigned_agent=area["agent"],
                layer_id=area["id"], metric=area["metric"][0], metric_vi=area["metric"][1],
                aggregation=AGGREGATIONS.get(area["id"], "sum"), unit=area["unit"],
                widget=area["kind"], source="areas.sample" if "sample" in area else
                "pillars.accounts" if area["id"] in ("finance", "analytics") else "workspace.records",
                next_step=topic["step"][0], next_step_vi=topic["step"][1],
            ))
    if set(ALIASES) - seen_ids:
        raise ValueError("Unknown alias target")
    return rows


def dictionary_csv(rows):
    output = io.StringIO(newline="")
    writer = csv.DictWriter(output, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue().encode("utf-8-sig")


def main():
    rows = compile_catalog()
    data = dictionary_csv(rows)
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_bytes(data)
    print(json.dumps({"blocks": len(GROUPS), "topics": Counter(r["pillar"] for r in rows),
                      "sha256": hashlib.sha256(data).hexdigest()}))


if __name__ == "__main__":
    main()
