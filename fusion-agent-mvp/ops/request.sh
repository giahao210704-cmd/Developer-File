#!/usr/bin/env bash
# Operator-initiated only. The default mode prints the proposed request.
set -euo pipefail
branch=$(git branch --show-current)
base=${BASE_BRANCH:-main}
[[ "$base" == main || "$base" == master ]]
[[ "$branch" =~ ^(feat|feature)/[a-zA-Z0-9._/-]+$ ]]
[[ -z "$(git status --porcelain)" ]]
test "$(git rev-parse HEAD)" = "$(git ls-remote origin "refs/heads/$branch" | cut -f1)"
title=$(git log -1 --format=%s)
printf '%s -> %s %s\n' "$branch" "$base" "$title"
case "${1:-plan}" in
 plan) exit 0 ;;
 github)
   if [[ "$(gh pr list --head "$branch" --base "$base" --json number --jq 'length')" == 0 ]]; then
    gh pr create --draft --title "$title" --body 'Please review CI, coverage and the ephemeral acceptance checks.' --head "$branch" --base "$base"
   fi ;;
 gitlab)
   if [[ "$(glab mr list --source-branch "$branch" --target-branch "$base" --output json | jq length)" == 0 ]]; then
    glab mr create --draft --source-branch "$branch" --target-branch "$base" --title "$title" --description 'Review CI, coverage and acceptance checks.' --yes
   fi ;;
 *) exit 2 ;;
esac
