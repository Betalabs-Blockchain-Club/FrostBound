-- Treasury funding of player wallets on Polygon Amoy. One claim per player and
-- per recipient, one transaction per nonce, so nobody can be funded twice.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS treasury_claims (
  operation_id text PRIMARY KEY,
  player_id text NOT NULL UNIQUE,
  recipient text NOT NULL UNIQUE,
  status text NOT NULL,
  signer_nonce integer UNIQUE,
  transaction_hash text UNIQUE,
  record jsonb NOT NULL,
  -- A signed transfer, kept so the very same bytes can be sent again.
  signed_transaction text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS treasury_state (
  id integer PRIMARY KEY CHECK (id = 1),
  paused boolean NOT NULL DEFAULT false,
  next_nonce integer
);

CREATE TABLE IF NOT EXISTS treasury_audit (
  id text PRIMARY KEY,
  record jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
