# Deployment, monitoring, backup and rollback runbook — issue #35

## Scope and unresolved provider choices

This runbook is provider-neutral because hosting, database, auth provider, queue, secret manager and RPC provider remain open decisions. Before a deployment, fill the environment/provider record below and add provider-specific commands. Do not substitute guessed production settings.

| Environment | App/API host     | Data project                 | Auth project | Secret store           | RPC primary/fallback | Operator  |
| ----------- | ---------------- | ---------------------------- | ------------ | ---------------------- | -------------------- | --------- |
| Local       | Vite / local API | Neon Singapore (development) | Firebase     | local `.env` (ignored) | disabled             | developer |
| Staging     | TBD              | TBD                          | TBD          | TBD                    | TBD                  | TBD       |
| Production  | TBD              | TBD                          | TBD          | TBD                    | TBD                  | TBD       |

Production must use a separate project, wallet signer, credentials, origins, admin identities and funding cap from staging. Polygon Amoy is the only event chain (`80002`); fail closed on any other chain. `DISTRIBUTION_WORKER_ENABLED`, `CHAIN_INDEXER_ENABLED` and `PURCHASES_ENABLED` default to false. `POST_OFFICE_ENABLED`, `SECRET_SANTA_ENABLED`, `KITCHEN_ENABLED` and `COTTAGE_VISITING_ENABLED` also default to false and require a separate privacy/moderation review before activation.

## Neon schema and runtime connections

The local API uses `DATABASE_URL_POOLED` for runtime queries. The migration
runner uses the direct `DATABASE_URL`; keep both values in the root `.env`
locally and in the deployment secret store in hosted environments. Neither is
frontend configuration. Apply migrations from the repository root with:

```sh
npm run db:migrate --workspace @frostbound/api
```

Migrations are ordered SQL files, applied transactionally, and recorded in
`schema_migrations`. They are additive and do not drop or rewrite existing
tables. Run them before starting a new API revision; startup fails if the
database is unavailable or the schema has not been migrated. The API does not
run schema changes automatically at startup.

`npm run db:smoke --workspace @frostbound/api` creates a uniquely named
non-deliverable test player record and reads it back through the PostgreSQL
player repository. The command intentionally leaves that record in place;
provide the same `neon-smoke-<uuid>` and `neon-smoke-<same-uuid>` arguments on a
later run to verify it again after restarting the API.

Embedded wallets use Firebase college-email OTP plus an API-issued short-lived
Privy JWT; Privy is not an alternate login. Configure the API issuer/audience
and public JWKS URL to match the Privy dashboard, and keep the JWT signing key
in the managed secret store. The client and Privy must support only Amoy
(`80002`). Keep `PRIVY_GAS_SPONSORSHIP_ENABLED=false` until the provider sponsor
policy has been reviewed for the deployed payment router and tested on Amoy.
See [ADR-003](../decisions/ADR-003-embedded-wallets.md).

## Configuration and secret handling

1. Copy `.env.example` for local development. It contains placeholders only.
2. Store production credentials in the selected managed secret store; grant access to the smallest required runtime identity.
3. Keep signer keys, service-account keys and credential-bearing RPC URLs out of source control, frontend variables, CI output and logs.
4. Expose only non-secret browser settings through `VITE_*`. Validate required backend settings at startup and fail closed.
5. Record chain ID and public event-wallet address in the release record and verify them independently before enabling a chain worker.
6. Rotate/revoke credentials using the provider's audited process after personnel changes or suspected exposure.

## Release procedure

1. Confirm all required ADRs/provider decisions are accepted and the #36 readiness review approves the exact feature set.
2. Merge reviewed changes. CI must pass lint, formatting, typecheck, tests and builds; security-sensitive changes receive separate review.
3. Deploy the same revision to staging. Apply reviewed data/schema migrations and verify health, auth, API, queue, RPC and indexer status.
4. Run the enabled-feature integration suite in staging. For wallet or purchase features, use Amoy test accounts and verify chain ID `80002`, recipients, limits, pause controls and reconciliation.
   For embedded wallets, verify existing SIWE wallet reuse, no duplicate wallet
   creation, provider JWT issuer/audience/JWKS validation, POL balance display,
   and a sponsored transaction restricted to the configured router and quote.
5. Back up state before any production migration. Record revision, migration ID, backup identifier and operator.
6. Deploy API/backend before frontend when the change requires new API behavior; otherwise use the deployment platform's documented atomic release procedure.
7. Run smoke checks: frontend loads; API health passes; auth and non-wallet core journeys work; feature flags match the signed review.
8. Watch dashboards and alerts during rollout. Stop rollout and follow rollback/incident steps if errors, queue age, RPC lag or state inconsistencies exceed the agreed threshold.

Do not run a production allocation or purchase flow until the organizer has approved the wallet, allocation amount/cap, signer custody, gas reserve, payment-reference flow and launch checklist.

## Health and monitoring

The API foundation exposes `GET /health`; extend it with separate liveness and dependency readiness checks when providers are selected. Do not make liveness depend on optional blockchain services.

Monitor and alert on:

- Frontend crash/error rate and API error rate/latency.
- Authentication/verification failures and database availability/errors.
- Queue depth, oldest job age, retry count and dead-letter count.
- Primary/fallback RPC health, indexed block height/lag and reconciliation age.
- Pending/failed allocations, event-wallet balance and unmatched payments.
- Purchase verification-to-fulfillment delay and duplicate-processing attempts.
- Moderation queue age and backup job completion.

Define alert thresholds and paging contacts after baseline/load testing; do not claim unmeasured availability or latency targets.

## Backups and restore rehearsal

1. Configure Neon backups/PITR and retention for each hosted environment; document encryption and access roles.
2. Take a pre-deployment backup before schema/data migrations and before launch-critical configuration changes.
3. Keep backup metadata (time, project, revision, retention expiry) in the operations record, never participant content in a public issue.
4. Rehearse restore into an isolated non-production project. Verify counts/invariants and application compatibility before recording success.
5. Record restore duration, data recovery point, missing items and corrective actions. A scheduled backup without a successful restore rehearsal is not verified.
6. Backups do not replace chain reconciliation; after restoring chain-related state, resume from checkpoint and reconcile against Amoy before enabling fulfillment.

## Rollback

1. Pause affected workers and disable the impacted feature flag. For allocation/purchase risk, pause both distribution and purchase processing first.
2. Preserve logs, deployment revision, queue state and transaction identifiers for investigation.
3. Revert the application to the last known-good immutable revision using the selected platform procedure.
4. Apply a database rollback only if the migration is explicitly reversible. Otherwise use a forward-fix or restore in coordination with the data owner; never blindly restore over newer writes.
5. Reconcile queue, database and chain state. Do not blindly resend a transfer or grant an item after rollback.
6. Run smoke/security checks and obtain the required reviewer sign-off before resuming workers or reopening the feature.
7. Document cause, impact, corrective action and regression coverage.

## Incident response

### Event-wallet compromise or unexpected transfer

- Pause allocation and purchases; disable signer access.
- Notify authorized organizers and preserve audit/chain evidence.
- Review recent activity and cap exposure; rotate credentials using the approved custody process.
- Resume only after independent security review and a new launch approval.

### RPC outage or indexer lag

- Switch to the approved fallback provider if healthy.
- Keep affected operations pending; do not infer payment from amount/time alone.
- Pause unsafe verification/fulfillment transitions, then backfill missed blocks and reconcile checkpoints after recovery.

### Duplicate or incorrect fulfillment

- Disable the affected worker, preserve evidence, reconcile chain and database state, and correct inventory only with an audited compensating action.
- Add regression coverage before enabling processing again.

### Private data exposure

- Restrict the affected route/permission, preserve logs and assess exposed records.
- Follow the published notification and retention policy; fix and test access controls before reopening.

## Rehearsal record

| Exercise                   | Environment/date | Operator/reviewer | Evidence | Result/actions                 |
| -------------------------- | ---------------- | ----------------- | -------- | ------------------------------ |
| Backup restore             | Not run          |                   |          | Pending provider selection     |
| Application rollback       | Not run          |                   |          | Pending provider selection     |
| Allocation pause/reconcile | Not run          |                   |          | Pending signer and queue setup |
| RPC fallback/backfill      | Not run          |                   |          | Pending RPC/indexer setup      |
