-- Durable, append-only record of administrator and moderator actions.
-- Safe to run more than once.
--
-- * Rows can be added and read, never changed or removed: triggers refuse
--   UPDATE, DELETE and TRUNCATE for every role, the table owner included.
-- * Each row carries a hash of the previous row, so a gap or an edit made with
--   superuser rights shows up in verify_admin_audit_chain().
-- * Old rows leave only through purge_admin_audit(), which refuses to remove
--   anything younger than 365 days. Nothing calls it automatically; see
--   docs/security/audit-log.md for the schedule and the grants.
CREATE TABLE IF NOT EXISTS admin_audit_log (
  seq bigserial PRIMARY KEY,
  id text NOT NULL UNIQUE,
  actor_id text NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 128),
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 100),
  target text NOT NULL CHECK (length(target) <= 300),
  reason text NOT NULL CHECK (length(reason) <= 1000),
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  prev_hash text,
  row_hash text NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_audit_log_occurred_idx
  ON admin_audit_log (occurred_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_actor_idx
  ON admin_audit_log (actor_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION admin_audit_row_hash(
  p_prev text, p_id text, p_actor text, p_action text, p_target text,
  p_reason text, p_occurred timestamptz
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(
    coalesce(p_prev, '') || '|' || p_id || '|' || p_actor || '|' || p_action
    || '|' || p_target || '|' || p_reason || '|'
    || to_char(p_occurred AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'UTF8')), 'hex')
$$;

-- The only way the application adds a row. A retry of the same id is a no-op.
CREATE OR REPLACE FUNCTION append_admin_audit(
  p_id text, p_actor text, p_action text, p_target text, p_reason text,
  p_occurred timestamptz
) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  prev text;
  made bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(81746232);
  SELECT seq INTO made FROM admin_audit_log WHERE id = p_id;
  IF made IS NOT NULL THEN RETURN made; END IF;
  SELECT row_hash INTO prev FROM admin_audit_log ORDER BY seq DESC LIMIT 1;
  INSERT INTO admin_audit_log
    (id, actor_id, action, target, reason, occurred_at, prev_hash, row_hash)
  VALUES
    (p_id, p_actor, p_action, p_target, p_reason, p_occurred, prev,
     admin_audit_row_hash(prev, p_id, p_actor, p_action, p_target, p_reason,
                          p_occurred))
  RETURNING seq INTO made;
  RETURN made;
END $$;

CREATE OR REPLACE FUNCTION admin_audit_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('frostbound.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'admin_audit_log is append-only (% refused)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

DROP TRIGGER IF EXISTS admin_audit_no_change ON admin_audit_log;
CREATE TRIGGER admin_audit_no_change
  BEFORE UPDATE OR DELETE ON admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION admin_audit_guard();

DROP TRIGGER IF EXISTS admin_audit_no_truncate ON admin_audit_log;
CREATE TRIGGER admin_audit_no_truncate
  BEFORE TRUNCATE ON admin_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION admin_audit_guard();

-- Returns the first sequence number whose hash does not match, or NULL if the
-- whole chain is intact. Rows purged from the front are allowed: the first
-- remaining row is trusted as the start.
CREATE OR REPLACE FUNCTION verify_admin_audit_chain() RETURNS bigint
LANGUAGE plpgsql STABLE AS $$
DECLARE
  r record;
  expected_prev text := NULL;
  first boolean := true;
BEGIN
  FOR r IN SELECT * FROM admin_audit_log ORDER BY seq LOOP
    IF NOT first AND r.prev_hash IS DISTINCT FROM expected_prev THEN
      RETURN r.seq;
    END IF;
    IF r.row_hash <> admin_audit_row_hash(
         r.prev_hash, r.id, r.actor_id, r.action, r.target, r.reason,
         r.occurred_at) THEN
      RETURN r.seq;
    END IF;
    expected_prev := r.row_hash;
    first := false;
  END LOOP;
  RETURN NULL;
END $$;

-- Retention. Run by the database owner on a schedule, never by the API.
CREATE OR REPLACE FUNCTION purge_admin_audit(p_older_than interval)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE removed bigint;
BEGIN
  IF p_older_than < interval '365 days' THEN
    RAISE EXCEPTION 'audit rows younger than 365 days are never purged';
  END IF;
  PERFORM set_config('frostbound.audit_purge', 'on', true);
  DELETE FROM admin_audit_log WHERE occurred_at < now() - p_older_than;
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM set_config('frostbound.audit_purge', 'off', true);
  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION purge_admin_audit(interval) FROM PUBLIC;
