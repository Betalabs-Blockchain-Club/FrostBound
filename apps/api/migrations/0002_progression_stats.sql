CREATE TABLE IF NOT EXISTS player_progression_stats (
  player_id text PRIMARY KEY,
  activity_completions integer NOT NULL DEFAULT 0 CHECK (activity_completions >= 0),
  tree_contributions integer NOT NULL DEFAULT 0 CHECK (tree_contributions >= 0),
  first_point_at timestamptz NOT NULL
);
