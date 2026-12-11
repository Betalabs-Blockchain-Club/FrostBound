import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { WishesService } from "./service.js";

export async function handleWishesRoutes(
  ctx: RouteContext,
  deps: {
    wishes: WishesService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  if (method === "GET" && url.pathname === "/v1/wishes") {
    await requireEligiblePlayer(request, deps.auth);
    sendSuccess(response, requestId, { items: deps.wishes.listPublicWishes() });
    return true;
  }
  if (method === "GET" && url.pathname === "/v1/wishes/mine") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(response, requestId, {
      items: deps.wishes.listMine(player.playerId),
    });
    return true;
  }
  if (method === "POST" && url.pathname === "/v1/wishes") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const wish = await deps.wishes.submit(
      player.playerId,
      await readJsonBody(request),
      deps.now?.() ?? new Date(),
    );
    sendSuccess(response, requestId, wish, 201);
    return true;
  }
  return false;
}
