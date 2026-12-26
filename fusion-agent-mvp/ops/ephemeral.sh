#!/usr/bin/env bash
# Never attach a preview to an existing volume or receive real credentials.
set -euo pipefail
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
cleanup() {
 docker compose -f fusion-agent-mvp/compose.yaml down -v --remove-orphans
 docker image rm "$BLUE_IMAGE" "$STUDIO_IMAGE" >/dev/null 2>&1 || true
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
python3 - <<'PY'
import json,os,time,urllib.request
url="http://127.0.0.1:"+os.environ['PROM_PORT']+"/api/v1/targets"
for _ in range(15):
    with urllib.request.urlopen(url,timeout=4) as r:
        targets=json.load(r)["data"]["activeTargets"]
    if len(targets)==2 and all(t["health"]=="up" for t in targets):
        print("Both gateway scrapes are healthy")
        break
    time.sleep(2)
else:
    raise SystemExit("Scrape health check failed")
PY
