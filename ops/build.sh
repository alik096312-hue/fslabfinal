#!/usr/bin/env bash
# Prime npm from the lockfile outside the Docker network. Supply only the content cache.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
cp package*.json "$d"
(cd "$d" && npm ci --no-audit --cache ./cache)
sed 's|^RUN npm ci$|RUN --mount=type=bind,from=deps,target=/seed cp -r /seed /tmp/locked \&\& npm ci --offline --cache=/tmp/locked|' Dockerfile >"$d/Offline"
docker build -f "$d/Offline" --build-context deps="$d/cache" -t "${IMAGE:-parallax:local}" .
