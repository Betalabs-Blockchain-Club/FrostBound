/**
 * Maps rows of the existing tables to canonical records. Pure: nothing here
 * reads a database, an environment variable or a chain.
 *
 * Free text, names, emails, Firebase UIDs and player IDs never enter a record.
 */
import { createHmac, randomBytes } from "node:crypto";
import {
  RECORD_SCHEMA_VERSION,
  ZERO_BYTES32,
  recordError,
  type Bytes32,
  type GameRecord,
  type RecordType,
} from "@frostbound/contracts/records";

/** `daily_quest_completions`. Select `bucket_date::text`, not a Date. */
export interface QuestCompletionRow {
  player_id: string;
  quest_id: string;
  bucket_date: string;
  completed_at: Date;
}
/** `cottage_decoration_purchases`. */
export interface DecorationPurchaseRow {
  player_id: string;
  item_id: string;
  snowflake_price: number;
  source_purchase_id: string;
  created_at: Date;
}
/** `purchase_refunds`, with `item_id` joined from the purchase. */
export interface PurchaseRefundRow {
  player_id: string;
  source_purchase_id: string;
  item_id: string;
  amount: number;
  created_at: Date;
}
/** `achievement_unlocks`. */
export interface AchievementUnlockRow {
  player_id: string;
  achievement_id: string;
  unlocked_at: Date;
}
/** `activity_completions`: taking part in a village activity. */
export interface ActivityCompletionRow {
  id: string;
  player_id: string;
  activity_id: string;
  completed_at: Date;
}

export const newRecordSalt = (): Bytes32 =>
  `0x${randomBytes(32).toString("hex")}`;

/**
 * `secret` is RECORD_PSEUDONYM_SECRET. It must never change once records are
 * anchored: record IDs and pseudonyms are derived from it.
 */
export function createRecordMapper(secret: string) {
  if (Buffer.byteLength(secret) < 32)
    throw new Error("The record pseudonym secret needs at least 32 bytes");

  // A JSON array, so no two different inputs can join into the same text.
  const hmac = (...parts: string[]): Bytes32 => {
    if (parts.some((part) => !part))
      throw new Error("A record source key is empty");
    return `0x${createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex")}`;
  };
  const subject = (playerId: string) => hmac("subject", playerId);
  const recordId = (type: RecordType, ...key: string[]) =>
    hmac("record", type, ...key);

  const record = (
    type: RecordType,
    fields: {
      key: string[];
      playerId: string;
      reference: string;
      at: Date;
      amount?: number;
      relatedRecordId?: Bytes32;
    },
  ): GameRecord => {
    const result: GameRecord = {
      schema: RECORD_SCHEMA_VERSION,
      type,
      recordId: recordId(type, ...fields.key),
      subject: subject(fields.playerId),
      reference: fields.reference,
      relatedRecordId: fields.relatedRecordId ?? ZERO_BYTES32,
      amount: fields.amount ?? 0,
      occurredAt: Math.floor(fields.at.getTime() / 1000),
    };
    const problem = recordError(result);
    if (problem) throw new Error(`Cannot anchor a ${type} row: ${problem}`);
    return result;
  };

  return {
    subject,
    recordId,
    questCompleted(row: QuestCompletionRow) {
      // Part of the record's identity, so it needs exactly one spelling.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.bucket_date))
        throw new Error("bucket_date must be YYYY-MM-DD");
      return record("quest_completed", {
        key: [row.player_id, row.quest_id, row.bucket_date],
        playerId: row.player_id,
        reference: row.quest_id,
        at: row.completed_at,
      });
    },
    purchase: (row: DecorationPurchaseRow) =>
      record("purchase", {
        key: [row.source_purchase_id],
        playerId: row.player_id,
        reference: row.item_id,
        amount: row.snowflake_price,
        at: row.created_at,
      }),
    purchaseRefunded: (row: PurchaseRefundRow) =>
      record("purchase_refunded", {
        key: [row.source_purchase_id],
        playerId: row.player_id,
        reference: row.item_id,
        amount: row.amount,
        at: row.created_at,
        relatedRecordId: recordId("purchase", row.source_purchase_id),
      }),
    achievementUnlocked: (row: AchievementUnlockRow) =>
      record("achievement_unlocked", {
        key: [row.player_id, row.achievement_id],
        playerId: row.player_id,
        reference: row.achievement_id,
        at: row.unlocked_at,
      }),
    eventParticipation: (row: ActivityCompletionRow) =>
      record("event_participation", {
        key: [row.id],
        playerId: row.player_id,
        reference: row.activity_id,
        at: row.completed_at,
      }),
  };
}
