# Desk API and recovery

Use JSON. POST /login accepts name and password. Supply its token as a Bearer credential for /api. All roles can read and preview. Supply separate network credentials using the setup script. Tokens expire after SESSION_SECONDS (default 2700). Both servers check the signed session ID against the PostgreSQL revocation table on every authenticated call. POST /api/logout with {} revokes that ID. To keep the table small an administrator can remove expired revocations after JWT expiry.

The command address is POST /api/show/:id. Show names match `^[a-z0-9-]{1,40}$`. Supply a key of 1–80 alphanumeric, dash or underscore characters, the observed integer version and an action. Every command permits an optional 1–512 character evidence string. Keep secrets out of all inputs recorded in the journal. Additional action fields are limited to those below.

|Action|Actor|Fields and result|
|---|---|---|
|open|director|Optional score and optional parent show name with that score. Creates Live version one only for a feasible score. A new name with a revised score keeps the old show intact.|
|queue|director|target in label order, including stationary cubes. Must be guaranteed. Enters Pending without charging.|
|record|operator|stall of -1 or a moving index still eligible. Charges once and returns Live.|
|submit|director|No extras. Completed Live goes to Review.|
|publish|critic|No extras. Verify the opening certificate, independently replay realised motion, and recheck the guarantee at every recorded queue. Any discrepancy prevents publication.|

GET /api/score returns the default score and model. GET /api/show/:id returns a snapshot with the frozen score and model, masks and wall. Append /events for ordered decisions or /plan or /analysis for the worker result with legal count, guaranteed targets, witness and certificate. POST /api/show/:id/check takes target and optional stall. It can expose a failed outcome without a write. These reads and checks accept ?at=integer, where zero is Dark and omission means live. POST /api/solve takes score and optional boolean repair. A losing but well-formed script returns a result with a null plan. Consent occurs through a separate open action. A parent name is a provenance label and can refer to an unpublished draft. The service cannot authenticate the contents of a private draft from that name alone.

Expect 200 reads and 201 accepted POSTs. Invalid payloads return 400, invalid credentials 401, denied roles 403 and version, key, policy or phase conflicts 409. A database failure returns 503. Follow X-Request-Id to the matching structured log and the journal request field. X-Node identifies the process and X-Cache distinguishes hit, miss or fallback on show reads.

## Ordering and durability

PostgreSQL transactions acquire an advisory lock on the hash of the show name, then an existing show row for update. This also serializes creation. No transaction takes a second show lock. Unrelated names can proceed independently except for hash collisions. Lock acquisition times out after four seconds. The actor, show and key lookup precedes the stale version check. The normalized validated command includes evidence, action, observed version and all payload fields. Retries return the persisted original response. A changed meaning conflicts. One transaction saves the state and inserts the journal row and response. A database trigger rejects edits, deletion and truncation of historical rows. Database owners can still change the schema, so independent backups remain necessary.

The TypeORM migration runner serializes schema installation. It runs automatically at startup and explicitly via `docker compose run --rm --no-deps east node dist/migrate.js` once PostgreSQL is healthy. Version 2 preserves legacy rows and broadens key scope to the actor. Old records lacking the original lighting artifact or response cannot prove historical model identity or byte-identical retry results. Use new shows for certification. The unique B-tree on (show,version) serves historical reads directly with one index entry per new decision, adding write and storage overhead. See evidence/sql.txt for a measured lookup on 100,001 rows and a two-client contention test.

Redis stores derived views for 20 seconds at `stage:v2:<id>:<cut>:<SHA256 of head>`. Every request resolves the head from PostgreSQL first. A commit changes the namespace immediately, even if an old read finishes later. A cache hit saves projection work and a historical lookup. The head and session queries remain. Redis failure falls back to regeneration. No cached response can substitute for an unavailable authority.

For an interrupted show, export GET /api/show/:id/events?at=2 after the first queue. Use `node scripts/replay.cjs path/to/export.json 2`. Replay starts from home using the frozen score, release and lighting model, recalculates poses, projected cue sets, two-frame seals and costs, and rejects the earliest differing recorded state. Standalone replay checks each queue with the independent exhaustive oracle, including the preference annotation. Publication separately checks this with the worker. Only the operator may resume Pending. Replaying the original queue returns its original Pending response even after later decisions. Preserve the validated ordered commands and receipts, opening configuration, actor identities, stable keys, versions and original responses. Current and previous poses, stall allowance, masks, totals and the policy continuation can be regenerated. The service also persists the head for fast restart.

## Repeatable checks

With the network stack running and a local build available, execute the following. The session check temporarily launches one additional private replica with two-second sessions. The SQL test creates and removes its own isolated schema.

```sh
BASE_URL=http://127.0.0.1:8080 EXPECT_REDIS=1 node --env-file=.env --test tests/api.test.cjs
scripts/sql-check.sh
scripts/session-check.sh
node scripts/expiry.cjs
prefix=$(mktemp -d)
npm install --prefix "$prefix" --ignore-scripts newman@6.2.3
NODE_PATH="$prefix/node_modules" node --env-file=.env scripts/postman.cjs
```

The Postman collection in ops can also be run in order with private environment variables base, directorPassword, operatorPassword and criticPassword. Each run creates a new show and signs out each role. Evidence is in evidence/api.txt, evidence/sql.txt, evidence/sessions.txt, evidence/expiry.txt and evidence/postman.txt.
