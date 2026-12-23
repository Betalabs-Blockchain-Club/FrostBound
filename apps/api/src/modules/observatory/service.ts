import {
  buildAmoyExplorerUrl,
  type CommunityFeed,
  type CommunityTransaction,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { PublicTransactionRow } from "../receipts/store.js";

/** Where the public feed's rows come from: the receipt publisher's records. */
export interface PublicTransactionSource {
  publicTransactions(options: {
    limit: number;
    status?: "pending" | "confirmed" | "failed" | undefined;
    after?: { at: string; hash: string } | undefined;
    hash?: string | undefined;
  }): Promise<PublicTransactionRow[]>;
}

export interface CommunityQuery {
  status?: "pending" | "confirmed" | "failed" | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

const MAX_LIMIT = 50;
const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\|(0x[0-9a-f]{64})$/;

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

function describe(row: PublicTransactionRow): string {
  const parts = [] as string[];
  if (row.purchases > 0)
    parts.push(plural(row.purchases, "Snowflake purchase receipt"));
  if (row.refunds > 0) parts.push(plural(row.refunds, "refund receipt"));
  return parts.length
    ? `Recorded ${parts.join(" and ")} from the FrostBound community.`
    : "A FrostBound receipt transaction.";
}

/** One database row as a public transaction. Only public fields survive. */
export function toCommunityTransaction(
  row: PublicTransactionRow,
): CommunityTransaction {
  return {
    hash: row.transactionHash,
    chainId: 80002,
    networkName: "Polygon Amoy Testnet",
    eventType: "purchase_receipts",
    description: describe(row),
    status: row.status === "confirming" ? "pending" : row.status,
    submittedAt: new Date(row.submittedAt).toISOString(),
    confirmedAt: row.confirmedAt
      ? new Date(row.confirmedAt).toISOString()
      : null,
    blockNumber: row.blockNumber,
    purchaseReceipts: row.purchases,
    refundReceipts: row.refunds,
    snowflakesRecorded: row.snowflakes,
    explorerUrl: buildAmoyExplorerUrl(row.transactionHash),
  };
}

export class ObservatoryService {
  /**
   * @param source the receipt records; none without a database.
   * @param recording whether purchase receipts are being recorded now.
   */
  constructor(
    private readonly source: PublicTransactionSource | undefined,
    private readonly recording: () => boolean = () => false,
  ) {}

  async getCommunityFeed(options: CommunityQuery = {}): Promise<CommunityFeed> {
    const recording = this.recording();
    if (!this.source)
      return { items: [], nextCursor: null, available: false, recording };

    let after: { at: string; hash: string } | undefined;
    if (options.cursor) {
      const match = CURSOR.exec(options.cursor);
      if (!match)
        throw new ApiRouteError(400, "INVALID_CURSOR", "Invalid page cursor");
      after = { at: match[1]!, hash: match[2]! };
    }
    const limit = Math.min(
      Math.max(1, Math.floor(options.limit ?? 20)),
      MAX_LIMIT,
    );
    let rows: PublicTransactionRow[];
    try {
      // One extra row says whether another page exists.
      rows = await this.source.publicTransactions({
        limit: limit + 1,
        status: options.status,
        after,
      });
    } catch {
      throw new ApiRouteError(
        503,
        "OBSERVATORY_UNAVAILABLE",
        "FrostBound's blockchain activity cannot be read right now",
      );
    }
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toCommunityTransaction),
      nextCursor:
        rows.length > limit && last
          ? `${last.cursorAt}|${last.transactionHash}`
          : null,
      available: true,
      recording,
    };
  }

  async getTransaction(hash: string): Promise<CommunityTransaction> {
    if (!this.source)
      throw new ApiRouteError(404, "TRANSACTION_NOT_FOUND", "Not found");
    // Details are the feed's own record; only published transactions exist.
    let rows: PublicTransactionRow[];
    try {
      rows = await this.source.publicTransactions({ limit: 1, hash });
    } catch {
      throw new ApiRouteError(
        503,
        "OBSERVATORY_UNAVAILABLE",
        "FrostBound's blockchain activity cannot be read right now",
      );
    }
    const row = rows[0];
    if (!row)
      throw new ApiRouteError(
        404,
        "TRANSACTION_NOT_FOUND",
        "That transaction is not one FrostBound has published",
      );
    return toCommunityTransaction(row);
  }
}
