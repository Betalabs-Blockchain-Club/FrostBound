ALTER TABLE cottage_configurations
  ADD COLUMN IF NOT EXISTS cottage_id text,
  ADD COLUMN IF NOT EXISTS visit_visibility text NOT NULL DEFAULT 'private'
    CHECK (visit_visibility IN ('private', 'public'));

UPDATE cottage_configurations
SET cottage_id = 'cottage_' || md5(player_id)
WHERE cottage_id IS NULL;

INSERT INTO cottage_configurations (
  player_id, cottage_id, anchors, visit_visibility, updated_at
)
SELECT id, 'cottage_' || md5(id), '{}'::jsonb, 'private', now()
FROM players
ON CONFLICT (player_id) DO UPDATE
SET cottage_id = COALESCE(cottage_configurations.cottage_id, EXCLUDED.cottage_id);

ALTER TABLE cottage_configurations
  ALTER COLUMN cottage_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS cottage_configurations_cottage_id_unique
  ON cottage_configurations (cottage_id);

CREATE OR REPLACE FUNCTION create_player_cottage_configuration()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO cottage_configurations (
    player_id, cottage_id, anchors, visit_visibility, updated_at
  )
  VALUES (
    NEW.id, 'cottage_' || md5(NEW.id), '{}'::jsonb, 'private', now()
  )
  ON CONFLICT (player_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS players_create_cottage_configuration ON players;
CREATE TRIGGER players_create_cottage_configuration
AFTER INSERT ON players
FOR EACH ROW
EXECUTE FUNCTION create_player_cottage_configuration();

CREATE TABLE IF NOT EXISTS cottage_decoration_purchases (
  player_id text NOT NULL,
  idempotency_key text NOT NULL,
  item_id text NOT NULL,
  snowflake_price integer NOT NULL CHECK (snowflake_price > 0),
  source_purchase_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (player_id, idempotency_key)
);
