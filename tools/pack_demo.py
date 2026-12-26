"""Generate reproducible offline snapshots and export the baseline reports."""

import base64
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from allocation.reports import FORMATS, render
from allocation.service import PlanningService


def generate():
    if os.getenv("ALLOCATION_GATEWAY") or os.getenv("ALLOCATION_SNAPSHOT"):
        raise RuntimeError("Offline packaging only supports demo data.")
    target = Path("reports")
    target.mkdir(exist_ok=True)
    output = {"plans": [], "reports": {}}
    with TemporaryDirectory() as folder:
        service = PlanningService(Path(folder) / "samples.sqlite3")
        plan = service.execute()
        for available in [10000, 9200, 6000, 13000]:
            if available != plan["available"]:
                plan = service.execute(
                    {"action": "recalculate", "available": available, "revision": plan["revision"]}
                )
            output["plans"].append(plan)
            output["reports"][available] = {}
            for ext in FORMATS:
                data = render(plan, ext)
                output["reports"][available][ext] = base64.b64encode(data).decode()
                if available == 10000:
                    (target / ("Smart-Allocation." + ext)).write_bytes(data)
        (target / "demo-plans.json").write_text(json.dumps(output))


if __name__ == "__main__":
    generate()
