#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export STUDIO_URL="http://127.0.0.1:${STUDIO_PORT:-3010}"
if [[ "${COMPOSE_FILE:-}" == *compose.rainbow.yaml* && "${1:-}" =~ ^(canary|promote|rollback)$ ]]; then
  echo "Use ops/rainbow.py to change Rainbow traffic" >&2
  exit 2
fi
compose=(docker compose)
accept() { node cli/studio.mjs accept >/dev/null; }
shift_traffic() {
  "${compose[@]}" exec -T edge sh /opt/switch.sh "$1"
  sleep 1
  accept
  echo "Accepted release at $1% green"
}
case "${1:-}" in
  start)
    "${compose[@]}" run --rm --no-deps studio python -m control.migrate
    "${compose[@]}" up -d --wait --wait-timeout 150
    curl --retry 6 --retry-delay 1 --retry-connrefused -fsS "$STUDIO_URL/readyz"
    accept ;;
  canary|promote)
    accept
    "${compose[@]}" exec -T green node -e "fetch('http://127.0.0.1:8080/readyz').then(r=>process.exit(r.ok?0:1))"
    trap '"${compose[@]}" exec -T edge sh /opt/switch.sh 0' ERR
    if [[ "$1" == canary ]]; then shift_traffic "${2:-10}"; else shift_traffic 100; fi
    trap - ERR ;;
  rollback) shift_traffic 0 ;;
  logs) "${compose[@]}" logs --no-log-prefix --no-color --tail 250 blue green edge | grep '^{' ;;
  stop) "${compose[@]}" down ;;
  *) echo 'start | canary [5,10,25,50] | promote | rollback | logs | stop'; exit 2 ;;
esac
