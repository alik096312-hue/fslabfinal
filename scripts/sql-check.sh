#!/usr/bin/env bash
# Use a throwaway search path so an upgrade rehearsal never alters the studio.
set -euo pipefail
schema=lab_$$
sql() { docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U stage -d stage "$@"; }
sql -c "CREATE SCHEMA $schema"
trap 'sql -c "DROP SCHEMA $schema CASCADE"' EXIT
{
 echo "SET search_path=$schema;"
 cat <<'OLD'
CREATE TABLE IF NOT EXISTS show (id varchar PRIMARY KEY, state text NOT NULL);
CREATE TABLE IF NOT EXISTS decision (
 seq serial PRIMARY KEY, show varchar NOT NULL REFERENCES show(id),
 version integer NOT NULL, actor varchar NOT NULL, key varchar NOT NULL,
 command text NOT NULL, snapshot text NOT NULL, "at" varchar NOT NULL,
 UNIQUE(show,version), UNIQUE(show,key)
);
INSERT INTO show VALUES ('retained','{"version":1,"phase":"Live","cells":[0,2,16],"pending":[],"tick":0,"energy":0,"loss":0,"fault":false}');
INSERT INTO decision(show,version,actor,key,command,snapshot,"at") SELECT id,1,'director','one','{"key":"one","version":0,"action":"open"}',state,now() FROM show;
OLD
 cat ops/schema.sql
 cat <<'TEST'
SELECT version,applied FROM schema_version;
DO $$BEGIN
IF NOT EXISTS(SELECT FROM decision d JOIN show s ON d.show=s.id WHERE d.snapshot=s.state AND d.key='one') THEN RAISE EXCEPTION 'Upgrade lost data'; END IF;
BEGIN DELETE FROM decision WHERE show='retained'; RAISE EXCEPTION 'Unprotected journal';
EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Journal is append only' THEN RAISE; END IF; END;
END$$;
SELECT id,state FROM show;
INSERT INTO show SELECT 'synthetic-'||n,'{}' FROM generate_series(1,5000)n;
INSERT INTO decision(show,version,actor,key,command,snapshot,"at") SELECT id,n,'director','k'||n,'{}','{}',now() FROM show,generate_series(1,20)n WHERE id LIKE 'synthetic-%';
ANALYZE decision;
EXPLAIN (ANALYZE,BUFFERS) SELECT * FROM decision WHERE show='synthetic-3741' AND version=11;
TEST
} | sql
sql -c "BEGIN; SELECT pg_backend_pid(), pg_advisory_xact_lock(hashtext('$schema')); SELECT pg_sleep(3); COMMIT;" &
holder=$!
sleep .6
sql <<SQL
BEGIN;
SET LOCAL lock_timeout='350ms';
SELECT pg_backend_pid(),clock_timestamp();
DO \$\$ BEGIN
 BEGIN PERFORM pg_advisory_xact_lock(hashtext('$schema')); RAISE EXCEPTION 'Missing exclusion';
 EXCEPTION WHEN lock_not_available THEN RAISE NOTICE 'Contested creation timed out as expected'; END;
END \$\$;
SELECT clock_timestamp(),pg_advisory_xact_lock(hashtext('${schema}_other'));
COMMIT;
SQL
wait "$holder"
sql -c "SELECT clock_timestamp(),pg_advisory_xact_lock(hashtext('$schema'))"
