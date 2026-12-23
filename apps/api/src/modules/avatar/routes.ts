import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { AvatarService } from "./service.js";

export async function handleAvatarRoutes(
  ctx: RouteContext,
  deps: { avatar: AvatarService; auth: PlayerSessionResolver },
): Promise<boolean> {
  const outfits = ctx.url.pathname === "/v1/me/avatar/outfits";
  if (!outfits && ctx.url.pathname !== "/v1/me/avatar") return false;
  const { method } = ctx.request;
  if (method !== "GET" && method !== "PUT") return false;
  const player = await requireEligiblePlayer(ctx.request, deps.auth);
  const { avatar } = deps;
  const id = player.playerId;
  const data =
    method === "GET"
      ? await (outfits ? avatar.getOutfits(id) : avatar.get(id))
      : outfits
        ? await avatar.saveOutfits(id, await readJsonBody(ctx.request))
        : await avatar.save(id, await readJsonBody(ctx.request));
  sendSuccess(ctx.response, ctx.requestId, data);
  return true;
}
