import { sendSuccess, type RouteContext } from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { ActivityService } from "../activities/service.js";
import type { InventoryService } from "./service.js";

export async function handleInventoryRoutes(
  ctx: RouteContext,
  deps: {
    inventory: InventoryService;
    activities: ActivityService;
    auth: PlayerSessionResolver;
  },
): Promise<boolean> {
  if (
    ctx.request.method === "GET" &&
    ctx.url.pathname === "/v1/item-catalogue"
  ) {
    sendSuccess(ctx.response, ctx.requestId, {
      items: deps.inventory.listCatalogue(),
    });
    return true;
  }

  if (ctx.request.method === "GET" && ctx.url.pathname === "/v1/inventory") {
    const player = await requireEligiblePlayer(ctx.request, deps.auth);
    await deps.inventory.refresh(player.playerId);
    sendSuccess(ctx.response, ctx.requestId, {
      playerId: player.playerId,
      ...deps.inventory.getInventory(player.playerId),
      resources: deps.activities.ledger.getBalances(player.playerId),
    });
    return true;
  }

  return false;
}
