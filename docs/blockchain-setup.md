# Blockchain setup

FrostBound's blockchain use is deliberately small:

- **Account 1, the administrator:** your MetaMask on Polygon Amoy. It deploys
  and administers the receipt contract, in the browser. The server never sees
  it.
- **Account 2, the automated publisher:** holds `SUBMITTER_ROLE` only. The API
  signs with it (key read from a `file:`/`env:` reference) to publish receipts
  automatically, 10 at a time.
- **No** treasury or receiver wallet, **no** player wallets or embedded wallets,
  **no** POL for players, **no** Privy. Players sign in with Google and spend
  Snowflakes only.
- The server verifies every published event against Neon through read-only RPC
  and waits for 5 confirmations. Neon remains the source of truth.

Steps:

1. Configure `.env` (`.env.example`, section 4): Amoy RPC,
   `PURCHASE_RECEIPTS_ENABLED`, `RECORD_PSEUDONYM_SECRET`, and the publisher
   (`PURCHASE_RECEIPT_PUBLISHER_ENABLED`, `RECEIPT_PUBLISHER_SIGNER_SECRET_REF`).
2. Migrate the database (`npm run db:migrate --workspace @frostbound/api`).
3. Deploy and publish from the admin **Chain** page:
   `docs/amoy-deployment-checklist.md`.
4. How receipts work, what is public and the failure modes:
   `docs/purchase-receipts.md`.

The Merkle registry (`FrostBoundRegistry`, `docs/registry-plan.md`) is built and
tested but not deployed.
