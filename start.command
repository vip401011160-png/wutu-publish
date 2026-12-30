#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -f node_modules/playwright-core/package.json ]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
exec node studio.mjs
