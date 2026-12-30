#!/usr/bin/env bash
# Never attach a preview to an existing volume or receive real credentials.
set -Eeuo pipefail
# Identify the failing gate even when only CI annotations are available.
trap 'echo "::error file=fusion-agent-mvp/ops/ephemeral.sh,line=$LINENO::Temporary deployment failed at line $LINENO (exit $?)"' ERR
unset STUDIO_LOCAL_RUNTIME STUDIO_MCP_URL STUDIO_MCP_READ_TOOL STUDIO_OCI_SECRET STUDIO_OCI_OPERATIONS OCI_AI_COMPARTMENT_ID OCI_CLASSIFIER_ENDPOINT OCI_STORAGE_NAMESPACE OCI_MEDIA_BUCKET OCI_RESULT_BUCKET
cd "$(dirname "$0")/../.."
unset STUDIO_ACCESS_TOKEN OPENAI_API_KEY GLM_API_KEY OPENAI_MODEL GLM_MODEL STUDIO_SHARE_AGGREGATES STUDIO_VOLUME
export COMPOSE_PROJECT_NAME="studio-ci-$(node -p 'crypto.randomUUID()')"
export STUDIO_IMAGE="$COMPOSE_PROJECT_NAME:app" BLUE_IMAGE="$COMPOSE_PROJECT_NAME:node" GREEN_IMAGE="$COMPOSE_PROJECT_NAME:node"
export STUDIO_VOLUME="${COMPOSE_PROJECT_NAME}_data" DEV_BIND=127.0.0.1
read -r STUDIO_PORT PROM_PORT < <(python3 - <<'PY'
import socket
with socket.socket() as one, socket.socket() as two:
    one.bind(("127.0.0.1",0))
    two.bind(("127.0.0.1",0))
    print(one.getsockname()[1], two.getsockname()[1])
PY
)
export STUDIO_PORT PROM_PORT
export COMPOSE_FILE="$PWD/fusion-agent-mvp/compose.yaml"
work=$(mktemp -d)
cleanup() {
 docker compose down -v --remove-orphans
 rm -rf -- "$work"
 docker image rm "$COMPOSE_PROJECT_NAME:candidate" "$BLUE_IMAGE" "$STUDIO_IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker build -t "$STUDIO_IMAGE" -f deploy/Containerfile .
docker build -t "$BLUE_IMAGE" fusion-agent-mvp/gateway
release=fusion-agent-mvp/ops/release.sh
"$release" start
"$release" canary 10
"$release" promote
curl -fsSI "http://127.0.0.1:$STUDIO_PORT/" |grep -i '^X-Studio-Release: green'
"$release" rollback
curl -fsSI "http://127.0.0.1:$STUDIO_PORT/" |grep -i '^X-Studio-Release: blue'
verify_metrics() {
EXPECTED_TRACKS="$1" python3 - <<'PY'
import json,os,time,urllib.request
expected=set(os.environ["EXPECTED_TRACKS"].split())
url="http://127.0.0.1:"+os.environ['PROM_PORT']+"/api/v1/targets"
for _ in range(15):
    try:
        with urllib.request.urlopen(url,timeout=4) as r:
            targets=json.load(r)["data"]["activeTargets"]
    except OSError:
        time.sleep(2)
        continue
    if {t["labels"].get("track",t["labels"]["instance"].split(":")[0]) for t in targets} == expected and all(t["health"]=="up" for t in targets):
        print("Healthy scrapes", sorted(expected))
        break
    time.sleep(2)
else:
    raise SystemExit("Scrape health check failed")
PY
}
verify_metrics "blue green"

# A PR has one frontend build. Mark copies to exercise three distinct release IDs.
ops=fusion-agent-mvp/ops
for color in green violet; do
  cp -R dist "$work/$color"
  echo "$color" > "$work/$color/ci-track.txt"
done
export VIOLET_IMAGE="$BLUE_IMAGE" RAINBOW_DIR="$work/rainbow"
python3 "$ops/rainbow.py" init dist "$work/green" "$work/violet"
export COMPOSE_FILE="$COMPOSE_FILE:$PWD/fusion-agent-mvp/compose.rainbow.yaml"
docker compose up -d --wait --wait-timeout 120 violet edge prometheus
# Compose reports the new edge running before Nginx starts accepting connections.
curl --retry 6 --retry-delay 1 --retry-connrefused -fsS "http://127.0.0.1:$STUDIO_PORT/api/devops/deployment"
python3 "$ops/rainbow.py" split 50 30 20
python3 "$ops/verify_rainbow.py"
python3 "$ops/rainbow.py" promote violet
RAINBOW_TEST_SESSIONS=10 python3 "$ops/verify_rainbow.py"
# Exercise a real container replacement with an isolated, newly tagged image.
if [[ -f /sys/fs/cgroup/cpu.max && -f /sys/fs/cgroup/memory.current ]]; then
  export COMPOSE_FILE="$COMPOSE_FILE:$PWD/fusion-agent-mvp/compose.linux.yaml"
  python3 "$ops/linux_metrics.py" inventory
  docker compose up -d --no-deps --wait --wait-timeout 45 telemetry
  printf 'FROM %s\nLABEL studio.test="rolling"\n' "$BLUE_IMAGE" | docker build -t "$COMPOSE_PROJECT_NAME:candidate" -
  python3 "$ops/rolling.py" "$COMPOSE_PROJECT_NAME:candidate"
  curl -fsS "http://127.0.0.1:$STUDIO_PORT/api/devops/system" | python3 -c 'import sys,json; d=json.load(sys.stdin); assert d["cpu"]["cores"]>0 and d["memory"]["total"]>0'
  RAINBOW_TEST_SESSIONS=10 python3 "$ops/verify_rainbow.py"
fi
python3 "$ops/rainbow.py" retire green
echo next > "$work/green/ci-track.txt"
python3 "$ops/rainbow.py" replace green "$work/green"
python3 "$ops/rainbow.py" rollback blue
RAINBOW_TEST_SESSIONS=10 python3 "$ops/verify_rainbow.py"
verify_metrics "blue green violet"
