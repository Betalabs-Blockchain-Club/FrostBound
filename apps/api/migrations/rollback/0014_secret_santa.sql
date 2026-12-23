-- Removes Secret Santa entirely: registrations, pairs, messages and reports.
-- Export first if the messages matter. Nothing else in the schema refers to
-- these tables.
DROP TABLE IF EXISTS secret_santa_reports;
DROP TABLE IF EXISTS secret_santa_messages;
DROP TABLE IF EXISTS secret_santa_participants;
DROP TABLE IF EXISTS secret_santa_pairs;
DROP TABLE IF EXISTS secret_santa_events;
DELETE FROM schema_migrations WHERE version LIKE '0014%';
