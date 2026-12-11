import { sendSuccess, type RouteContext } from "../../http/router.js";
import type { VillageStateService } from "./service.js";

export async function handleVillageRoutes(
  ctx: RouteContext,
  service: VillageStateService,
): Promise<boolean> {
  if (
    ctx.request.method === "GET" &&
    ctx.url.pathname === "/v1/village/state"
  ) {
    sendSuccess(ctx.response, ctx.requestId, service.getPublicState());
    return true;
  }
  return false;
}
