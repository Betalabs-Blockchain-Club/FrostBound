import {
  ApiRouteError,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import type { OptionalFeatureFlags } from "@frostbound/contracts";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { CottageService } from "../cottage/service.js";
import { toPublicPlayer } from "../../players/projection.js";
import type { PlayerRepository } from "../../players/repository.js";

export async function handleVisitorRoutes(
  ctx: RouteContext,
  deps: {
    auth: PlayerSessionResolver;
    players?: PlayerRepository | undefined;
    cottage: CottageService;
    features: OptionalFeatureFlags;
  },
): Promise<boolean> {
  const match = /^\/v1\/visitors\/cottages\/([A-Za-z0-9_-]{1,64})$/.exec(
    ctx.url.pathname,
  );
  if (ctx.request.method !== "GET" || !match) return false;
  if (!deps.features.cottageVisiting) return false;
  const visitor = await requireEligiblePlayer(ctx.request, deps.auth);
  const ownerId = match[1]!;
  if (ownerId === visitor.playerId) {
    throw new ApiRouteError(
      400,
      "INVALID_VISIT",
      "Use your own cottage screen",
    );
  }
  if (!deps.players) {
    throw new ApiRouteError(
      503,
      "PLAYER_STORAGE_NOT_CONFIGURED",
      "Public player profiles are unavailable",
    );
  }
  const owner = await deps.players.findById(ownerId);
  if (
    !owner ||
    !owner.onboardingCompletedAt ||
    owner.accountStatus !== "active"
  ) {
    throw new ApiRouteError(404, "PLAYER_NOT_FOUND", "Player not found");
  }
  sendSuccess(ctx.response, ctx.requestId, {
    player: toPublicPlayer(owner),
    cottage: deps.cottage.getVisitConfiguration(owner.id),
  });
  return true;
}
