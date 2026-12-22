/**
 * Writes a receipt in the same transaction as the purchase or refund it is
 * for. No RPC is involved, so the chain can never make a purchase fail.
 */
import type { PoolClient } from "pg";
import { keccak256, toHex } from "viem";
import { createRecordMapper } from "../anchoring/records.js";

export const RECEIPT_SCHEMA_VERSION = 1;

export interface PurchaseReceiptRecorder {
  purchase(
    client: PoolClient,
    purchase: {
      playerId: string;
      itemId: string;
      price: number;
      sourcePurchaseId: string;
      at: Date;
    },
  ): Promise<void>;
  /** Does nothing for a purchase that never had a receipt. */
  refund(
    client: PoolClient,
    refund: { sourcePurchaseId: string; amount: number; at: Date },
  ): Promise<void>;
}

export function createReceiptRecorder(secret: string): PurchaseReceiptRecorder {
  // The same opaque IDs as the record format in docs/anchoring-format.md.
  const map = createRecordMapper(secret);
  return {
    async purchase(client, p) {
      await client.query(
        `INSERT INTO purchase_receipts
           (id, kind, source_purchase_id, player_id, item_id,
            player_reference, item_reference, snowflakes, occurred_at,
            schema_version)
         VALUES ($1, 'purchase', $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (kind, source_purchase_id) DO NOTHING`,
        [
          map.recordId("purchase", p.sourcePurchaseId),
          p.sourcePurchaseId,
          p.playerId,
          p.itemId,
          map.subject(p.playerId),
          keccak256(toHex(p.itemId)),
          p.price,
          p.at,
          RECEIPT_SCHEMA_VERSION,
        ],
      );
    },
    async refund(client, r) {
      await client.query(
        `INSERT INTO purchase_receipts
           (id, kind, source_purchase_id, parent_id, player_id, item_id,
            player_reference, item_reference, snowflakes, occurred_at,
            schema_version)
         SELECT $1, 'refund', source_purchase_id, id, player_id, item_id,
                player_reference, item_reference, $3, $4, $5
         FROM purchase_receipts
         WHERE kind = 'purchase' AND source_purchase_id = $2
         ON CONFLICT (kind, source_purchase_id) DO NOTHING`,
        [
          map.recordId("purchase_refunded", r.sourcePurchaseId),
          r.sourcePurchaseId,
          r.amount,
          r.at,
          RECEIPT_SCHEMA_VERSION,
        ],
      );
    },
  };
}
