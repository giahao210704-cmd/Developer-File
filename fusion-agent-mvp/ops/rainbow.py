#!/usr/bin/env python3
"""Local operator commands for 3 immutable Studio releases. No HTTP write API."""

import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time
from urllib.request import build_opener, ProxyHandler, Request

TRACKS = ("blue", "green", "violet")
PAGES = ("/", "/applications/", "/workflows/", "/designer/", "/actions/")
PUBLIC = {".html", ".txt", ".css", ".js", ".svg", ".woff2", ".webp", ".png", ".ico"}
HTTP = build_opener(ProxyHandler({}))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def inspect_site(source):
    require(source.is_dir() and not source.is_symlink(), "Expected a static directory")
    files = {}
    for path in sorted(source.rglob("*")):
        name = path.relative_to(source)
        require(
            not path.is_symlink() and not any(s.startswith(".") for s in name.parts),
            "Unexpected symlink or hidden file in static build",
        )
        if path.is_dir():
            continue
        require(
            path.is_file() and (path.suffix in PUBLIC or name.as_posix() == "fusion.webmanifest"),
            "Expected a static dist directory",
        )
        files[name.as_posix()] = path.read_bytes()
    for page in PAGES:
        require(
            b"AI Agent Studio" in files.get(page[1:] + "index.html", b""),
            "Incomplete build: " + page,
        )
    digest = hashlib.sha256()
    for name, data in files.items():
        digest.update(name.encode() + b"\x00" + hashlib.sha256(data).digest())
    return digest.hexdigest()[:12], files


def stage(root, source):
    """Copy a trusted static build only, keyed by its complete tree digest."""
    rev, files = inspect_site(source)
    directory = root / "sites" / rev
    # NGINX workers need to traverse only these public build directories, even under umask 077.
    directories = {directory.parent, directory}
    for name, data in files.items():
        path = directory / name
        directories.add(path.parent)
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            require(path.read_bytes() == data, "A staged build was modified")
        else:
            with path.open("xb") as stream:
                stream.write(data)
            path.chmod(0o444)
    for folder in directories:
        while folder != root:
            folder.chmod(0o755)
            folder = folder.parent
    return rev


def plan(revisions, weights, allowed=TRACKS):
    require(
        set(revisions) == set(TRACKS) and len(set(revisions.values())) == 3,
        "Provide three distinct builds",
    )
    require(
        all(re.fullmatch("[a-f0-9]{12}", v) for v in revisions.values()),
        "Invalid revision",
    )
    require(
        len(weights) == 3
        and all(type(w) is int and 0 <= w <= 100 for w in weights)
        and sum(weights) == 100,
        "Three integer weights must total 100",
    )
    require(set(allowed) <= set(TRACKS), "Unknown track")
    result = {}
    for key, weight in zip(TRACKS, weights):
        require(not weight or key in allowed, "Disabled track cannot receive traffic")
        result[key] = {
            "revision": revisions[key],
            "weight": weight,
            "pinned": key in allowed,
        }
    return result


def render(tracks):
    # Only constrained track names, hexadecimal IDs and integers reach NGINX.
    current = plan(
        {k: v["revision"] for k, v in tracks.items()},
        [tracks[k]["weight"] for k in TRACKS],
        [k for k in TRACKS if tracks[k]["pinned"]],
    )
    data = json.dumps(current, separators=(",", ":"))
    lines = ["# " + data, 'split_clients "$request_id" $pick {']
    active = [k for k in TRACKS if current[k]["weight"]]
    for k in active[:-1]:
        lines.append(f'    {current[k]["weight"]}% {k};')
    lines += [
        f"    * {active[-1]};",
        "}",
        "map $cookie_studio_track $pinned {",
        '    default "";',
    ]
    for key, track in current.items():
        if track["pinned"]:
            lines.append(f'    {key}.{track["revision"]} {key};')
    lines += ["}", "map $release $revision {"]
    for key, track in current.items():
        lines.append(f'    {key} {track["revision"]};')
    lines.append("}")
    for key, track in current.items():
        lines.append(f'map $host ${key}_id {{ default {track["revision"]}; }}')
    lines += [
        "map $release $deployment {",
        """    default '{"session":"$release","tracks":""" + data + """}';""",
        "}",
    ]
    return "\n".join(lines) + "\n"


def publish_config(root, content):
    tmp = root / "routes.pending"
    tmp.write_text(content)
    tmp.chmod(0o644)
    os.replace(tmp, root / "routes.conf")


def reload_edge():
    cmd = ["docker", "compose", "exec", "-T", "edge", "nginx"]
    for args in (["-t"], ["-s", "reload"]):
        subprocess.run(cmd + args, check=True, timeout=25)


def fetch(path, cookie=""):
    port = int(os.getenv("STUDIO_PORT", "3010"))
    req = Request(f"http://127.0.0.1:{port}" + path, headers={"Cookie": cookie})
    with HTTP.open(req, timeout=8) as result:
        return result.headers, result.read()


def pin(color, track):
    return "studio_track=" + color + "." + track["revision"]


def check(tracks):
    """Verify every retained cohort including draining sessions, without sending writes."""
    for key, track in tracks.items():
        if not track["pinned"]:
            continue
        cookie = pin(key, track)
        for route in (
            *PAGES,
            "/readyz",
            "/api/devops/status",
            "/api/devops/deployment",
        ):
            headers, body = fetch(route, cookie)
            require(
                headers.get("X-Studio-Release") == key
                and headers.get("X-Studio-Revision") == track["revision"],
                "Session switched tracks on " + route,
            )
            if route in PAGES:
                ok = b"AI Agent Studio" in body
            elif route == "/readyz":
                ok = json.loads(body)["ready"] is True
            elif route == "/api/devops/status":
                ok = "providers" in json.loads(body)
            else:
                ok = json.loads(body) == {"session": key, "tracks": tracks}
            require(ok, "Invalid response on " + route)


def wait_for_policy(tracks):
    for _ in range(35):
        try:
            if json.loads(fetch("/api/devops/deployment")[1])["tracks"] == tracks:
                return
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(0.2)
    raise RuntimeError("The local edge did not apply this policy")


def preflight(root, previous, tracks):
    require(
        json.loads(fetch("/api/devops/deployment")[1])["tracks"] == previous,
        "Edge configuration differs from the release directory",
    )
    for key in TRACKS:
        if not tracks[key]["pinned"]:
            continue
        revision = tracks[key]["revision"]
        require(
            inspect_site(root / "sites" / revision)[0] == revision,
            "Changed release content: " + key,
        )
        subprocess.run(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                key,
                "node",
                "-e",
                "fetch('http://127.0.0.1:8080/readyz').then(r=>r.json()).then(v=>process.exit(v.ready===true?0:1)).catch(()=>process.exit(1))",
            ],
            check=True,
            timeout=15,
        )


def change(root, previous, tracks):
    if tracks == previous:
        check(tracks)
        return
    content = render(tracks)
    preflight(root, previous, tracks)
    try:
        publish_config(root, content)
        reload_edge()
        wait_for_policy(tracks)
        check(tracks)
    except BaseException:
        publish_config(root, render(previous))
        reload_edge()
        wait_for_policy(previous)
        raise
    with (root / "changes.jsonl").open("a") as f:
        print(
            json.dumps({"time": int(time.time()), "before": previous, "after": tracks}),
            file=f,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("init").add_argument("sites", type=Path, nargs=3)
    commands.add_parser("split").add_argument("weights", type=int, nargs=3)
    for command in ("promote", "rollback", "retire", "replace"):
        action = commands.add_parser(command)
        action.add_argument("color", choices=TRACKS)
        if command == "replace":
            action.add_argument("site", type=Path)
    commands.add_parser("status")
    commands.add_parser("check")
    args = parser.parse_args()
    root = Path(os.environ.get("RAINBOW_DIR", ""))
    require(
        root.is_absolute() and root != Path("/"),
        "Set RAINBOW_DIR to a dedicated absolute path",
    )
    require(not root.is_symlink(), "Use a dedicated directory")
    if args.action == "init":
        require(
            not root.exists() or not any(root.iterdir()),
            "Use an empty release directory",
        )
        root.mkdir(parents=True, exist_ok=True)
        root.chmod(0o755)
    conf = root / "routes.conf"
    with (root / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.action == "init":
            require(
                not conf.exists(),
                "Already initialized. Use replace on a disabled track.",
            )
            revisions = {k: stage(root, p) for k, p in zip(TRACKS, args.sites)}
            tracks = plan(revisions, [100, 0, 0])
            publish_config(root, render(tracks))
        else:
            tracks = json.loads(conf.read_text().splitlines()[0][2:])
            revisions = {k: tracks[k]["revision"] for k in TRACKS}
            if args.action == "check":
                check(tracks)
            elif args.action != "status":
                require(
                    not (root / "drain-active.conf").exists(),
                    "Resolve the unfinished gateway drain before changing releases",
                )
                if args.action == "split":
                    weights = args.weights
                    allowed = [
                        k for k, w in zip(TRACKS, weights) if w or tracks[k]["pinned"]
                    ]
                elif args.action == "retire":
                    require(
                        tracks[args.color]["weight"] == 0,
                        "Drain new sessions before retiring",
                    )
                    allowed = [
                        k for k in TRACKS if tracks[k]["pinned"] and k != args.color
                    ]
                    weights = [tracks[k]["weight"] for k in TRACKS]
                elif args.action == "replace":
                    require(
                        not tracks[args.color]["pinned"],
                        "Retire the old release first",
                    )
                    revisions[args.color] = stage(root, args.site)
                    allowed = [
                        k for k in TRACKS if tracks[k]["pinned"] or k == args.color
                    ]
                    weights = [tracks[k]["weight"] for k in TRACKS]
                else:
                    weights = [100 if k == args.color else 0 for k in TRACKS]
                    if args.action == "rollback":
                        allowed = [args.color]
                    else:
                        allowed = [
                            k for k in TRACKS if tracks[k]["pinned"] or k == args.color
                        ]
                new = plan(revisions, weights, allowed)
                change(root, tracks, new)
                tracks = new
        print(json.dumps(tracks))


if __name__ == "__main__":
    try:
        main()
    except (
        ValueError,
        RuntimeError,
        OSError,
        KeyError,
        subprocess.SubprocessError,
    ) as error:
        raise SystemExit(str(error))
