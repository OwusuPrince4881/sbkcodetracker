#!/usr/bin/env bash
# Packages the extension and publishes it to the VS Code Marketplace (VSCE_PAT)
# and Open VSX (OVSX_PAT) — whichever tokens are present in .secrets.env.
# vsce and ovsx read their tokens from the environment, so they never appear on a command line.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . <(tr -d $'\r' < ./.secrets.env); set +a  # tolerate CRLF from Windows editors
: "${MARKETPLACE_PUBLISHER_ID:?MARKETPLACE_PUBLISHER_ID is empty in .secrets.env}"

cd extension
npm pkg set publisher="$MARKETPLACE_PUBLISHER_ID"
rm -f ./*.vsix
node esbuild.mjs --production >/dev/null
npx vsce package --no-dependencies --allow-missing-repository 2>&1 | grep -E "DONE|ERROR|WARNING" || true
VSIX=$(ls ./*.vsix | head -1)

if [ -n "${VSCE_PAT:-}" ]; then
  echo "== VS Code Marketplace"
  npx vsce publish --no-dependencies --allow-missing-repository --packagePath "$VSIX" 2>&1 | grep -vE "^\s*$" | tail -5
else
  echo "== VS Code Marketplace: skipped (VSCE_PAT empty)"
fi

if [ -n "${OVSX_PAT:-}" ]; then
  echo "== Open VSX"
  npx --yes ovsx create-namespace "$MARKETPLACE_PUBLISHER_ID" 2>&1 | tail -1 || true
  npx --yes ovsx publish "$VSIX" 2>&1 | grep -vE "^\s*$" | tail -5
else
  echo "== Open VSX: skipped (OVSX_PAT empty)"
fi
