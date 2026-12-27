"""Update one gateway at a time without changing the frontend cookie or traffic policy."""

import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import time
import rainbow as edge
from linux_metrics import write_json


def run(*args, env=None, timeout=25):
    return subprocess.check_output(
        ["docker", *args], env=env, text=True, timeout=timeout
    ).strip()


def image_id(name):
    return run("image", "inspect", "--format", "{{.Id}}", name)


def current(key):
    container = run("compose", "ps", "-q", key)
    tag, identity = run(
        "inspect", "--format", "{{.Config.Image}} {{.Image}}", container
    ).split()
    edge.require(
        image_id(tag) == identity,
        "Previous image tag changed. Restore the old tag before updating.",
    )
    return tag, identity


def probe(key, tracks, expected):
    if not tracks[key]["pinned"]:
        return
    cookie = edge.pin(key, tracks[key])
    for _ in range(35):
        try:
            headers, body = edge.fetch("/readyz", cookie)
            if (
                headers.get("X-Studio-Gateway") == expected
                and headers.get("X-Studio-Release") == key
                and json.loads(body)["ready"] is True
            ):
                return
        except (ValueError, KeyError, OSError):
            pass
        time.sleep(0.2)
    raise RuntimeError("Gateway routing check failed for " + key)


def route(root, tracks, key, standby):
    # Only fixed color names can enter this file. The whole operation holds the Rainbow lock.
    pending = root / "drain.pending"
    path = root / "drain-active.conf"
    if standby:
        pending.write_text(f"{key} {standby};\n")
        pending.chmod(0o644)
        pending.replace(path)
    else:
        path.unlink(missing_ok=True)
    edge.reload_edge()
    probe(key, tracks, standby or key)
    if standby:
        # Wait for old worker processes to finish any requests already in flight.
        deadline = time.monotonic() + 105
        while "worker process is shutting down" in run(
            "compose", "exec", "-T", "edge", "ps", "-o", "args"
        ):
            edge.require(time.monotonic() < deadline, "Gateway still draining")
            time.sleep(0.5)


def replace(key, image, identity):
    env = {**os.environ, key.upper() + "_IMAGE": image}
    run(
        "compose",
        "up",
        "--no-deps",
        "--pull",
        "never",
        "-d",
        "--wait",
        "--wait-timeout",
        "65",
        key,
        env=env,
        timeout=95,
    )
    edge.require(current(key)[1] == identity, "Unexpected gateway image")
    run(
        "compose",
        "exec",
        "-T",
        key,
        "node",
        "-e",
        "fetch('http://127.0.0.1:8080/api/devops/status').then(r=>r.json()).then(d=>process.exit(d.providers?0:1)).catch(()=>process.exit(1))",
    )


def rollout(root, tracks, image):
    edge.require(
        re.fullmatch(r"[a-z0-9][a-z0-9._/-]*:[a-zA-Z0-9._-]+", image)
        and not image.endswith(":latest"),
        "Specify a versioned local image tag",
    )
    edge.require(
        not (root / "drain-active.conf").exists(),
        "An unfinished drain needs operator review",
    )
    identity = image_id(image)
    edge.preflight(root, tracks, tracks)
    edge.check(tracks)
    order = sorted(edge.TRACKS, key=lambda k: tracks[k]["weight"])
    edge.require(
        sum(t["pinned"] for t in tracks.values()) >= 2,
        "Two approved gateways are required",
    )
    old = {k: current(k) for k in order}
    done = [k for k in order if old[k][1] == identity]
    changed = []

    def status(phase, active=None):
        value = {
            "phase": phase,
            "active": active,
            "completed": list(done),
            "updated": int(time.time()),
        }
        write_json(root, "rolling", value)
        print(json.dumps(value), flush=True)

    def swap(key, target, target_id):
        standby = next((k for k in order if k != key and tracks[k]["pinned"]), None)
        edge.require(standby, "Keep two approved gateways available before rolling")
        probe(standby, tracks, standby)
        route(root, tracks, key, standby)
        replace(key, target, target_id)
        route(root, tracks, key, None)
        edge.check(tracks)

    try:
        for key in order:
            if key in done:
                continue
            status("updating", key)
            changed.append(key)
            swap(key, image, identity)
            done.append(key)
        status("complete")
    except BaseException:
        for key in reversed(changed):
            status("restoring", key)
            try:
                swap(key, *old[key])
            except BaseException:
                status("attention", key)
                raise
            if key in done:
                done.remove(key)
        status("restored")
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image")
    args = parser.parse_args()
    root = Path(os.environ["RAINBOW_DIR"])
    edge.require(
        root.is_absolute() and not root.is_symlink(), "Invalid release directory"
    )
    with (root / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        tracks = json.loads((root / "routes.conf").read_text().splitlines()[0][2:])
        edge.render(tracks)
        rollout(root, tracks, args.image)
