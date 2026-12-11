import type { OptionalFeatureFlags } from "@frostbound/contracts";
import { sendSuccess, type RouteContext } from "../../http/router.js";

export function handleFeatureRoutes(
  ctx: RouteContext,
  features: OptionalFeatureFlags,
): boolean {
  if (ctx.request.method !== "GET" || ctx.url.pathname !== "/v1/features") {
    return false;
  }
  sendSuccess(ctx.response, ctx.requestId, { optional: features });
  return true;
}
