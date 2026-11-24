# FROSTBOUND

FROSTBOUND is a collaborative Christmas village experience. The village is a fixed authored environment; player interactions are limited to configured locations and decoration anchors. Wallet features remain optional and must stay disabled until their operational and security gates are approved.

## Requirements

- Node.js 22 or newer
- npm 10 or newer

## Local setup

```sh
cp .env.example .env
npm install
npm run dev:api
```

In another terminal:

```sh
npm run dev:web
```

The Vite frontend runs on port 5173 and the foundation API on port 3001. The API currently exposes only `GET /health`; feature APIs will be added with their owning modules. `.env` is local-only and ignored by git. Never put private keys, service-account credentials, RPC URLs containing credentials, or other secrets in `VITE_*` variables.

## Workspace commands

Run from the repository root:

| Command | Purpose |
|---|---|
| `npm run lint` | Workspace static checks |
| `npm run format:check` | Check formatting for application/config source |
| `npm run format` | Format application/config source |
| `npm run typecheck` | Type-check shared contracts, API and web app |
| `npm test` | Run workspace unit tests |
| `npm run build` | Build contracts, API and web app in dependency order |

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

The data provider, hosting platform, CI deployment target, auth provider, wallet signer, RPC provider and payment-reference strategy are not yet selected. Keep provider secrets in a managed secret store and feature flags off by default until the corresponding launch review is signed off. Polygon Amoy (`80002`) is the only supported chain.
