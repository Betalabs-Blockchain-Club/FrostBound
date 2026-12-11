# FROSTBOUND

FROSTBOUND is a collaborative Christmas village experience. The village is a fixed authored environment; player interactions are limited to configured locations and decoration anchors. Wallet features remain optional and must stay disabled until their operational and security gates are approved.

## Requirements

- Node.js 22 or newer
- npm 10 or newer

## Local setup

```sh
cp .env.example .env
npm install
npm run db:migrate --workspace @frostbound/api
npm run dev:api
```

In another terminal:

```sh
npm run dev:web
```

The Vite frontend runs on port 5173 and the API on port 3001. The API exposes
`GET /health` plus the current village, inventory, cottage, diary, wish,
activity, progression, wallet, market and observatory routes. Route details and
privacy boundaries are documented in
[`docs/architecture/API_CONVENTIONS.md`](./docs/architecture/API_CONVENTIONS.md).
Local web and API dev commands load the repository-root `.env` directly. Vite
reads it through the web config's `envDir`; the API dev script uses Node's
`--env-file`. Production continues to use environment variables injected by
the deployment platform. Configure `DATABASE_URL` with Neon's direct
connection string for migrations and `DATABASE_URL_POOLED` with the pooled
connection string for API runtime. Both are server-only; never use a `VITE_*`
variable for a database URL.
The API resolves relative `AUTH_ALLOWLIST_PATH` values from `apps/api` during
workspace development; the example environment file uses that base.

The authenticated application includes community moderation, the shared tree,
leaderboard/achievements, wallet setup and the transaction Observatory. The
Post Office, Secret Santa, Kitchen and cottage-visiting destinations are
feature-flagged and hidden by default. Purchase, distribution and live-indexer
flags also default off; local Observatory data is deterministic fixture data,
not live chain activity.

Embedded student wallets use Privy with FROSTBOUND-issued short-lived JWTs
after Firebase college-email authentication and backend eligibility checks.
They are configured for Polygon Amoy only (`80002`); MetaMask/SIWE remains an
optional existing-wallet path. POL balance is display-only, and sponsored gas
is restricted to server-issued purchase quotes. Provider setup and the
quote-specific Privy sponsorship policy are required before enabling purchases
or sponsored gas; see
[`docs/decisions/ADR-003-embedded-wallets.md`](./docs/decisions/ADR-003-embedded-wallets.md).

Neon persistence stores player profiles, resource balances and ledger entries,
activity/quest progress, progression and achievement unlocks, inventory grants,
cottage layouts, private diary entries, wishes and moderation visibility,
wallet bindings/SIWE nonces, market quotes and purchase fulfillment records.
Currency mutations use database transactions and idempotency keys; purchase
fulfillment records the purchase and inventory grant atomically. API startup
waits for the database and applied schema migrations. Earlier process-local
game state is not automatically imported into Neon. `.env` is local-only and
ignored by git. Never put private keys, service-account credentials, database
URLs, RPC URLs containing credentials, or other secrets in `VITE_*` variables.

Development-only visual previews are available at `/showcase`,
`/village-map`, `/preview/activities` and `/preview/cottage`. Authenticated
feature routes such as `/activities` and `/cottage` remain available to the
application shell.

## Workspace commands

Run from the repository root:

| Command                | Purpose                                              |
| ---------------------- | ---------------------------------------------------- |
| `npm run lint`         | Workspace static checks                              |
| `npm run format:check` | Check formatting for application/config source       |
| `npm run format`       | Format application/config source                     |
| `npm run typecheck`    | Type-check shared contracts, API and web app         |
| `npm test`             | Run workspace unit tests                             |
| `npm run build`        | Build contracts, API and web app in dependency order |

Pull requests run the same checks in GitHub Actions. Ordinary CI does not need production credentials. E2E and provider-specific checks are gated until their feature dependencies and deployment target exist; see `docs/qa/`.

## Repository map

- `apps/web`: React/Vite browser application.
- `apps/api`: backend entry point and health endpoint.
- `packages/contracts`: shared domain types, API envelopes, validators and fixtures.
- `docs/architecture`: cross-module API and contract conventions.
- `docs/qa`: integration coverage plan and release gates.
- `docs/operations`: deployment, monitoring, backup and rollback runbook.
- `docs/decisions`: ADR template and unresolved provider decisions.

## Configuration decisions

The deployment/data provider, CI deployment target, wallet signer custody and
RPC provider remain open. Firebase college-email OTP remains the required
login; Privy is the selected embedded-wallet provider for the prototype. Keep
provider secrets in a managed secret store and feature flags off by default
until the corresponding launch review is signed off. Polygon Amoy (`80002`) is
the only supported chain.
