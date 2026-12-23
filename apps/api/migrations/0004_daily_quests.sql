CREATE TABLE IF NOT EXISTS daily_quest_assignments (
  player_id text NOT NULL,
  locality text NOT NULL,
  bucket_date date NOT NULL,
  quest_ids jsonb NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, locality, bucket_date)
);

-- The primary key is what makes a reward exactly once.
CREATE TABLE IF NOT EXISTS daily_quest_completions (
  player_id text NOT NULL,
  quest_id text NOT NULL,
  locality text NOT NULL,
  bucket_date date NOT NULL,
  community_points integer NOT NULL CHECK (community_points >= 0),
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, quest_id, bucket_date),
  CHECK (split_part(quest_id, '.', 1) = locality)
);
