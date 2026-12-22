-- Undoes 0011. Receipts that were published go back to pending in this
-- database (their events stay on chain), because the old one-receipt-per-
-- transaction index cannot hold ten receipts in one transaction. Export
-- receipt_transactions and the transaction_hash columns first if the hashes
-- are wanted. Purchases, refunds and balances are untouched.
UPDATE purchase_receipts
SET status = 'queued', transaction_hash = NULL, block_number = NULL,
    confirmed_at = NULL, updated_at = now()
WHERE log_index IS NOT NULL;
DROP TABLE IF EXISTS chain_contracts;
DROP TABLE IF EXISTS receipt_transactions;
DROP INDEX IF EXISTS purchase_receipts_event_unique;
DROP INDEX IF EXISTS purchase_receipts_hash_idx;
ALTER TABLE purchase_receipts DROP COLUMN IF EXISTS log_index;
ALTER TABLE purchase_receipts DROP COLUMN IF EXISTS block_hash;
CREATE UNIQUE INDEX IF NOT EXISTS purchase_receipts_hash_unique
  ON purchase_receipts (transaction_hash);
DELETE FROM schema_migrations WHERE version = '0011_receipt_publishing.sql';
