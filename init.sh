#!/usr/bin/env bash
set -euo pipefail

# Bootstrap omega-template-api locally.
# Usage:
#   sh init.sh
#   STORAGE_DRIVER=s3 sh init.sh

if ! command -v node >/dev/null 2>&1; then
  echo "node is required (>=20)" >&2
  exit 1
fi

if command -v pnpm >/dev/null 2>&1; then
  PKG=pnpm
elif command -v npm >/dev/null 2>&1; then
  PKG=npm
else
  echo "pnpm or npm is required" >&2
  exit 1
fi

echo "[init] using $PKG"
if [ ! -f .env ] && [ -f .env.example ]; then
  cp .env.example .env
  echo "[init] created .env from .env.example"
fi

$PKG install
$PKG run test

echo "[init] ok"
echo "next: $PKG run dev"
