-- Undoes 0012. Only the publisher's crash-recovery log is dropped; receipts,
-- purchases and balances are untouched. Do it with the publisher switched off:
-- a transaction still waiting in the log would no longer be recoverable.
DROP TABLE IF EXISTS receipt_publisher_outbox;
