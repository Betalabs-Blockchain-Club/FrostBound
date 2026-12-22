-- One on-chain receipt for each Snowflake purchase, and for each refund. The
-- row is the receipt and its outbox entry. It is written in the same
-- transaction as the purchase, and never changes the purchase itself.
-- Additive and safe to run more than once.
CREATE TABLE IF NOT EXISTS purchase_receipts (
  -- The bytes32 the contract keys this receipt by.
  id text PRIMARY KEY CHECK (id ~ '^0x[0-9a-f]{64}$'),
  kind text NOT NULL CHECK (kind IN ('purchase', 'refund')),
  source_purchase_id text NOT NULL
    REFERENCES cottage_decoration_purchases (source_purchase_id),
  -- A refund's original purchase receipt.
  parent_id text REFERENCES purchase_receipts (id),
  player_id text NOT NULL,
  item_id text NOT NULL,
  player_reference text NOT NULL,
  item_reference text NOT NULL,
  snowflakes integer NOT NULL CHECK (snowflakes > 0),
  occurred_at timestamptz NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,

  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'submitted', 'confirming', 'confirmed', 'failed')),
  chain_id integer NOT NULL DEFAULT 80002 CHECK (chain_id = 80002),
  contract_address text,
  sender text,
  signer_nonce integer,
  transaction_hash text,
  -- Earlier hashes at the same nonce, replaced by a higher fee.
  replaced_hashes text[] NOT NULL DEFAULT '{}',
  -- Kept so the very same bytes can be sent again. Never returned by the API.
  signed_transaction text,
  max_fee_per_gas numeric(78, 0),
  max_priority_fee_per_gas numeric(78, 0),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error text,
  submitted_at timestamptz,
  block_number bigint,
  gas_used numeric(78, 0),
  effective_gas_price numeric(78, 0),
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  UNIQUE (kind, source_purchase_id),
  CHECK ((kind = 'refund') = (parent_id IS NOT NULL)),
  CHECK (status <> 'confirmed' OR (transaction_hash IS NOT NULL AND block_number IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS purchase_receipts_hash_unique
  ON purchase_receipts (transaction_hash);
-- One receipt per treasury nonce.
CREATE UNIQUE INDEX IF NOT EXISTS purchase_receipts_nonce_unique
  ON purchase_receipts (sender, signer_nonce);
CREATE INDEX IF NOT EXISTS purchase_receipts_open_idx
  ON purchase_receipts (status, created_at)
  WHERE status IN ('queued', 'submitted', 'confirming');
CREATE INDEX IF NOT EXISTS purchase_receipts_player_idx
  ON purchase_receipts (player_id, created_at DESC);
