# Parallax • festival-v1 • 241889

Use Bash, Docker Compose v2 with BuildKit, Node 22.12+ in the 22 series or Node 24 and npm. Start in a fresh extracted directory. The starter's single-process profile remains available for development. Use Compose for assessment. Do not expose these HTTP services to the internet.

## Clean launch

```bash
sha256sum -c MANIFEST.sha256
npm ci
npm run check && npm run build
node scripts/setup.cjs
chmod 644 ops/*.yml ops/*.json ops/*.sql ops/*.conf
bash ops/build.sh
docker compose up --no-build -d --wait --wait-timeout 240
export BASE_URL=http://127.0.0.1:8080
node --env-file=.env scripts/smoke.cjs
```

Run setup once. The helper seeds an isolated npm cache from the lock on the host and runs npm ci offline inside Docker. Direct builds on networked Docker hosts also work with `docker build -t parallax:local .`. For a restricted home directory set `export npm_config_cache=/tmp/parallax-npm`. The app is at http://127.0.0.1:8080. Use separate profiles and the corresponding randomly generated role values from .env. Keep that file private. See docs/UI.md and API.md. No public PostgreSQL or Redis ports. Use `docker compose down` to stop without deleting the volume. Keep the project name and .env stable on restart.

## Checks and rehearsals

These commands update local evidence. Preserve the submitted files separately. The browser driver needs Chromium at /usr/bin/chromium or CHROME set to a compatible executable.

```bash
export BASE_URL=http://127.0.0.1:8080
EXPECT_REDIS=1 node --env-file=.env --test tests/*.test.cjs
node --env-file=.env scripts/browser.cjs
npm run train && npm run evaluate
node scripts/proofs.cjs
node scripts/verify.cjs --optimal evidence/proofs/{twins,ferryman,matinee,ferryman-toggle,concession,probe}.json
node --env-file=.env scripts/festival.cjs premiere
node --env-file=.env scripts/festival.cjs preferred
bash scripts/tide.sh
node scripts/replay.cjs evidence/encore.json
node scripts/replay.cjs evidence/premiere.json 2
bash scripts/sql-check.sh
bash scripts/session-check.sh
bash scripts/restore.sh
```

The tide helper uses its own parallaxtide project, database and proxy on 8081. Stop with `docker compose -p parallaxtide down`. The restore script makes a new show with A stalled and no outcome after queue v4. It streams a PostgreSQL backup into a separate container with no external network, replays both shows, verifies the retried reservation and resumes only on the copy. It removes the temporary copy. To check the negative control separately run `node scripts/verify.cjs evidence/proofs/tampered.json`. Expect a nonzero exit.

To repeat after changing session duration, preserve the publication from premiere.

```bash
export CHECK_SHOW=$(node -p "require('./evidence/premiere.json')[0].show")
export SESSION_SECONDS=1800
docker compose up --no-build -d --wait --wait-timeout 240
node --env-file=.env scripts/smoke.cjs
```

The default is 2700 seconds. The network profile also accepts SCORE, IMAGE, RELEASE_ID and MODEL_FILE. For fixed lighting create data/fixed.json containing `{"version":"fixed-half","constant":0.5}`, rebuild the image and set MODEL_FILE=data/fixed.json on both replicas before launch. Use a fresh show. Existing shows keep their original model. A logit replacement needs version and w in intercept, contrast, focus, haze order. Rebuild after changing data.

## Isolated operations drills

Run only against your disposable Orbit project with default monitoring ports. The loss test stops west, exercise stops cache and database in turn and replaces east. Run telemetry before replacing replicas. The rollback drill needs a second distinct compatible image already tagged locally. Set PREVIOUS_IMAGE to that tag.

```bash
node --env-file=.env scripts/load.cjs
node --env-file=.env scripts/load.cjs --loss
node --env-file=.env scripts/telemetry.cjs
node --env-file=.env scripts/exercise.cjs
bash scripts/rollback.sh
```

Prometheus at 127.0.0.1:9090 scrapes every two seconds. Grafana at 127.0.0.1:3100 uses admin and GRAFANA_PASSWORD. Open Parallax | Network. Data ports are internal. The dashboard and rules are provisioned from ops. Only the database volume must survive recreation. Preserve exported incident data before taking monitoring down.

**ReplicaLost** fires after six seconds with fewer than two healthy targets. Inspect up by instance, the health endpoint, response X-Node and compose logs. Keep the healthy instance serving, restore the missing service with `docker compose up -d --wait --no-deps west` for a west failure. Confirm both targets up and actual traffic from both before closing.

**SlowConsole** fires after one minute with aggregate histogram p95 over 0.5 seconds across two-minute windows. Inspect request classes, client timings, cache fallback, database locks, RSS and worker demand. Stop optional calculations or restore Redis if indicated. Check live reads below 500 ms and stable panels for a full two-minute window. The aggregate histogram includes other routes. It cannot by itself establish live-read latency.

## Viva drill

1. Queue the recommended first Twins target. Follow web/store.js commit through ConsoleApi, Ledger.apply, Calculator and decide. The transaction reserves v2. Match X-Request-Id to decision.request and the actor, key and target in Journal. Only operator record charges energy.
2. In Score move the first cue to tick 1. Analyse privately. One static set still exists, but a stall prevents the exact image. Review the six changes before accepting into another show.
3. On the original choose A stalled. Confirm A remains at 0, B reaches 5, two energy units were requested and a second stall is unavailable. Expand the opening worst branch separately. B at beat 5 misses a vertical descent. Repeating that instruction costs two units. Compare (14,2044) with (12,1963).
4. On a disposable copy change the evidence limit in src/show.ts from 512 to 256. Add a 257-character evidence rejection to tests/api.test.cjs. Build and redeploy before repeating the HTTP tests. Keep the original configuration for the recorded release. For a new score calculate again and inspect its own target and attaining branch.
