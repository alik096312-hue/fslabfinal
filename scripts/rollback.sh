#!/usr/bin/env bash
# Isolated candidate on a single replica in this lab project. Leave west serving.
set -euo pipefail
export BASE_URL=${BASE_URL:-http://127.0.0.1:8080}
export CHECK_SHOW=$(node -p "require('./evidence/premiere.json')[0].show") CHECK_ONLY=yes
stable=$(docker inspect --format '{{.Image}}' "$(docker compose ps -q east)")
previous=$(docker image inspect --format '{{.Id}}' "${PREVIOUS_IMAGE:-parallax:first}")
[[ "$stable" != "$previous" ]]
echo "Known publication $CHECK_SHOW on $stable"
# Previous software deliberately fails the release identity gate.
restore() {
 IMAGE="$stable" docker compose up -d --no-build --wait --no-deps east
 test "$(docker inspect --format '{{.Image}}' "$(docker compose ps -q east)")" = "$stable"
 docker compose exec -T edge nginx -s reload
 echo "Restored $stable"
 node --env-file=.env scripts/smoke.cjs
}
trap restore EXIT
IMAGE="$previous" RELEASE_ID=wrong-revision docker compose up --no-build --no-deps -d --wait east
docker compose exec -T east node -e 'fetch("http://127.0.0.1:3000/health").then(r=>r.json()).then(h=>{console.log("candidate",h); if(h.release!=="wrong-revision")process.exit(1)})'
echo "Candidate $previous rejected by expected release gate"
