CREATE TABLE IF NOT EXISTS show (id varchar PRIMARY KEY, state text NOT NULL);
CREATE TABLE IF NOT EXISTS decision (
 seq serial PRIMARY KEY, show varchar NOT NULL REFERENCES show(id),
 version integer NOT NULL, actor varchar NOT NULL, key varchar NOT NULL,
 command text NOT NULL, snapshot text NOT NULL, "at" varchar NOT NULL,
 UNIQUE(show,version), UNIQUE(show,key)
);
-- Upgrade 2. The starter used a narrower key scope and no response column.
CREATE TABLE IF NOT EXISTS schema_version(version int PRIMARY KEY, applied timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_version(version) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS revoked(id varchar PRIMARY KEY, expiry bigint NOT NULL);
DO $$ BEGIN
IF NOT EXISTS(SELECT FROM schema_version WHERE version=2) THEN
 ALTER TABLE decision DROP CONSTRAINT IF EXISTS decision_show_key_key;
 ALTER TABLE decision ADD CONSTRAINT actor_command UNIQUE(show,actor,key),
 ADD CONSTRAINT positive_version CHECK(version>0),
 ADD CONSTRAINT known_actor CHECK(actor IN ('director','operator','critic')),
 ADD COLUMN response text, ADD COLUMN request varchar;
 ALTER TABLE show ADD CONSTRAINT valid_name CHECK(id ~ '^[a-z0-9-]{1,40}$');
 INSERT INTO schema_version(version) VALUES (2);
END IF;
END $$;
CREATE OR REPLACE FUNCTION journal_guard() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Journal is append only'; END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE TRIGGER guard BEFORE UPDATE OR DELETE OR TRUNCATE ON decision
FOR EACH STATEMENT EXECUTE FUNCTION journal_guard();
