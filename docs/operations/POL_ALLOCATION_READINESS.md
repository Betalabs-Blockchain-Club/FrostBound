# POL Allocation Production Readiness & Rehearsal Checklist (`FB-22`)

Status: **Disabled by default (`DISTRIBUTION_WORKER_ENABLED=false`) — Pending organizer approval, production signer custody, funding/gas configuration, and live rehearsal.**

## Implemented Safety & Custody Controls

- **Secret-reference only:** `EVENT_WALLET_SIGNER_SECRET_REF` accepts only `env:VAR_NAME` or `file:/path/outside/repo`; raw private keys pasted into the ref are rejected at startup.
- **Address & chain verification:** `ViemAmoyProtectedSigner` derives the signer address and fails closed unless it matches `EVENT_WALLET_ADDRESS` and the RPC returns Polygon Amoy (`chainId: 80002`).
- **Fee ceiling & gas reserve:** Refuses to sign if live `maxFeePerGas` exceeds `DISTRIBUTION_MAX_FEE_PER_GAS_WEI` (default `150 gwei`) or if wallet balance falls below `valueWei + maxGasCostWei + DISTRIBUTION_MIN_GAS_RESERVE_WEI`.
- **Fail-closed startup:** `loadDistributionConfigFromEnv` refuses to start with `DISTRIBUTION_WORKER_ENABLED=true` unless `DISTRIBUTION_ORGANIZER_APPROVED=true`, valid `DISTRIBUTION_PARTICIPANT_CAP > 0`, and valid `DISTRIBUTION_GLOBAL_CAP_WEI > 0`.
- **Crash-safe persistence:** `JsonFileAllocationStore` writes atomically (temp file + rename) so claims, queue items, pause state, and reserved signer nonces survive crashes without corruption.

## Organizer & Operator Gates Before Enabling

- [ ] Confirm per-participant allocation (`STARTER_ALLOCATION_WEI`; proposed `0.001 POL` = `1000000000000000` wei).
- [ ] Confirm `DISTRIBUTION_PARTICIPANT_CAP` and `DISTRIBUTION_GLOBAL_CAP_WEI`.
- [ ] Provision dedicated Polygon Amoy event wallet (`EVENT_WALLET_ADDRESS`) separate from staging/personal wallets.
- [ ] Store signer key in managed secret store / protected file and wire `EVENT_WALLET_SIGNER_SECRET_REF`.
- [ ] Fund event wallet for allocation cap + gas reserve; configure `DISTRIBUTION_MIN_GAS_RESERVE_WEI`.
- [ ] Set `DISTRIBUTION_STATE_PATH` on persistent storage backed up before event launch.
- [ ] Rehearse in staging:
  - [ ] Eligible SIWE-verified player claim queues once; duplicate request returns existing claim.
  - [ ] Worker restart mid-queue preserves reserved nonce and avoids duplicate transfer.
  - [ ] Admin pause (`POST /v1/admin/distributions/pause`) halts new dispatches immediately with audit entry.
  - [ ] Admin reconcile (`POST /v1/admin/distributions/:id/reconcile`) recovers an ambiguous timeout safely.
- [ ] Set `DISTRIBUTION_ORGANIZER_APPROVED=true` and `DISTRIBUTION_WORKER_ENABLED=true` only after sign-off.

## Approval Record

| Gate                             | Value / Reference | Approver | Date |
| -------------------------------- | ----------------- | -------- | ---- |
| Allocation amount & caps         | Pending           | —        | —    |
| Event wallet & signer custody    | Pending           | —        | —    |
| Gas reserve & max fee ceiling    | Pending           | —        | —    |
| Staging pause/reconcile rehearsal| Pending           | —        | —    |
