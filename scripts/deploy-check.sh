#!/usr/bin/env bash
set -euo pipefail

echo "[check] tests"
npx vitest run

echo "[check] health (optional, set BASE_URL)"
if [ -n "${BASE_URL:-}" ]; then
  sh scripts/smoke.sh
fi

echo "[check] done"
