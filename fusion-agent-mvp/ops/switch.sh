#!/bin/sh
set -eu
case "${1:-}" in
  0) weights='* blue;' ;;
  100) weights='* green;' ;;
  5|10|25|50) weights="$1% green; * blue;" ;;
  *) exit 2 ;;
esac
config=/etc/nginx/conf.d/default.conf
cp "$config" /tmp/previous.conf
sed "s/    [*] blue;/    $weights/" /opt/edge.conf > "$config"
if ! nginx -t || ! nginx -s reload; then
  cp /tmp/previous.conf "$config"
  nginx -s reload
  exit 1
fi
