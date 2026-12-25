-- Moderation: a warning shown to a player, and a lock on their messaging.
-- Safe to run more than once. Touches no balance, inventory, purchase or
-- receipt table.
CREATE TABLE IF NOT EXISTS player_restrictions (
  player_id text PRIMARY KEY,
  messaging_locked boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  locked_by text,
  locked_at timestamptz,
  lifted_by text,
  lifted_at timestamptz
);

CREATE TABLE IF NOT EXISTS player_warnings (
  id text PRIMARY KEY,
  player_id text NOT NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  issued_by text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz
);

CREATE INDEX IF NOT EXISTS player_warnings_pending_idx
  ON player_warnings (player_id) WHERE acknowledged_at IS NULL;
