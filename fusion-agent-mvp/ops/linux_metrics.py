"""Read only the runtime's resource limits. No process list, network names or device IDs."""

import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
from concurrent.futures import ThreadPoolExecutor

HOST = Path("/limits")
STATE = Path("/state")
TRACKS = ("blue", "green", "violet")
HTTP = build_opener(ProxyHandler({}))


def inventory(root):
    kind = "unknown"
    if shutil.which("systemd-detect-virt"):
        result = subprocess.run(
            ["systemd-detect-virt", "--vm"], text=True, capture_output=True, timeout=5
        )
        detected = result.stdout.strip()
        if detected in {
            "kvm",
            "qemu",
            "microsoft",
            "oracle",
            "vmware",
            "xen",
            "amazon",
            "bhyve",
            "none",
        }:
            kind = detected
    devices = [
        d
        for d in Path("/sys/block").iterdir()
        if not d.name.startswith(("loop", "ram", "zram"))
    ]
    host = {
        "hypervisor": kind,
        "nested": os.access("/dev/kvm", os.R_OK | os.W_OK),
        "block": len(devices),
        "network": sum(d.name != "lo" for d in Path("/sys/class/net").iterdir()),
        "audio": Path("/dev/snd").is_dir(),
        "graphics": Path("/dev/dri").is_dir(),
        "cores": len(os.sched_getaffinity(0)),
        "architecture": platform.machine(),
    }
    write_json(root, "machine", host)
    print(json.dumps(host))


def write_json(root, key, value):
    pending = root / (key + ".pending")
    pending.write_text(json.dumps(value))
    pending.chmod(0o644)
    pending.replace(root / (key + ".json"))


def stats(path):
    return {
        name: int(amount)
        for name, amount in (line.split() for line in path.read_text().splitlines())
    }


def sample(limits, state, last):
    machine = json.loads((state / "machine.json").read_text())
    now = time.monotonic()
    usage = stats(limits / "cpu.stat")["usage_usec"]
    quota, period = (limits / "cpu.max").read_text().split()
    capacity = machine["cores"]
    if quota != "max":
        capacity = min(capacity, int(quota) / int(period))
    cpu = None
    if last and now > last[0] and usage >= last[1]:
        cpu = round(
            min(100, (usage - last[1]) / ((now - last[0]) * 10000 * capacity)), 1
        )
    mem = (limits / "memory.max").read_text().strip()
    total = (
        os.sysconf("SC_PHYS_PAGES") * os.sysconf("SC_PAGE_SIZE")
        if mem == "max"
        else int(mem)
    )
    used = max(
        0,
        int((limits / "memory.current").read_text())
        - stats(limits / "memory.stat").get("inactive_file", 0),
    )
    disk = shutil.disk_usage(state)
    roll = state / "rolling.json"
    return {
        "time": int(time.time()),
        "machine": machine,
        "cpu": {"cores": capacity, "percent": cpu},
        "memory": {"used": used, "total": total},
        "disk": {"used": disk.used, "total": disk.total, "free": disk.free},
        "rollout": json.loads(roll.read_text()) if roll.exists() else None,
    }, (now, usage)


def ready(name):
    try:
        with HTTP.open("http://" + name + ":8080/readyz", timeout=1.5) as response:
            return json.load(response).get("ready") is True
    except (OSError, ValueError):
        return False


snapshot = None


def collect():
    global snapshot
    last = None
    with ThreadPoolExecutor(max_workers=3) as pool:
        while True:
            try:
                data, last = sample(HOST, STATE, last)
                data["gateways"] = dict(zip(TRACKS, pool.map(ready, TRACKS)))
                snapshot = data
            except (OSError, ValueError, KeyError, ZeroDivisionError):
                snapshot = None
            time.sleep(3)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        value = snapshot
        if self.path != "/snapshot":
            self.send_error(404)
            return
        if not value or time.time() - value["time"] > 15:
            self.send_error(503)
            return
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    if sys.argv[1:] == ["inventory"]:
        root = Path(os.environ["RAINBOW_DIR"])
        if not (root / "routes.conf").is_file():
            raise SystemExit("Initialize Rainbow first")
        inventory(root)
    elif sys.argv[1:] == ["serve"]:
        threading.Thread(target=collect, daemon=True).start()
        ThreadingHTTPServer(("0.0.0.0", 9101), Handler).serve_forever()
    else:
        raise SystemExit("Use inventory or serve")
