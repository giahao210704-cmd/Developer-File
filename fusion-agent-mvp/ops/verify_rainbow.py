"""Read-only DEV acceptance checks. Use during a split, drain or forced rollback."""

from collections import Counter
from http.cookies import SimpleCookie
from html.parser import HTMLParser
import json
import os

from rainbow import check, fetch, pin, require, TRACKS


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        path = values.get("src") if tag == "script" else values.get("href")
        if (
            path
            and path.startswith("/_next/static/")
            and path.endswith((".css", ".js"))
        ):
            self.paths.add(path)


def verify():
    size = int(os.getenv("RAINBOW_TEST_SESSIONS", "200"))
    require(1 <= size <= 1000, "Use 1 to 1000 test sessions")
    policy = json.loads(fetch("/api/devops/deployment")[1])["tracks"]
    check(policy)
    for key, track in policy.items():
        cookie = pin(key, track)
        headers, html = fetch("/applications/", cookie)
        if not track["pinned"]:
            require(
                headers["X-Studio-Release"] != key, "Rollback did not evict old pin"
            )
            continue
        # Sessions can still be pinned to a version from before app installation was supported.
        if b'/fusion.webmanifest' in html:
            h, data = fetch("/fusion.webmanifest", cookie)
            require(h["X-Studio-Release"] == key and
                    h["Content-Type"].startswith("application/manifest+json"), "Wrong app manifest")
            manifest = json.loads(data)
            icons = {i["src"] for i in manifest["icons"]}
            expected = {"/fusion-192.png", "/fusion-512.png", "/fusion-maskable.png"}
            require(expected <= icons and manifest["start_url"] == "/systems/", "Invalid app metadata")
            for path in sorted(expected | {"/fusion-32.png", "/fusion-180.png"}):
                h, icon = fetch(path, cookie)
                require(h["X-Studio-Release"] == key and icon.startswith(b"\x89PNG"), "Wrong app icon")
        parser = Assets()
        parser.feed(html.decode())
        require(parser.paths, "No application bundles found")
        for path in sorted(parser.paths):
            h, asset = fetch(path, cookie)
            require(
                h["X-Studio-Release"] == key
                and asset
                and "text/html" not in h["Content-Type"],
                "Wrong asset",
            )
    counts = Counter()
    for _ in range(size):
        headers, _ = fetch("/api/devops/deployment")
        color = headers["X-Studio-Release"]
        require(
            color in TRACKS and policy[color]["weight"] > 0, "Unexpected allocation"
        )
        counts[color] += 1
        raw = SimpleCookie(headers["Set-Cookie"])["studio_track"]
        require(
            raw["httponly"] and raw["max-age"] == "3600" and raw["samesite"] == "Lax",
            "Cookie policy",
        )
        again, _ = fetch("/api/devops/status", "studio_track=" + raw.value)
        require(
            again["X-Studio-Release"] == color
            and again["X-Studio-Revision"] == policy[color]["revision"],
            "Affinity failed",
        )
        require(not again.get("Set-Cookie"), "Cookie expiry must not slide")
    for color in TRACKS:
        weight = policy[color]["weight"]
        if size >= 200 and weight >= 5:
            require(counts[color] > 0, "Track received no sessions")
    print(
        json.dumps(
            {"newSessions": dict(counts), "stickyChecks": size, "tracks": policy}
        )
    )


if __name__ == "__main__":
    verify()
