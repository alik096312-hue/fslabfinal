#!/usr/bin/env bash
set -euo pipefail
export COMPOSE_PROJECT_NAME=parallaxtide EDGE_PORT=8081 SCORE=tide BASE_URL=http://127.0.0.1:8081
docker compose up --no-build -d --wait edge
node --env-file=.env scripts/festival.cjs encore
