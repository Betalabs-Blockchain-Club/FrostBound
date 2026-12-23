-- Removes the durable audit log. This destroys the audit history: export it
-- first (docs/security/audit-log.md).
DROP FUNCTION IF EXISTS purge_admin_audit(interval);
DROP FUNCTION IF EXISTS verify_admin_audit_chain();
DROP TABLE IF EXISTS admin_audit_log;
DROP FUNCTION IF EXISTS append_admin_audit(text, text, text, text, text, timestamptz);
DROP FUNCTION IF EXISTS admin_audit_guard();
DROP FUNCTION IF EXISTS admin_audit_row_hash(text, text, text, text, text, text, timestamptz);
DELETE FROM schema_migrations WHERE version LIKE '0013%';
