-- Player levels are worked out from settled purchase records, which already
-- exist, so nothing needs backfilling. This adds the audit of refunds, which
-- stop a purchase counting. Old point tables are kept for history and are no
-- longer written. Safe to run more than once.
CREATE TABLE IF NOT EXISTS purchase_refunds (
  source_purchase_id text PRIMARY KEY,
  player_id text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  actor_id text NOT NULL,
  reason text NOT NULL CHECK (length(reason) >= 3),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Quests no longer award points.
ALTER TABLE daily_quest_completions DROP COLUMN IF EXISTS community_points;
