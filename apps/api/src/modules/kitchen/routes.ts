import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import type { OptionalFeatureFlags } from "@frostbound/contracts";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { KitchenService } from "./service.js";

export async function handleKitchenRoutes(
  ctx: RouteContext,
  deps: {
    kitchen: KitchenService;
    auth: PlayerSessionResolver;
    features: OptionalFeatureFlags;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { pathname } = ctx.url;
  if (pathname !== "/v1/kitchen" && !pathname.startsWith("/v1/kitchen/"))
    return false;
  if (!deps.features.kitchen) return false;
  const player = await requireEligiblePlayer(ctx.request, deps.auth);
  if (ctx.request.method === "GET" && ctx.url.pathname === "/v1/kitchen") {
    sendSuccess(
      ctx.response,
      ctx.requestId,
      deps.kitchen.getSnapshot(player.playerId),
    );
    return true;
  }
  if (
    ctx.request.method === "POST" &&
    ctx.url.pathname === "/v1/kitchen/contributions"
  ) {
    const result = await deps.kitchen.contribute(
      player.playerId,
      await readJsonBody(ctx.request),
      deps.now?.() ?? new Date(),
    );
    sendSuccess(ctx.response, ctx.requestId, result);
    return true;
  }
  return false;
}
