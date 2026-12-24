#!/bin/sh
# Restore one daily backup: scripts/restore.sh 2026-12-24
set -e
cd "$(dirname "$0")/.."
[ -n "$1" ] && [ -d "data/backups/$1" ] || { echo "Usage: $0 YYYY-MM-DD   (available: $(ls data/backups | tr '\n' ' '))"; exit 1; }
docker compose stop
mkdir -p "data/backups/before-restore-$(date +%Y%m%d-%H%M%S)"
cp data/*.json "data/backups/before-restore-$(date +%Y%m%d-%H%M%S)/" 2>/dev/null || true
cp "data/backups/$1"/*.json data/
docker compose start
echo "Restored $1."
