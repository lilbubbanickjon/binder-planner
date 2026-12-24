#!/bin/sh
# Pull the latest version, run the tests in a throwaway container, then rebuild and restart.
set -e
cd "$(dirname "$0")/.."
git pull --ff-only
docker run --rm -v "$PWD":/src -w /src node:22-alpine npm test
docker compose up -d --build
docker compose ps
