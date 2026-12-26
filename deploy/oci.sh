#!/usr/bin/env bash
# Run from a machine with SSH access. Requires Oracle Linux 9 and passwordless sudo on the VM.
set -euo pipefail
target=${1:?Usage: bash deploy/oci.sh opc@HOST [SSH_PORT] [ARCHIVE]}
port=${2:-22}
archive=${3:-"$(dirname "$0")/../fusion-studio.tar.gz"}
[[ "$target" != -* && "$port" =~ ^[0-9]+$ && -r "$archive" ]] || {
  echo "Check SSH target, port and archive path." >&2
  exit 2
}
options=(-p "$port" -o ConnectTimeout=12 -o BatchMode=yes -o StrictHostKeyChecking=yes -o ForwardAgent=no)
store=${WORKFLOW_STORE:-sqlite}
[[ "$store" == adb || "$store" == sqlite ]] || { echo "Unknown workflow database." >&2; exit 2; }
if [[ -n "${OCI_SSH_KEY:-}" ]]; then options+=(-i "$OCI_SSH_KEY"); fi

# Send only the built release, with no local credentials or source checkout.
program=$(cat <<'REMOTE'
set -euo pipefail
release=$(mktemp -d)
cd "$release"
tar -xzf -
test -s dist/index.html
test -s dist/hcm/index.html
test -s server.py
sudo -n true
unit=/etc/containers/systemd/fusion-studio.container
candidate=deploy/forma.container
if [[ "$store" == adb ]]; then
  # Credentials and mTLS files stay on the target machine, outside the release.
  config=/etc/fusion-studio/adb.env
  wallet=/etc/fusion-studio/wallet
  sudo -n test -s "$config"
  sudo -n test -s "$wallet/tnsnames.ora"
  sudo -n test -s "$wallet/ewallet.pem"
  candidate=deploy/adb.container
  sed "/^Volume=fusion-studio-data/a EnvironmentFile=$config\nEnvironment=WORKFLOW_STORE=adb ADB_WALLET_DIR=/run/adb\nVolume=$wallet:/run/adb:ro" deploy/forma.container > "$candidate"
fi
if sudo -n test -f "$unit" && ! sudo -n cmp -s "$unit" "$candidate" && ! sudo -n cmp -s "$unit" deploy/forma.container; then
  echo "Existing unit differs from this release. Review it before updating." >&2
  exit 1
fi
if ! systemctl is-active --quiet fusion-studio.service && ss -H -ltn 'sport = :3000' | grep -q .; then
  echo "Port 3000 already in use" >&2
  exit 1
fi
if ! command -v podman >/dev/null; then sudo -n dnf install -y podman; fi
test -x /usr/lib/systemd/system-generators/podman-system-generator
image=localhost/fusion-studio:current
old=$(sudo -n podman image inspect --format '{{.Id}}' "$image" 2>/dev/null || true)
next=$(sudo -n podman build --quiet -f deploy/Containerfile .)
if [[ "$store" == adb ]]; then
  sudo -n podman run --rm --env-file "$config" -e WORKFLOW_STORE=adb -e ADB_WALLET_DIR=/run/adb \
    -v "$wallet:/run/adb:ro" "$next" python -c 'from control.check import deployment_check; raise SystemExit(deployment_check())'
fi
if sudo -n test -f "$unit"; then sudo -n cp "$unit" previous.container; fi
sudo -n podman tag "$next" "$image"
sudo -n install -D -m 0644 "$candidate" "$unit"
sudo -n systemctl daemon-reload
if sudo -n systemctl restart fusion-studio.service; then
  for attempt in {1..20}; do
    if curl -fsS http://127.0.0.1:3000/ 2>/dev/null | grep -q 'AI Agent Studio' &&
       curl -fsS http://127.0.0.1:3000/api/studio | grep -q "model" &&
       curl -fsS http://127.0.0.1:3000/api/allocation | grep -q "revision" &&
       curl -fsS http://127.0.0.1:3000/hcm/ | grep -q 'Forma Studio'; then
      echo "  fusion-studio.service ready on 127.0.0.1:3000"
      exit 0
    fi
    sleep 1
  done
fi
sudo -n journalctl -u fusion-studio.service -n 20 --no-pager
if [[ -n "$old" ]]; then
  if sudo -n test -f previous.container; then
    sudo -n install -D -m 0644 previous.container "$unit"
    sudo -n systemctl daemon-reload
  fi
  sudo -n podman tag "$old" "$image"
  sudo -n systemctl restart fusion-studio.service
  echo "Restored previous image $old" >&2
fi
exit 1
REMOTE
)
ssh "${options[@]}" "$target" "store=$store; $program" < "$archive"
