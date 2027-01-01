#!/usr/bin/env bash
set -euo pipefail
: "${IMAGE:?provide an immutable image reference}"
: "${RELEASE_ID:?source revision}"
: "${RELEASE_DIR:?private path on release host}"
[[ "$IMAGE" =~ @sha256:[0-9a-f]{64}$ ]]
umask 077
cp "$RELEASE_DIR/.env" .env
trap 'rm -f .env' EXIT
export COMPOSE_PROJECT_NAME=parallax BASE_URL=http://127.0.0.1:8080
export CHECK_SHOW=$(cat "$RELEASE_DIR/show" 2>/dev/null || true)
launch() {
  export IMAGE="$1" RELEASE_ID="$2"
  docker compose up -d --no-build --wait --wait-timeout 180 || return 1
  for s in east west; do
    [[ "$(docker inspect --format '{{.Image}}' "$(docker compose ps -q "$s")")" == "$(docker image inspect --format '{{.Id}}' "$IMAGE")" ]] || return 1
  done
  docker compose exec -T edge nginx -s reload || return 1
  curl -fsS --retry 5 --retry-connrefused "$BASE_URL/health" || return 1
  RECORD_SHOW="$RELEASE_DIR/candidate" node --env-file=.env scripts/smoke.cjs || return 1
}
docker pull "$IMAGE"
docker compose up --no-build --wait -d db cache
docker compose run --rm --no-deps east node dist/migrate.js
if launch "$IMAGE" "$RELEASE_ID"; then
  printf '%s %s\n' "$IMAGE" "$RELEASE_ID" > "$RELEASE_DIR/active"
  mv "$RELEASE_DIR/candidate" "$RELEASE_DIR/show"
else
  if [[ -s "$RELEASE_DIR/active" ]]; then
    read -r prior revision < "$RELEASE_DIR/active"
    launch "$prior" "$revision"
  fi
  exit 1
fi
