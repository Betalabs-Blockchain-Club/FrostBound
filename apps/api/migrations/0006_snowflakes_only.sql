-- Snowflakes are the only currency. Retired balances could never buy shop
-- items, so they are not converted: they are moved to an archive, from which
-- rollback/0006_snowflakes_only.sql puts them back. Snowflake balances, ledger
-- history, purchases, inventory and quest records are not touched.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS retired_balances (
  player_id text NOT NULL,
  resource text NOT NULL,
  quantity bigint NOT NULL CHECK (quantity >= 0),
  archived_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, resource)
);

INSERT INTO retired_balances (player_id, resource, quantity)
SELECT player_id, resource, quantity
FROM player_balances
WHERE resource <> 'snowflakes'
ON CONFLICT (player_id, resource)
DO UPDATE SET quantity = retired_balances.quantity + EXCLUDED.quantity;

DELETE FROM player_balances WHERE resource <> 'snowflakes';

