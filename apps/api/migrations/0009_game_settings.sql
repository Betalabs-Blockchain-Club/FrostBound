-- Administrator changes to game operations, and who made them.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS game_settings (
  section text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS game_audit (
  id text PRIMARY KEY,
  record jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
