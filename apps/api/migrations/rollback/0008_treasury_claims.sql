-- Removes the record of who has been funded. Export it first: without it a
-- player could claim again.
DROP TABLE IF EXISTS treasury_audit;
DROP TABLE IF EXISTS treasury_state;
DROP TABLE IF EXISTS treasury_claims;
