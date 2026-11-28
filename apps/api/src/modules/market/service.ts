import { randomBytes, randomUUID } from "node:crypto";
import {
  isValidEvmAddress,
  PLAY_MONEY_POL_RATE_WEI,
  POLYGON_AMOY_CHAIN_ID,
  validateCreateQuotePayload,
  type AuthoritativePurchaseQuote,
  type MarketCatalogueItem,
  type PlayerId,
} from "@frostbound/contracts";
import { getAddress } from "viem";
import { ApiRouteError } from "../../http/router.js";
import type { WalletService } from "../wallet/service.js";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "./catalogue.js";

export interface MarketServiceConfig {
  recipientAddress?: string | undefined;
  quoteTtlMs?: number | undefined;
  estimatedGasWei?: string | undefined;
  catalogue?: readonly MarketCatalogueItem[] | undefined;
}

const DEFAULT_QUOTE_TTL_MS = 5 * 60 * 1000;
/** Standard non-guaranteed Amoy estimate (~60k gas * 30 gwei) displayed separately from item price. */
const DEFAULT_ESTIMATED_GAS_WEI = "1800000000000000";

export class MarketService {
  private readonly items: readonly MarketCatalogueItem[];
  private readonly itemsById: Map<string, MarketCatalogueItem>;
  private readonly quotesById = new Map<string, AuthoritativePurchaseQuote>();
  private readonly quotesByReference = new Map<
    string,
    AuthoritativePurchaseQuote
  >();
  private readonly recipientAddress: string;
  private readonly quoteTtlMs: number;
  private readonly estimatedGasWei: string;

  constructor(
    private readonly walletService: WalletService,
    config: MarketServiceConfig = {},
  ) {
    this.items = config.catalogue ?? AUTHORITATIVE_MARKET_CATALOGUE;
    this.itemsById = new Map(this.items.map((item) => [item.id, item]));
    const rawRecipient =
      config.recipientAddress ?? process.env.EVENT_WALLET_ADDRESS ?? "";
    this.recipientAddress = isValidEvmAddress(rawRecipient)
      ? getAddress(rawRecipient)
      : "";
    this.quoteTtlMs = config.quoteTtlMs ?? DEFAULT_QUOTE_TTL_MS;
    this.estimatedGasWei = config.estimatedGasWei ?? DEFAULT_ESTIMATED_GAS_WEI;
  }

  listCatalogue(): {
    items: readonly MarketCatalogueItem[];
    playMoneyRateWei: string;
    chainId: typeof POLYGON_AMOY_CHAIN_ID;
    pricingNote: string;
  } {
    return {
      items: this.items,
      playMoneyRateWei: PLAY_MONEY_POL_RATE_WEI,
      chainId: POLYGON_AMOY_CHAIN_ID,
      pricingNote:
        "1 Play Money = 0.005 POL (display unit only; canonical prices are integer wei). Paid purchases award 0 leaderboard points.",
    };
  }

  getItem(itemId: string): MarketCatalogueItem | undefined {
    return this.itemsById.get(itemId);
  }

  createQuote(
    playerId: PlayerId,
    rawBody: unknown,
    now: Date = new Date(),
  ): AuthoritativePurchaseQuote {
    const validation = validateCreateQuotePayload(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    if (!this.recipientAddress) {
      throw new ApiRouteError(
        503,
        "MARKET_RECIPIENT_NOT_CONFIGURED",
        "Event payment recipient address is not configured",
      );
    }

    const wallet = this.walletService.getStatus(playerId);
    if (
      !wallet.verified ||
      !wallet.address ||
      wallet.chainId !== POLYGON_AMOY_CHAIN_ID
    ) {
      throw new ApiRouteError(
        403,
        "WALLET_NOT_VERIFIED",
        "Verify a Polygon Amoy wallet via SIWE before requesting a purchase quote",
      );
    }

    const item = this.itemsById.get(validation.data.itemId);
    if (!item) {
      throw new ApiRouteError(
        404,
        "ITEM_NOT_FOUND",
        `Unknown catalogue item: ${validation.data.itemId}`,
      );
    }
    if (!item.enabled) {
      throw new ApiRouteError(
        409,
        "ITEM_UNAVAILABLE",
        `Item ${item.id} is currently disabled`,
      );
    }

    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + this.quoteTtlMs).toISOString();
    // Opaque 32-byte purchase reference — contains zero email or playerId
    const paymentReference = `0x${randomBytes(32).toString("hex")}`;

    const quote: AuthoritativePurchaseQuote = {
      id: `quote_${randomUUID()}`,
      playerId,
      walletAddress: getAddress(wallet.address),
      itemId: item.id,
      playMoneyPrice: item.playMoneyPrice,
      amountWei: item.priceWei,
      estimatedGasWei: this.estimatedGasWei,
      recipientAddress: this.recipientAddress,
      chainId: POLYGON_AMOY_CHAIN_ID,
      paymentReference,
      createdAt,
      expiresAt,
      status: "open",
    };

    this.quotesById.set(quote.id, quote);
    this.quotesByReference.set(quote.paymentReference.toLowerCase(), quote);
    return { ...quote };
  }

  getQuoteForPlayer(
    playerId: PlayerId,
    quoteId: string,
    now: Date = new Date(),
  ): AuthoritativePurchaseQuote {
    const quote = this.quotesById.get(quoteId);
    if (!quote) {
      throw new ApiRouteError(
        404,
        "QUOTE_NOT_FOUND",
        `Purchase quote ${quoteId} not found`,
      );
    }
    if (quote.playerId !== playerId) {
      throw new ApiRouteError(
        403,
        "FORBIDDEN",
        "Cannot access another player's purchase quote",
      );
    }

    if (
      quote.status === "open" &&
      now.getTime() > new Date(quote.expiresAt).getTime()
    ) {
      quote.status = "expired";
    }
    return { ...quote };
  }

  getQuoteByIdInternal(
    quoteId: string,
  ): AuthoritativePurchaseQuote | undefined {
    return this.quotesById.get(quoteId);
  }

  getQuoteByReferenceInternal(
    paymentReference: string,
  ): AuthoritativePurchaseQuote | undefined {
    return this.quotesByReference.get(paymentReference.toLowerCase());
  }

  updateQuoteStatusInternal(
    quoteId: string,
    status: AuthoritativePurchaseQuote["status"],
  ): void {
    const quote = this.quotesById.get(quoteId);
    if (quote) {
      quote.status = status;
    }
  }
}
