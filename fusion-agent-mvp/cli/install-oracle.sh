#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
revision=e60b14fa19590809bcf15c706d17e9ea1e1a9cba
bundle=15c46aaf2125ca28995ca28b1626fabc2fa3cbf524fb22543b42bc7191adc674
extension=5f5aca6961c3637ddda542609923531d0dfb86ba66f925c7e043beceb9c452bb
skill=.agents/skills/aistudio
if [[ ! -d oracle ]]; then
  work=$(mktemp -d "$PWD/.install.XXXXXXXX")
  trap 'rm -rf -- "$work"' EXIT
  src=${ORACLE_SOURCE:-"$work/upstream"}
  if [[ -z "${ORACLE_SOURCE:-}" ]]; then
    git init --quiet "$src"
    git -C "$src" fetch --depth 1 https://github.com/oracle/fusion-ai-studio.git "$revision"
  fi
  mkdir "$work/oracle"
  git -C "$src" archive "$revision" .agents aiapps extensions how-to LICENSE.txt THIRD_PARTY_LICENSES.txt README.md | tar -xf - -C "$work/oracle"
  echo "$revision" > "$work/oracle/REVISION"
  mv "$work/oracle" oracle
fi
test "$(cat oracle/REVISION)" = "$revision"
printf '%s  %s\n' "$bundle" "oracle/$skill/scripts/aistudio.js" "$extension" oracle/extensions/aistudio-extension.zip | sha256sum -c -
unzip -o -qq oracle/extensions/aistudio-extension.zip aistudio-extension.vsix -d oracle/extensions
mkdir -p gateway/vendor
cp "oracle/$skill/scripts/aistudio.js" gateway/vendor/aistudio.mjs
cp oracle/{LICENSE.txt,THIRD_PARTY_LICENSES.txt,REVISION} gateway/vendor/
node gateway/vendor/aistudio.mjs version
