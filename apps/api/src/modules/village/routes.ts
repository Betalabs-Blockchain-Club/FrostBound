import {
  ApiRouteError,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import type { VillageStateService } from "./service.js";

export interface VillageRouterDeps {
  village: VillageStateService;
}

/**
 * `GET /v1/village/state`: public, read-only village state. No endpoint
 * accepts a visual state from a client; any write to this path is refused.
 */
export async function handleVillageRoutes(
  ctx: RouteContext,
  deps: VillageRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  if (url.pathname !== "/v1/village/state") return false;

  if ((request.method ?? "GET") !== "GET") {
    response.setHeader("allow", "GET");
    throw new ApiRouteError(
      405,
      "METHOD_NOT_ALLOWED",
      "Village state is controlled by the server and cannot be changed",
    );
  }

  sendSuccess(response, requestId, deps.village.getState());
  return true;
}
