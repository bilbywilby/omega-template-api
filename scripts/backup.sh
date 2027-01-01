#!/usr/bin/env bash
set -euo pipefail
TS=$(date -u +%Y%m%dT%H%M%SZ)
OUT=${1:-./backups}
mkdir -p "$OUT"
DB=${DB_PATH:-./data/omega.db}
if [ -f "$DB" ]; then
  cp "$DB" "$OUT/omega-$TS.db"
  echo "backup: $OUT/omega-$TS.db"
else
  echo "no db at $DB"
fi
