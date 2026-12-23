-- Manual rollback for 0006. Do not run it as part of the forward migrations.
BEGIN;

INSERT INTO player_balances (player_id, resource, quantity)
SELECT player_id, resource, quantity FROM retired_balances
ON CONFLICT (player_id, resource)
DO UPDATE SET quantity = player_balances.quantity + EXCLUDED.quantity;

DELETE FROM retired_balances;

COMMIT;
