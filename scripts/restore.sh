#!/bin/sh
# Restore one daily backup:  sh restore.sh 2026-12-24
# Works with the Unraid template container (named binder-planner) or with docker compose.
set -e
DATA="${DATA:-/mnt/user/appdata/binder-planner/data}"
NAME="${NAME:-binder-planner}"
[ -n "$1" ] && [ -d "$DATA/backups/$1" ] || { echo "Usage: $0 YYYY-MM-DD   (available: $(ls "$DATA/backups" | tr '\n' ' '))"; exit 1; }
SAFE="$DATA/backups/before-restore-$(date +%Y%m%d-%H%M%S)"
docker stop "$NAME" >/dev/null
mkdir -p "$SAFE" && cp "$DATA"/*.json "$SAFE/" 2>/dev/null || true
cp "$DATA/backups/$1"/*.json "$DATA/"
chown 99:100 "$DATA"/*.json 2>/dev/null || true
docker start "$NAME" >/dev/null
echo "Restored $1. The previous files are in $SAFE"
