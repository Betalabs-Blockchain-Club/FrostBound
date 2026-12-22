# `FrostBoundPaymentRouter` Polygon Amoy Deployment & Verification (`FB-24`)

Status: **Pending live Polygon Amoy (`chainId: 80002`) deployment and organizer approval. Keep `PURCHASES_ENABLED=false` until completed.**

## Contract

- Source: `contracts/FrostBoundPaymentRouter.sol`
- Constructor arg: `address payable _treasuryRecipient` (must equal approved `EVENT_WALLET_ADDRESS`)
- Event emitted: `PurchasePaymentReceived(bytes32 indexed purchaseReference, address indexed payer, address indexed recipient, uint256 amountWei)`

## Deployment Steps (Operator Runbook)

1. Confirm organizer-approved `EVENT_WALLET_ADDRESS` on Polygon Amoy (`80002`).
2. Compile and deploy `FrostBoundPaymentRouter(_treasuryRecipient)` to Polygon Amoy using a protected deployer wallet (never commit private keys or pass them in command history):
   ```sh
   forge create contracts/FrostBoundPaymentRouter.sol:FrostBoundPaymentRouter \
     --rpc-url "$AMOY_RPC_URL" \
     --interactive \
     --constructor-args "$EVENT_WALLET_ADDRESS"
   ```
3. Verify source code on Polygonscan Amoy (`https://amoy.polygonscan.com`).
4. Run on-chain verification against the approved treasury address using `verifyPaymentRouterDeployment` (`apps/api/src/modules/purchases/routerVerifier.ts`):
   - Confirms `chainId === 80002`
   - Confirms non-empty contract bytecode at `FROSTBOUND_PAYMENT_ROUTER_ADDRESS`
   - Confirms `treasuryRecipient() === EVENT_WALLET_ADDRESS`
5. Record the deployed address in `.env` / deployment secret store:
   - `FROSTBOUND_PAYMENT_ROUTER_ADDRESS=0x...`
   - `VITE_FROSTBOUND_PAYMENT_ROUTER_ADDRESS=0x...`
6. Rehearse one end-to-end test purchase on Amoy with `CHAIN_INDEXER_ENABLED=true`:
   - Quote issued -> player calls `payForQuote(purchaseReference)` with exact `amountWei`.
   - Confirm indexer ingests `PurchasePaymentReceived` event after confirmation threshold.
   - Verify fulfillment grants item once with `0` leaderboard points.
   - Verify plain native POL transfer without `purchaseReference` stays `UNMATCHED`.
   - Verify closing the browser after broadcast still fulfills once confirmed.

## Deployment Record

| Field                             | Value   | Approver / Date |
| --------------------------------- | ------- | --------------- |
| Network / Chain ID                | `80002` | —               |
| Approved `EVENT_WALLET_ADDRESS`   | Pending | —               |
| `FROSTBOUND_PAYMENT_ROUTER_ADDRESS` | Pending | —             |
| Deployment tx hash                | Pending | —               |
| Polygonscan Amoy verified URL     | Pending | —               |
| End-to-end purchase rehearsal     | Pending | —               |
