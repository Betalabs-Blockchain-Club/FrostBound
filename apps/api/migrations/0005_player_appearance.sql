-- One look per player. The server validates it before it is stored.
CREATE TABLE IF NOT EXISTS player_appearance (
  player_id text PRIMARY KEY,
  appearance jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_outfits (
  player_id text PRIMARY KEY,
  outfits jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
