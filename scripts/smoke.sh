#!/usr/bin/env bash
set -euo pipefail
BASE=${BASE_URL:-http://localhost:8080/api}

echo "[smoke] health"
curl -sf "$BASE/health" >/dev/null

echo "[smoke] ready"
curl -sf "$BASE/ready" >/dev/null

echo "[smoke] metrics"
curl -sf "$BASE/metrics" | head -n 5 >/dev/null

echo "[smoke] ok"
