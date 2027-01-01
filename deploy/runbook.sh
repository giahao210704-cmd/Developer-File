#!/usr/bin/env bash
# Build the release locally. Pass "docker" to also start it on this host.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-build}
if [[ "$mode" != build && "$mode" != docker ]]; then
  echo "Usage: deploy/runbook.sh [build|docker]" >&2
  exit 2
fi

npm ci --no-fund --no-audit
npm run lint
npm run build
if [[ "${RUN_TESTS:-0}" == 1 ]]; then
  # Isolate fixtures from the real workflow database and IAM credentials.
  (
    unset ADB_DSN ADB_USER ADB_PASSWORD ADB_WALLET_DIR ADB_WALLET_PASSWORD STUDIO_PROXY_SECRET WORKFLOW_STORE STUDIO_RETAIL_SOURCE RETAIL_LLM GPT_OSS_API_KEY GPT_OSS_BASE_URL
    # Surface failed test names on the commit without uploading browser traces or responses.
    python3 -m unittest discover -s tests -v 2>&1 | awk '
      { print; fflush() }
      ENVIRON["GITHUB_ACTIONS"] == "true" && /^(ERROR|FAIL): test_[[:alnum:]_]+ / {
        failed=$2
        print "::error title=Regression test::" failed
      }
      failed && /File ".*test_[[:alnum:]_]+\.py", line [0-9]+, in test_/ {
        # Report only source location. Keep inputs and service responses out of annotations.
        if (match($0, /test_[[:alnum:]_]+\.py", line [0-9]+/)) {
          split(substr($0, RSTART, RLENGTH), loc, /", line /)
          print "::error file=tests/" loc[1] ",line=" loc[2] ",title=Test failure::" failed
          failed=""
        }
      }
    '
  )
fi
tar -czf fusion-studio.tar.gz --exclude=__pycache__ --exclude='*.pem' --exclude='*.key' --exclude='*.p12' --exclude='*.jks' --exclude='*.ora' --exclude='*.sso' --exclude='*.csv' --exclude='*.parquet' --exclude='*.ipynb' --exclude='*.sqlite3*' --exclude='.env*' dist server.py studio_api.py generation_api.py source_api.py assistant_api.py data/CallAPI.json data/approved-tools.json data/workflow.json data/widgets.json data/areas.json data/specialists.json data/pillars.json control requirements.txt allocation .dockerignore deploy/Containerfile deploy/forma.container deploy/oci.sh
if [[ "$mode" == build ]]; then exit 0; fi

name=${CONTAINER_NAME:-oracle-studio-dev}
port=${PORT:-3004}
image="fusion-studio:$(sha256sum fusion-studio.tar.gz | cut -c1-12)"
# Allow the non-root service to match a privately mounted wallet in rootless Docker.
runtime_uid=${STUDIO_UID:-65534}
[[ "$runtime_uid" =~ ^[1-9][0-9]{0,4}$ ]] && (( runtime_uid >= 1000 && runtime_uid <= 65534 )) || exit 2
if [[ "$runtime_uid" != 65534 ]]; then image="$image-$runtime_uid"; fi
docker build -f deploy/Containerfile --build-arg STUDIO_UID="$runtime_uid" -t "$image" .
docker run --rm --network none "$image" python -c "import source_api as s, assistant_api as a, oracledb; from control.engine import CAT,validate; validate(CAT['graph']); assert a.CATALOG['policies']; assert s.ORDER['po_number']=='PO-1001'"
if docker container inspect "$name" >/dev/null 2>&1; then
  echo "Container $name exists. Set CONTAINER_NAME and PORT or explicitly retire the old deployment." >&2
  exit 1
fi

args=()
if [[ -n "${STUDIO_ENV_FILE:-}" ]]; then args+=(--env-file "$STUDIO_ENV_FILE"); fi
# Forward environment variable names only. Never put passwords in command arguments.
for k in STUDIO_RETAIL_SOURCE RETAIL_LLM GPT_OSS_API_KEY GPT_OSS_BASE_URL STUDIO_PROXY_SECRET; do
  if [[ -n "${!k:-}" ]]; then args+=(-e "$k"); fi
done
if [[ "${WORKFLOW_STORE:-}" == adb ]]; then
  args+=(-e WORKFLOW_STORE)
  for k in ADB_DSN ADB_USER ADB_PASSWORD ADB_WALLET_PASSWORD; do
    if [[ -n "${!k:-}" ]]; then args+=(-e "$k"); fi
  done
  ADB_WALLET_HOST_DIR=${ADB_WALLET_HOST_DIR:-${ADB_WALLET_DIR:-}}
  : "${ADB_WALLET_HOST_DIR:?Missing host wallet directory}"
fi
if [[ -n "${ADB_WALLET_HOST_DIR:-}" ]]; then
  test -f "$ADB_WALLET_HOST_DIR/tnsnames.ora" && test -f "$ADB_WALLET_HOST_DIR/ewallet.pem" || exit 1
  args+=(--mount "type=bind,source=$ADB_WALLET_HOST_DIR,target=/run/adb,readonly" -e ADB_WALLET_DIR=/run/adb)
fi
if (( ${#args[@]} )); then
  docker run --rm "${args[@]}" "$image" python -c 'from control.check import deployment_check; raise SystemExit(deployment_check())'
fi
docker run -d "${args[@]}" --name "$name" --restart unless-stopped -v "${STUDIO_DATA_VOLUME:-$name-data}:/data" -p "0.0.0.0:$port:3000" "$image"
for attempt in {1..15}; do
  if curl -fsS "http://127.0.0.1:$port/" 2>/dev/null | grep -F 'AI Agent Studio' >/dev/null &&
     curl -fsS "http://127.0.0.1:$port/api/fusion/source" -H "Content-Type: application/json" -d '{"provider":"GitHub"}' | grep -q 'PO-1001' &&
     curl -fsS "http://127.0.0.1:$port/api/studio" | grep -q "model" &&
     curl -fsS "http://127.0.0.1:$port/api/allocation" | grep -q "revision" &&
     curl -fsS "http://127.0.0.1:$port/hcm/" | grep -q 'Forma Studio'; then
    echo "  $name ready on port $port"
    exit 0
  fi
  sleep 1
done
docker logs --tail 15 "$name"
exit 1
