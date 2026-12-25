-- The most level-ups the village has ever reached, so refunds and players
-- leaving never take progress back. Safe to run more than once.
ALTER TABLE tree_state
  ADD COLUMN IF NOT EXISTS peak_level_ups integer NOT NULL DEFAULT 0
  CHECK (peak_level_ups >= 0);
