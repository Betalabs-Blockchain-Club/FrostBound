-- Accounts whose rewards are paused after repeated signs of scripted play.
-- Safe to run more than once. Touches no balance, inventory, purchase or
-- receipt table.
CREATE TABLE IF NOT EXISTS reward_holds (
  player_id text PRIMARY KEY,
  reason text NOT NULL DEFAULT '',
  strikes integer NOT NULL DEFAULT 0,
  flagged_at timestamptz NOT NULL DEFAULT now(),
  released_by text,
  released_at timestamptz
);

CREATE INDEX IF NOT EXISTS reward_holds_open_idx
  ON reward_holds (flagged_at) WHERE released_at IS NULL;
