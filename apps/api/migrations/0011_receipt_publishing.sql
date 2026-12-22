-- Receipts are published by an administrator from MetaMask, up to ten to a
-- transaction, and then followed by the server with read-only access.
-- Additive and safe to run more than once: nothing is dropped or rewritten
-- except the one-receipt-per-transaction index, which batches cannot obey.
--
-- A receipt's status now means:
--   queued      Pending: written with the purchase, not yet published
--   confirming  its transaction is mined, with fewer than the required
--               confirmations
--   confirmed   its event is on chain with the required confirmations
-- ('submitted' and 'failed' were the old signing worker's; none is produced
-- any more.)

ALTER TABLE purchase_receipts ADD COLUMN IF NOT EXISTS log_index integer;
ALTER TABLE purchase_receipts ADD COLUMN IF NOT EXISTS block_hash text;

-- Ten receipts share a transaction hash, but not a log.
DROP INDEX IF EXISTS purchase_receipts_hash_unique;
CREATE INDEX IF NOT EXISTS purchase_receipts_hash_idx
  ON purchase_receipts (transaction_hash) WHERE transaction_hash IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS purchase_receipts_event_unique
  ON purchase_receipts (transaction_hash, log_index) WHERE log_index IS NOT NULL;

-- Anything the old worker had begun but never confirmed is simply pending.
UPDATE purchase_receipts
SET status = 'queued', transaction_hash = NULL, signed_transaction = NULL,
    signer_nonce = NULL, sender = NULL, replaced_hashes = '{}',
    block_number = NULL, updated_at = now()
WHERE status IN ('submitted', 'failed');

-- Every transaction an administrator has published.
CREATE TABLE IF NOT EXISTS receipt_transactions (
  transaction_hash text PRIMARY KEY CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  chain_id integer NOT NULL DEFAULT 80002 CHECK (chain_id = 80002),
  contract_address text NOT NULL,
  -- The administrator's wallet, as the chain reports it.
  sender text NOT NULL,
  status text NOT NULL DEFAULT 'confirming'
    CHECK (status IN ('confirming', 'confirmed', 'failed', 'dropped')),
  receipt_count integer NOT NULL CHECK (receipt_count BETWEEN 1 AND 10),
  block_number bigint,
  block_hash text,
  gas_used numeric(78, 0),
  effective_gas_price numeric(78, 0),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  -- The last time the chain showed this transaction.
  last_seen_at timestamptz,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS receipt_transactions_open_idx
  ON receipt_transactions (status, submitted_at) WHERE status = 'confirming';

-- Contracts deployed from the admin page, once the server has checked them.
CREATE TABLE IF NOT EXISTS chain_contracts (
  id bigserial PRIMARY KEY,
  name text NOT NULL CHECK (name IN ('purchase_receipt')),
  chain_id integer NOT NULL DEFAULT 80002 CHECK (chain_id = 80002),
  address text NOT NULL CHECK (address ~ '^0x[0-9a-f]{40}$'),
  transaction_hash text NOT NULL UNIQUE CHECK (transaction_hash ~ '^0x[0-9a-f]{64}$'),
  deployer text NOT NULL,
  block_number bigint NOT NULL,
  runtime_code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, chain_id, address)
);
