import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { OptionalFeatureFlags } from "@frostbound/contracts";
import type { PostOfficeService } from "./service.js";

const MODERATOR_ROLES = ["admin", "moderator"] as const;
const ADMIN_ROLES = ["admin"] as const;

export async function handlePostOfficeRoutes(
  ctx: RouteContext,
  deps: {
    service: PostOfficeService;
    auth: PlayerSessionResolver;
    features: OptionalFeatureFlags;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now?.() ?? new Date();

  if (url.pathname.startsWith("/v1/post-office/messages")) {
    if (!deps.features.postOffice) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    if (method === "GET" && url.pathname === "/v1/post-office/messages") {
      sendSuccess(response, requestId, {
        items: deps.service.listMessages(player.playerId),
      });
      return true;
    }
    if (method === "POST" && url.pathname === "/v1/post-office/messages") {
      const message = await deps.service.sendMessage(
        player.playerId,
        await readJsonBody(request),
        now,
      );
      sendSuccess(response, requestId, message, 201);
      return true;
    }

    const reportMatch = /^\/v1\/post-office\/messages\/([^/]+)\/report$/.exec(
      url.pathname,
    );
    if (method === "POST" && reportMatch) {
      const report = deps.service.reportMessage(
        player.playerId,
        decodeURIComponent(reportMatch[1]!),
        await readJsonBody(request),
        now,
      );
      sendSuccess(response, requestId, report, 201);
      return true;
    }
  }

  if (
    url.pathname === "/v1/post-office/blocks" ||
    url.pathname.startsWith("/v1/post-office/blocks/")
  ) {
    if (!deps.features.postOffice && !deps.features.secretSanta) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    if (method === "GET" && url.pathname === "/v1/post-office/blocks") {
      sendSuccess(response, requestId, {
        items: deps.service.listBlocks(player.playerId),
      });
      return true;
    }
    if (method === "POST" && url.pathname === "/v1/post-office/blocks") {
      const body = await readJsonBody(request);
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => key !== "playerId") ||
        typeof (body as Record<string, unknown>).playerId !== "string"
      ) {
        throw new ApiRouteError(
          400,
          "VALIDATION_ERROR",
          "playerId is required",
        );
      }
      const items = await deps.service.addBlock(
        player.playerId,
        (body as { playerId: string }).playerId,
      );
      sendSuccess(response, requestId, { items });
      return true;
    }
    const blockMatch = /^\/v1\/post-office\/blocks\/([^/]+)$/.exec(
      url.pathname,
    );
    if (method === "DELETE" && blockMatch) {
      const items = deps.service.removeBlock(
        player.playerId,
        decodeURIComponent(blockMatch[1]!),
      );
      sendSuccess(response, requestId, { items });
      return true;
    }
  }

  if (url.pathname.startsWith("/v1/secret-santa/")) {
    if (!deps.features.secretSanta) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    if (method === "GET" && url.pathname === "/v1/secret-santa/me") {
      sendSuccess(response, requestId, {
        assignment: deps.service.getSecretSantaAssignment(player.playerId),
      });
      return true;
    }
    if (method === "PUT" && url.pathname === "/v1/secret-santa/participation") {
      const body = await readJsonBody(request);
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => key !== "optedIn") ||
        typeof (body as Record<string, unknown>).optedIn !== "boolean"
      ) {
        throw new ApiRouteError(
          400,
          "VALIDATION_ERROR",
          "optedIn boolean is required",
        );
      }
      const assignment = await deps.service.setSecretSantaOptIn(
        player.playerId,
        (body as { optedIn: boolean }).optedIn,
      );
      sendSuccess(response, requestId, { assignment });
      return true;
    }
  }

  if (method === "POST" && url.pathname === "/v1/admin/secret-santa/draw") {
    if (!deps.features.secretSanta) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(player, ADMIN_ROLES);
    const body = await readJsonBody(request);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "reason") ||
      typeof (body as Record<string, unknown>).reason !== "string" ||
      (body as { reason: string }).reason.trim().length < 3 ||
      (body as { reason: string }).reason.trim().length > 500
    ) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", "reason is required");
    }
    const result = await deps.service.drawSecretSanta(
      player.playerId,
      (body as { reason: string }).reason.trim(),
      now,
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  if (url.pathname === "/v1/admin/post-office/reports") {
    if (!deps.features.postOffice) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(player, MODERATOR_ROLES);
    if (method === "GET") {
      sendSuccess(response, requestId, {
        items: deps.service.listReportedMessages(),
      });
      return true;
    }
  }
  const messageModerationMatch =
    /^\/v1\/admin\/post-office\/reports\/([^/]+)$/.exec(url.pathname);
  if (method === "POST" && messageModerationMatch) {
    if (!deps.features.postOffice) return false;
    const player = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(player, MODERATOR_ROLES);
    const result = deps.service.moderateMessage(
      player.playerId,
      decodeURIComponent(messageModerationMatch[1]!),
      await readJsonBody(request),
      now,
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  return false;
}
