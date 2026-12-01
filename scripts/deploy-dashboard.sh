#!/usr/bin/env bash
# Builds the dashboard and deploys it to Vercel (production) as project "sbk-codetracker".
# Reads VERCEL_TOKEN from .secrets.env. Prints the production URL on success.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . <(tr -d $'\r' < ./.secrets.env); set +a  # tolerate CRLF from Windows editors
: "${VERCEL_TOKEN:?VERCEL_TOKEN is empty in .secrets.env}"

npm run build -w dashboard >/dev/null

# The folder name becomes the Vercel project name; .vercel/ inside keeps the link for later deploys.
OUT="dashboard/.deploy/sbk-codetracker"
mkdir -p "$OUT"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name .vercel -exec rm -rf {} +
cp -r dashboard/dist/. "$OUT/"
cp dashboard/vercel.json "$OUT/"

# npx runs from the nearest package.json directory, so pass the deploy folder explicitly.
npx --yes vercel@latest deploy --cwd "$PWD/$OUT" --prod --yes --token "$VERCEL_TOKEN" 2>&1 | grep -E "https://|Error|error" || true
