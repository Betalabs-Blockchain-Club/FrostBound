import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { WalletService } from "./service.js";

export interface WalletRouterDeps {
  wallet: WalletService;
  auth: PlayerSessionResolver;
  now?: (() => Date) | undefined;
}

export async function handleWalletRoutes(
  ctx: RouteContext,
  deps: WalletRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now ? deps.now() : new Date();

  if (method === "POST" && url.pathname === "/v1/wallet/siwe/nonce") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const data = deps.wallet.issueNonce(player.playerId, body, now);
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
