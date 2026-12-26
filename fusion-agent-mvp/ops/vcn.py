"""Run on the target OCI Compute instance. Check the VNIC before a local DEV rollout."""

import json
import os
import re
import subprocess
import sys
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

NETWORKS = tuple(map(IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
ROOT = Path(__file__).resolve().parent.parent


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def target(env):
    subnet = IPv4Network(env["VCN_SUBNET"])
    address = IPv4Address(env["VCN_PRIVATE_IP"])
    vnic = env["OCI_VNIC_OCID"]
    if (
        not any(subnet.subnet_of(n) for n in NETWORKS)
        or address not in subnet
        or not re.fullmatch(r"ocid1\.vnic\.[a-z0-9.-]{8,240}", vnic)
    ):
        raise ValueError()
    return address, subnet, vnic


def verify(expected, vnics, devices):
    address, subnet, vnic = expected
    found = any(
        row.get("vnicId") == vnic
        and row.get("privateIp") == str(address)
        and row.get("subnetCidrBlock") == str(subnet)
        for row in vnics
    )
    if not found or not any(
        "UP" in dev["flags"] and info.get("local") == str(address)
        for dev in devices
        for info in dev.get("addr_info", [])
    ):
        raise ValueError()


def main(action):
    if action not in {"check", "deploy"}:
        raise SystemExit("Usage: python3 ops/vcn.py check | deploy")
    expected = target(os.environ)
    request = Request(
        "http://169.254.169.254/opc/v2/vnics/",
        headers={"Authorization": "Bearer Oracle"},
    )
    with build_opener(ProxyHandler({}), NoRedirect()).open(
        request, timeout=3
    ) as response:
        vnics = json.loads(response.read(262144))
    devices = json.loads(
        subprocess.check_output(["ip", "-j", "-4", "address", "show"], timeout=5)
    )
    verify(expected, vnics, devices)
    print(
        "Verified the expected OCI VNIC, private IPv4 address and subnet.", flush=True
    )
    if action == "deploy":
        # No remote Docker context, extra Compose overlays or public port bindings.
        env = {
            "PATH": os.environ["PATH"],
            "HOME": os.environ["HOME"],
            "DEV_BIND": "127.0.0.1",
            "DOCKER_HOST": "unix:///var/run/docker.sock",
            "COMPOSE_DISABLE_ENV_FILE": "1",
            "COMPOSE_PROJECT_NAME": "studio-vcn-dev",
            "COMPOSE_FILE": str(ROOT / "compose.yaml"),
        }
        for key in ("STUDIO_IMAGE", "BLUE_IMAGE", "GREEN_IMAGE"):
            image = os.environ[key]
            if not re.fullmatch(r"[a-z0-9./:_-]+@sha256:[0-9a-f]{64}", image):
                raise ValueError()
            env[key] = image
        subprocess.run(
            ["bash", str(ROOT / "ops/release.sh"), "start"], check=True, env=env
        )


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) == 2 else "check")
    except (
        ValueError,
        KeyError,
        TypeError,
        AttributeError,
        OSError,
        subprocess.SubprocessError,
    ):
        raise SystemExit(
            "VCN check or deployment failed. Check the VNIC, subnet, local Docker and image digests."
        )
