# Deployment runbook ($0 stack) — NOT EXECUTED; every step below needs your approval

Provider-neutral base: `docs/operations/DEPLOYMENT_RUNBOOK.md`. This file is the $0 specifics. Never paste secret values into a terminal log; set them through the host secret store / Pages dashboard.

## Preconditions (blockers)
1. Confirm in the Neon console which branch `DATABASE_URL*` points at; create a **separate production branch/project**.
2. Decide the persistent API host (FREE_TIER_ARCHITECTURE). No paid plan, no card on a billing-capable account without your explicit decision.
3. Polyfork licence still unresolved (`docs/polyfork-provenance.md`): decide before the public site ships the models.
4. Back up and reconcile first (DATABASE_MIGRATION_PLAN). Apply 0014 only after approval.

## Environment variable names
API: `NODE_ENV=production`, `APP_ORIGIN` (https Pages origin), `API_PORT`, `DATABASE_URL_POOLED` (`sslmode=require`), `DATABASE_URL` (direct, migrations only), `TRUST_PROXY_HOPS`, `RATE_LIMIT_ALLOW_LOCAL=true` (single instance; leave `REDIS_URL` unset), `AUTH_FIREBASE_PROJECT_ID`, `AUTH_ADMIN_EMAILS`, `AUTH_ALLOWED_EMAIL_DOMAINS` or `AUTH_ALLOWLIST_PATH`, receipts: `PURCHASE_RECEIPTS_ENABLED`, `PURCHASE_RECEIPT_PUBLISHER_ENABLED`, `PURCHASE_RECEIPT_CONTRACT_ADDRESS`, `PURCHASE_RECEIPT_CONFIRMATIONS`, `POLYGON_AMOY_CHAIN_ID=80002`, `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`, `POLYGON_AMOY_RPC_FALLBACK_SECRET_REF`, `RECEIPT_ADMIN_ADDRESS`, `RECEIPT_PUBLISHER_ADDRESS`, `RECEIPT_PUBLISHER_SIGNER_SECRET_REF`, `RECORD_PSEUDONYM_SECRET`; feature flags `POST_OFFICE_ENABLED`, `SECRET_SANTA_ENABLED`, `KITCHEN_ENABLED`, `COTTAGE_VISITING_ENABLED`. Must be **unset**: `ALLOW_DEV_AUTH`, `FIREBASE_AUTH_EMULATOR_HOST`, `CHAIN_INDEXER_ENABLED`, `VITE_DEMO_MODE`.
Web (build time): `VITE_API_BASE_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.

## Order
1. **Verify locally**: `npm ci && npm run lint && npm run typecheck && npm test && npm run build`.
2. **Database**: backup, restore test, migrate (DATABASE_MIGRATION_PLAN steps 1-8).
3. **API image**: `docker build -f Dockerfile.api -t frostbound-api .` then run read-only/unprivileged as in `docker-compose.example.yml` (drop the `redis` service and its `REDIS_URL`; add `RATE_LIMIT_ALLOW_LOCAL=true`).
4. **Config gate** (readiness: `curl -fsS https://<api-host>/health/ready` returns 200 only when the database answers): start with `NODE_ENV=production`; a bad value exits with variable names (no values). Check `curl -fsS https://<api-host>/health`.
5. **Tunnel/edge**: Cloudflare Tunnel to `127.0.0.1:3001` (free); set `TRUST_PROXY_HOPS=1`.
6. **Firebase**: add the Pages domain to authorised domains; confirm admin claims unchanged.
7. **Web**: `VITE_API_BASE_URL=https://<api-host> npm run build --workspace @frostbound/web`, then `npx wrangler pages deploy apps/web/dist --project-name frostbound` (free Pages; check the dashboard shows the Free plan).
8. **Smoke**: sign in with the admin and ordinary account; village loads; `/v1/me` 200; a purchase with receipts **disabled** first; then enable receipts and watch one publisher pass.
9. **Observe**: Neon console CU-hours and connections for 24 h; compare to CAPACITY_PLAN.

## Verification commands
`curl -fsS /health`; `npx vitest run src/config src/security` (apps/api); `docker logs <api>` (no secrets are logged); Neon: `SELECT count(*) FROM schema_migrations;`.
