import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { PlayerId } from "@frostbound/contracts";
import type { AdminAuditService } from "../admin/audit.js";
import type { WishesService } from "../wishes/service.js";
import type { ModerationService } from "./service.js";

const MODERATOR_ROLES = ["admin", "moderator"] as const;

export async function handleModerationRoutes(
  ctx: RouteContext,
  deps: {
    moderation: ModerationService;
    wishes: WishesService;
    audit: AdminAuditService;
    /** A player's college email, for staff only. */
    emailOf?: ((playerId: PlayerId) => Promise<string | undefined>) | undefined;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const path = url.pathname;
  const now = () => deps.now?.() ?? new Date();

  // The player's own warnings: shown once, then dismissed.
  if (method === "GET" && path === "/v1/me/warnings") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(response, requestId, {
      items: deps.moderation.pendingWarnings(player.playerId),
    });
    return true;
  }
  const ack = /^\/v1\/me\/warnings\/([^/]+)\/acknowledge$/.exec(path);
  if (method === "POST" && ack) {
    const player = await requireEligiblePlayer(request, deps.auth);
    await deps.moderation.acknowledge(
      player.playerId,
      decodeURIComponent(ack[1]!),
      now(),
    );
    sendSuccess(response, requestId, { acknowledged: true });
    return true;
  }

  if (!path.startsWith("/v1/admin/moderation/")) return false;

  if (method === "GET" && path === "/v1/admin/moderation/wishes") {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    sendSuccess(response, requestId, {
      items: deps.wishes.listAllPublicForStaff(),
      locked: deps.moderation.listRestrictions(),
    });
    return true;
  }

  if (method === "GET" && path === "/v1/admin/moderation/player-emails") {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    const ids = (url.searchParams.get("ids") ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 100);
    // Recorded for the audit trail, but a slow or missing audit store must
    // never stop an administrator from reading the list.
    deps.audit.record({
      actorId: staff.playerId,
      action: "view_player_emails",
      target: "leaderboard",
      reason: `Looked up ${ids.length} player emails`,
      timestamp: now().toISOString(),
    });
    const result: Record<string, string> = {};
    for (const id of ids) {
      const email = await deps.emailOf?.(id as PlayerId);
      if (email) result[id] = email;
    }
    sendSuccess(response, requestId, { emails: result });
    return true;
  }

  const hide = /^\/v1\/admin\/moderation\/wishes\/([^/]+)\/hidden$/.exec(path);
  if (method === "POST" && hide) {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    const wishId = decodeURIComponent(hide[1]!);
    const body = (await readJsonBody(request)) as { hidden?: unknown };
    const hidden = body.hidden !== false;
    await deps.audit.audited(
      {
        actorId: staff.playerId,
        action: hidden ? "moderation_hide_wish" : "moderation_show_wish",
        target: `wish:${wishId}`,
        reason: hidden ? "Hidden from the public list" : "Shown again",
        timestamp: now().toISOString(),
      },
      () => deps.wishes.setPublicWishHidden(wishId, hidden),
    );
    sendSuccess(response, requestId, { id: wishId, hidden });
    return true;
  }

  const player =
    /^\/v1\/admin\/moderation\/players\/([^/]+)\/(warn|lock|unlock)$/.exec(
      path,
    );
  if (method === "POST" && player) {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    const target = decodeURIComponent(player[1]!) as PlayerId;
    const body = await readJsonBody(request);
    const result =
      player[2] === "warn"
        ? await deps.moderation.warn(staff.playerId, target, body, now())
        : await deps.moderation.setLocked(
            staff.playerId,
            target,
            player[2] === "lock",
            body,
            now(),
          );
    sendSuccess(response, requestId, result);
    return true;
  }
  return false;
}
