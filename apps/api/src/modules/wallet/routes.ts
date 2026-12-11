import {
  POLYGON_AMOY_CHAIN_ID,
  type SponsoredPurchaseTransaction,
} from "@frostbound/contracts";
import { encodeFunctionData, getAddress, isAddress } from "viem";
import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { MarketService } from "../market/service.js";
import { PAYMENT_ROUTER_ABI } from "../purchases/abi.js";
import type { WalletService } from "./service.js";
import type { EmbeddedWalletAuthService } from "./embeddedAuth.js";

export interface WalletRouterDeps {
  wallet: WalletService;
  auth: PlayerSessionResolver;
  embeddedAuth?: EmbeddedWalletAuthService | undefined;
  market?: MarketService | undefined;
  paymentRouterAddress?: string | undefined;
  purchasesEnabled?: boolean | undefined;
  sponsoredGasEnabled?: boolean | undefined;
  now?: (() => Date) | undefined;
}

export async function handleWalletRoutes(
  ctx: RouteContext,
  deps: WalletRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now ? deps.now() : new Date();

  if (
    method === "GET" &&
    url.pathname === "/.well-known/frostbound-wallet-jwks.json" &&
    deps.embeddedAuth
  ) {
    response.setHeader("cache-control", "public, max-age=300");
    response.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
    });
    response.end(JSON.stringify(deps.embeddedAuth.jwks));
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/wallet/embedded-auth") {
    if (!deps.embeddedAuth) {
      throw new ApiRouteError(
        503,
        "EMBEDDED_WALLET_AUTH_UNAVAILABLE",
        "Embedded wallet authentication is not configured",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = await deps.embeddedAuth.issue(player.playerId);
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/wallet/sponsored-purchase") {
    if (!deps.purchasesEnabled || !deps.sponsoredGasEnabled) {
      throw new ApiRouteError(
        503,
        "SPONSORED_PURCHASE_DISABLED",
        "Sponsored purchases are not enabled for this event",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    if (!deps.market || !deps.paymentRouterAddress) {
      throw new ApiRouteError(
        503,
        "PAYMENT_ROUTER_NOT_CONFIGURED",
        "The approved payment router is not configured",
      );
    }
    if (!isAddress(deps.paymentRouterAddress)) {
      throw new ApiRouteError(
        503,
        "PAYMENT_ROUTER_NOT_CONFIGURED",
        "The approved payment router is not configured",
      );
    }
    const body = await readJsonBody(request);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "quoteId") ||
      typeof (body as { quoteId?: unknown }).quoteId !== "string"
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Request body must contain only a quoteId string",
      );
    }

    const quoteId = (body as { quoteId: string }).quoteId;
    const quote = await deps.market.getQuoteForPlayer(
      player.playerId,
      quoteId,
      now,
    );
    const binding = deps.wallet.getStatus(player.playerId);
    if (
      quote.status !== "open" ||
      !binding.verified ||
      !binding.address ||
      getAddress(binding.address) !== getAddress(quote.walletAddress)
    ) {
      throw new ApiRouteError(
        409,
        "PURCHASE_QUOTE_NOT_SPONSORABLE",
        "The quote is expired, unavailable, or no longer matches the verified wallet",
      );
    }

    const transaction: SponsoredPurchaseTransaction = {
      purpose: "purchase_quote",
      quoteId: quote.id,
      walletAddress: getAddress(quote.walletAddress),
      to: getAddress(deps.paymentRouterAddress),
      data: encodeFunctionData({
        abi: PAYMENT_ROUTER_ABI,
        functionName: "payForQuote",
        args: [quote.paymentReference as `0x${string}`],
      }),
      valueWei: quote.amountWei,
      chainId: POLYGON_AMOY_CHAIN_ID,
      expiresAt: quote.expiresAt,
    };
    sendSuccess(response, requestId, transaction);
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/wallet/siwe/nonce") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const data = await deps.wallet.issueNonce(player.playerId, body, now);
    sendSuccess(response, requestId, data, 201);
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/wallet/siwe/verify") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const data = await deps.wallet.verifySiwe(player.playerId, body, now);
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/wallet/status") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = deps.wallet.getStatus(player.playerId);
    sendSuccess(response, requestId, data);
    return true;
  }

  return false;
}
