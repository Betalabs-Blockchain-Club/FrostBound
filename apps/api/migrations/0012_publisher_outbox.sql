-- Crash recovery for the automated publisher. Before it broadcasts a
-- transaction it signs it locally and records the signed bytes and hash here,
-- so after any crash the next start can find that transaction on chain (or
-- send the same bytes again) instead of building a second one.
--
-- Additive and safe to run more than once. A receipt's own status is not
-- changed by this table; receipts stay 'queued' until the transaction has been
-- read back from the chain and every event checked against the database.
--
--   signed     recorded, maybe not broadcast yet
--   broadcast  sent; waiting to be mined
--   recorded   mined, verified and attached to its receipts
--   reverted   mined but failed; its receipts are still queued
--   dropped    the account's nonce was used by something else; receipts queued

CREATE TABLE IF NOT EXISTS receipt_publisher_outbox (
  transaction_hash text PRIMARY KEY,
  sender text NOT NULL,
  contract_address text NOT NULL,
  nonce bigint NOT NULL,
  raw_transaction text NOT NULL,
  receipt_ids text[] NOT NULL,
  max_fee_per_gas numeric NOT NULL,
  gas_limit numeric NOT NULL,
  status text NOT NULL
    CHECK (status IN ('signed', 'broadcast', 'recorded', 'reverted', 'dropped')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(receipt_ids) BETWEEN 1 AND 10)
);

-- At most one unresolved transaction per publishing account, even if two API
-- processes run: the second cannot record a second batch.
CREATE UNIQUE INDEX IF NOT EXISTS receipt_publisher_outbox_open
  ON receipt_publisher_outbox (sender)
  WHERE status IN ('signed', 'broadcast');
CREATE INDEX IF NOT EXISTS receipt_publisher_outbox_created
  ON receipt_publisher_outbox (created_at);
