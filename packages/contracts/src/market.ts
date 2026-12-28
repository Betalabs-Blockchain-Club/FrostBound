import type { DecorationCategory } from "./cottage.js";
import {
  isValidWei,
  type CatalogueItem,
  type ISODateTime,
  type ItemId,
  type PlayerId,
  type PurchaseQuote,
} from "./index.js";
import type { CottageDecorationModelId } from "./cottage.js";
import type { POLYGON_AMOY_CHAIN_ID } from "./chain.js";

/** Fixed display convention: 1 Snowflakes = 0.005 POL (5 * 10^15 wei). */
export const SNOWFLAKE_POL_RATE_WEI = "5000000000000000" as const;

export interface MarketCatalogueItem extends CatalogueItem {
  category: DecorationCategory;
  assetId: string;
  modelAssetId?: CottageDecorationModelId;
  scope: "cottage" | "common_tree" | "eligible_location";
  snowflakePrice: number;
  /** The player level needed to buy it; open to all when absent. */
  requiredLevel?: number;
  priceWei: string;
  leaderboardPoints: 0;
  limitedStock: false;
}

export interface AuthoritativePurchaseQuote extends PurchaseQuote {
  playerId: PlayerId;
  walletAddress: string;
  chainId: typeof POLYGON_AMOY_CHAIN_ID;
  paymentReference: string;
  snowflakePrice: number;
  estimatedGasWei: string;
  createdAt: ISODateTime;
}

export interface CreatePurchaseQuoteRequest {
  itemId: ItemId;
}

export function snowflakesToWei(snowflakeUnits: number): string {
  if (!Number.isInteger(snowflakeUnits) || snowflakeUnits <= 0) {
    throw new Error("snowflakeUnits must be a positive integer");
  }
  return (BigInt(snowflakeUnits) * BigInt(SNOWFLAKE_POL_RATE_WEI)).toString();
}

export function formatWeiAsPol(wei: string, decimals = 6): string {
  if (!isValidWei(wei)) {
    throw new Error(`Invalid wei amount: ${wei}`);
  }
  const value = BigInt(wei);
  const unit = 10n ** 18n;
  const whole = value / unit;
  const remainder = value % unit;
  if (remainder === 0n) {
    return `${whole.toString()}.000`;
  }
  const padded = remainder.toString().padStart(18, "0").slice(0, decimals);
  const trimmed = padded.replace(/0+$/, "");
  const frac = trimmed.length < 3 ? padded.slice(0, 3) : trimmed;
  return `${whole.toString()}.${frac}`;
}

const FORBIDDEN_QUOTE_KEYS = [
  "amountWei",
  "priceWei",
  "snowflakePrice",
  "recipientAddress",
  "chainId",
  "playerId",
  "walletAddress",
  "paymentReference",
  "expiresAt",
  "status",
] as const;

export function validateCreateQuotePayload(
  payload: unknown,
):
  | { valid: true; data: CreatePurchaseQuoteRequest }
  | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }
  const record = payload as Record<string, unknown>;
  for (const key of FORBIDDEN_QUOTE_KEYS) {
    if (key in record) {
      return {
        valid: false,
        error: `Field "${key}" is server-authoritative and cannot be supplied by the client`,
      };
    }
  }
  if (
    typeof record.itemId !== "string" ||
    !/^[a-z0-9_]{2,64}$/.test(record.itemId)
  ) {
    return { valid: false, error: "itemId must be a valid catalogue item ID" };
  }
  return { valid: true, data: { itemId: record.itemId } };
}
