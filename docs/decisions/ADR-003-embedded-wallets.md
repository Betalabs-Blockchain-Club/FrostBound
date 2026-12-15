# ADR-003: Embedded student wallets and sponsored purchases

- Status: **Superseded 2026-12-15.** Privy and embedded wallets were removed; the only wallet is the administrator's MetaMask (see `docs/purchase-receipts.md`). Kept for history.
- Date: 2026-12-11
- Decision owner: FROSTBOUND maintainers

## Context

FROSTBOUND requires college-email OTP to remain the only required login while
eligible students receive a reusable blockchain wallet. The wallet flow must
not create duplicate wallets for an existing SIWE binding, expose wallet
secrets, weaken server authorization, or turn the gas sponsor into a general
transaction relay.

## Provider decision

Use **Privy Embedded Wallets** for the prototype. Its custom JWT authentication
can bind a Privy identity to the stable FROSTBOUND `playerId`, while leaving
Firebase Authentication in control of email verification and account
eligibility. Privy's React integration supports Polygon Amoy and its sponsored
transaction API; gas sponsorship still requires a provider-side policy and
dashboard configuration.

MetaMask Embedded Wallets was evaluated as an alternative. It documents Polygon
Amoy and custom JWT authentication, but its React/Wagmi integration has
connector limitations that make preserving FROSTBOUND's existing optional
injected MetaMask/SIWE path less direct. The current prototype leaves that
existing SIWE flow intact.

Provider documentation:

- [Privy JWT-based authentication setup](https://docs.privy.io/authentication/user-authentication/jwt-based-auth/setup)
- [Privy JWT-based authentication usage](https://docs.privy.io/authentication/user-authentication/jwt-based-auth/usage)
- [Privy embedded wallet creation](https://docs.privy.io/wallets/wallets/create/create-a-wallet)
- [Privy gas sponsorship setup](https://docs.privy.io/wallets/gas-and-asset-management/gas/setup)
- [MetaMask Embedded Wallets Polygon React integration](https://docs.metamask.io/embedded-wallets/connect-blockchain/evm/polygon/react/)

## Authentication and wallet binding

1. Firebase OTP is the only login. The API issues a five-minute RS256 JWT only
   after resolving an authenticated, eligible FROSTBOUND player.
2. The token uses the stable player ID as `sub`; it does not include email or
   other profile fields. Privy validates issuer, audience and the API's
   `/.well-known/frostbound-wallet-jwks.json` public JWKS.
3. Privy's automatic create-on-login setting is off. After custom-JWT sync, the
   client first checks the existing server SIWE binding and Privy-linked
   wallets. It reuses an existing wallet, and only creates an embedded wallet
   when no verified or linked wallet exists.
4. A selected wallet signs the existing one-time SIWE challenge on Polygon
   Amoy. The server remains authoritative for the one-wallet-per-player and
   one-player-per-wallet binding policy.
5. No private key or seed phrase is read, exported, or stored by FROSTBOUND.
   POL balance uses a public Polygon Amoy RPC and is display-only.

The existing wallet binding and player repositories are currently in-memory.
They are suitable for the prototype and tests only; durable storage and restart
recovery are required before production wallet operations.

## Sponsored transaction boundary

Sponsored gas is opt-in and defaults off. The API route
`POST /v1/wallet/sponsored-purchase` accepts only a quote ID, checks the
authenticated player, enabled purchase and sponsorship flags, unexpired
server-owned quote, and matching verified wallet, then constructs the fixed
payment-router `payForQuote(bytes32)` call with the exact quoted value on chain
`80002`. The browser validates the returned intent against the quote and
configured router before calling Privy's `sendTransaction` with
`sponsor: true`. A submitted transaction hash is only an untrusted hint;
existing backend chain verification remains the sole fulfillment authority.

The Privy dashboard sponsor policy must independently restrict chain `80002`,
the deployed payment-router address, and the intended method. Do not enable
`PURCHASES_ENABLED` or `PRIVY_GAS_SPONSORSHIP_ENABLED` until that policy, router
deployment, sponsor funding limits, Amoy transaction, and reconciliation path
have been reviewed and rehearsed. Provider policy, dashboard setup, and Amoy
rehearsal cannot be verified by local automated tests.

## Required configuration

- Frontend: `VITE_PRIVY_APP_ID`, optional public
  `VITE_POLYGON_AMOY_RPC_URL`.
- API: `PRIVY_JWT_PRIVATE_KEY`, `PRIVY_JWT_ISSUER`,
  `PRIVY_JWT_AUDIENCE`, `FROSTBOUND_PAYMENT_ROUTER_ADDRESS`, and
  `PRIVY_GAS_SPONSORSHIP_ENABLED=false` until all gates pass.
- Privy dashboard: configure custom JWT auth with the exact issuer/audience,
  the public JWKS URL, Amoy wallet support, and a narrow sponsor policy.

The JWT signing private key belongs only in the API secret store. Never use a
`VITE_*` variable for private key material.

## Verification

- API tests verify eligibility-gated short-lived tokens, public-only JWKS,
  exact quote-derived transaction data and default-off sponsorship.
- Web tests verify existing-wallet reuse, duplicate-creation prevention,
  Amoy-only approved intent validation, and exact POL display formatting.
- Production readiness additionally requires Privy dashboard configuration,
  durable wallet-binding storage, provider security review, and a successful
  Amoy rehearsal. The current `npm audit --omit=dev` reports 19 high-severity
  transitive advisories across Firebase and wallet/provider dependencies; assess
  and mitigate these before production activation without unsafe major upgrades.
