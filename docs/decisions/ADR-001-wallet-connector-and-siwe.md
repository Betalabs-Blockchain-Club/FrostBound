# ADR-001: Wallet Connector, Polygon Amoy Chain Access, and SIWE Policy

- Status: Accepted
- Date: 2026-11-24
- Decision owner: moulishvarmajv

## Context

FB-21 requires optional wallet connection, Polygon Amoy (`chainId: 80002`) detection/switching, and Sign-In With Ethereum (SIWE / EIP-4361) wallet ownership verification bound to an authenticated college-email player without blocking the wallet-free core game.

## Decision

1. **Single chain/wallet library (`viem`):** Standardize on `viem` across `@frostbound/api` and `@frostbound/web` for EVM address checksum validation, EIP-4361 SIWE message formatting/parsing/verification, and Polygon Amoy (`80002`) RPC interactions.
2. **Connector support:** Support EIP-1193 injected wallets (`window.ethereum`) with an extensible `WalletProviderAdapter` interface ready for WalletConnect v2 when a project ID is provisioned.
3. **One-wallet / one-player policy:** A verified wallet address can be bound to at most one player account at a time, and changing a bound wallet requires re-authentication and fresh SIWE verification without re-issuing one-time POL allocations.
4. **Nonce lifecycle:** SIWE nonces are 128-bit CSPRNG hex tokens, valid for 5 minutes, bound to `(playerId, address, domain, uri, chainId: 80002)`, and consumed atomically on verification.

## Alternatives considered

- **Ethers.js + `siwe` package:** Rejected to avoid mixing multiple EVM libraries; `viem` provides native `viem/siwe` utilities and strong TypeScript types in one dependency.
- **Allowing multiple players per wallet:** Rejected to preserve one-time starter POL allocation fairness and prevent Sybil claims.

## Consequences

- Frontend never requests seed phrases or private keys; SIWE messages explicitly state ownership verification is not a payment.
- Core village exploration, diary, wishes, cottage decoration, and free activities remain fully functional without any connected wallet.

## Verification

- Automated unit and HTTP tests verify valid SIWE verification via real secp256k1 signatures, plus rejection of expired nonces, replayed signatures, wrong domain/URI, wrong chain ID, and cross-account wallet collisions.
