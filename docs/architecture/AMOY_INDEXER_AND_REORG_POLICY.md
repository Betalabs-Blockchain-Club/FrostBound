# FROSTBOUND — Polygon Amoy Indexer, Confirmation, and Reorg Policy

- **Issue:** `FB-25`
- **Network:** Polygon Amoy (`chainId: 80002`)
- **Explorer:** `https://amoy.polygonscan.com`

## 1. RPC Provider Strategy & Failover

- The indexer requires a primary RPC endpoint (`POLYGON_AMOY_RPC_PRIMARY_SECRET_REF`) and a fallback RPC endpoint (`POLYGON_AMOY_RPC_FALLBACK_SECRET_REF`).
- Every block/receipt read attempts the primary provider first with bounded timeout; on transport failure or rate limit, it transparently fails over to the fallback provider and records provider health telemetry (`primaryFailures`, `activeProvider`).
- Local development uses deterministic fixture blocks (`observatoryFixtures`) when `CHAIN_INDEXER_ENABLED=false`.

## 2. Durable Checkpoints & Idempotent Backfill

- The indexer persists `{ lastProcessedBlock, lastProcessedBlockHash, latestChainBlock }` durably after each bounded block batch (`maxBlocks` per tick).
- **Atomic advancement invariant:** The checkpoint never advances past a block whose normalized transactions or receipts failed to persist.
- **Idempotency:** Normalized transactions are keyed by lowercase 32-byte `hash`. Re-scanning or running `backfillRange(fromBlock, toBlock)` updates existing records without creating duplicate entries.

## 3. Confirmation & Reorganization (Reorg) Policy

- **Operational confirmation threshold:** `MIN_CONFIRMATIONS = 2` blocks before a transaction moves from `pending` to `confirmed` and triggers downstream fulfillment checks.
- **Checkpoint finality window:** `FINALIZED_CONFIRMATIONS = 32` blocks for Polygon Amoy PoS stability.
- **Reorg detection:** Before polling `[lastProcessedBlock + 1 .. target]`, the indexer checks the canonical block hash at `lastProcessedBlock`.
  - If `canonicalBlock.hash !== checkpoint.lastProcessedBlockHash`, a chain reorg occurred.
  - Transactions indexed above `max(0, lastProcessedBlock - REORG_LOOKBACK_BLOCKS)` (default `12` blocks) are marked `status: "reorged"` (`fulfillmentState: "reconciliation_required"`), and the checkpoint rewinds to that safe ancestor so canonical blocks are re-ingested.

## 4. Gas Fee Normalization

- Gas fee is calculated strictly in integer wei using `BigInt`:
  ```text
  gasFeeWei = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice)
  ```
- Floating-point arithmetic is never used for wei, gas fees, or POL values.
