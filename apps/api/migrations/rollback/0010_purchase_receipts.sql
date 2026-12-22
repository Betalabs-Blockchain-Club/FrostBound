-- Removes the receipt queue and its history. Purchases, refunds and balances
-- are untouched; events already on chain stay there. Switch
-- PURCHASE_RECEIPTS_ENABLED and PURCHASE_RECEIPT_WORKER_ENABLED off first, and
-- export the table if the hashes are wanted.
DROP TABLE IF EXISTS purchase_receipts;
DELETE FROM schema_migrations WHERE version = '0010_purchase_receipts.sql';
