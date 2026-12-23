# Neon: server-side statement timeout and the application role

Nothing here has been run against the real database. Run it yourself, first on a
Neon branch (a copy-on-write clone of production) and only then on production.

The API's client-side `query_timeout` (15 s) only abandons a query; the server
keeps running it. A role-level `statement_timeout` makes Postgres cancel it.
Neon's pooler rejects `statement_timeout` as a connection parameter, so set it on
the role, which applies to every new session.

## 1. Find the role the API uses (read only)
```sql
SELECT current_user;
SELECT rolname, rolconfig FROM pg_roles WHERE rolname = current_user;
```

## 2. Set the timeouts on that role
Replace `app_role` with the name from step 1. Use a separate, non-owner role for
the API if you can (section 4).
```sql
ALTER ROLE app_role SET statement_timeout = '10s';
ALTER ROLE app_role SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE app_role SET lock_timeout = '5s';
```
The migration role needs longer: leave it alone, or
`ALTER ROLE migrator SET statement_timeout = '0';`.
Existing pooled sessions pick the change up as they are replaced; to be sure,
restart the API or use Neon's "Restart compute".

## 3. Verify (new connection, as the API's role)
```sql
SHOW statement_timeout;                      -- expect 10s
SELECT pg_sleep(12);                         -- expect: canceling statement due to statement timeout
SELECT rolconfig FROM pg_roles WHERE rolname = 'app_role';
```
From the shell, using the pooled string from your secret store (do not paste it
into history; `read -s`):
```bash
read -s DB; psql "$DB" -c "SHOW statement_timeout" -c "SELECT pg_sleep(12)"; unset DB
```
Roll back with `ALTER ROLE app_role RESET statement_timeout;`.

## 4. Least privilege for the API role (recommended)
The API needs to read and write its tables but not to alter them. After running
migrations as the owner:
```sql
CREATE ROLE frostbound_api LOGIN PASSWORD '<generated, stored in the secret store>';
GRANT CONNECT ON DATABASE <db> TO frostbound_api;
GRANT USAGE ON SCHEMA public TO frostbound_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO frostbound_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO frostbound_api;
-- The audit log is append-only for the API: it can add and read, nothing else.
REVOKE UPDATE, DELETE, TRUNCATE ON admin_audit_log FROM frostbound_api;
REVOKE ALL ON FUNCTION purge_admin_audit(interval) FROM frostbound_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO frostbound_api;
ALTER ROLE frostbound_api SET statement_timeout = '10s';
```
Check: `\dp admin_audit_log` shows only `r` (read) and `a` (append) for it. Use the
direct (non-pooler) string only for migrations (`DATABASE_URL`) and the pooled
string for the running API (`DATABASE_URL_POOLED`), as `.env.example` says.
