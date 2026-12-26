#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker image load --input fusion-studio-linux-amd64.tar.gz
docker compose up -d --wait --wait-timeout 90
printf 'Fusion Agent Studio DEV: http://127.0.0.1:%s/\n' "${STUDIO_PORT:-3004}"
