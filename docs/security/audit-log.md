# Administrator audit log

Table `admin_audit_log` (migration `0013_admin_audit_log.sql`; rollback in
`migrations/rollback/`). Written by `AdminAuditService`
(`apps/api/src/modules/admin/audit.ts`) for refunds, stage and game changes,
moderation, Secret Santa draws and chain actions.

- **Append-only.** Triggers refuse UPDATE, DELETE and TRUNCATE for every role,
  the owner included (`admin_audit_guard`). Verified against PostgreSQL 16 in
  `audit.db.test.ts`.
- **Tamper-evident.** Each row stores the previous row's hash. Check it:
  `SELECT verify_admin_audit_chain();` returns NULL when intact, otherwise the
  first bad `seq`. A superuser who disables the trigger and edits a row is
  caught by this, not prevented.
- **Writes** go through `append_admin_audit(...)`, which takes a lock, ignores a
  repeated id and computes the hash. A failed write is retried with backoff and
  kept in a bounded memory queue; `flush()` reports what is unsaved. If the API
  dies with events still queued they are lost: the log is complete only for
  events the API had stored.
- **Retention:** 400 days minimum policy, enforced floor of 365 days. Nothing
  deletes automatically. Run monthly as the database owner (never the API role):
  ```sql
  SELECT purge_admin_audit(interval '400 days');
  ```
  Export first if you need longer history:
  `\copy (SELECT * FROM admin_audit_log WHERE occurred_at < now() - interval '400 days') TO 'audit.csv' CSV HEADER`.
- **Access:** the API role may INSERT (through the function) and SELECT only
  (see `neon-hardening.md`, section 4). `GET /v1/admin/audit` is admin/staff only.
- **Order of deployment:** run `npm run db:migrate --workspace @frostbound/api`
  before starting a build that contains this change. The API loads the latest
  1000 events at start-up and refuses to start if the table is missing.
