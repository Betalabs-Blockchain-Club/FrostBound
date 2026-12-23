import type { OptionalFeatureFlags } from "@frostbound/contracts";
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
import type { SecretSantaService } from "./service.js";

const MODERATOR_ROLES = ["admin", "moderator"] as const;
const ADMIN_ROLES = ["admin"] as const;

/**
 * Players: /v1/secret-santa/*, always as themselves (the pair is found from
 * who is signed in, never from the request). Staff: /v1/admin/secret-santa/*.
 */
export async function handleSecretSantaRoutes(
  ctx: RouteContext,
  deps: {
    service: SecretSantaService;
    auth: PlayerSessionResolver;
    features: OptionalFeatureFlags;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const { pathname } = url;
  const method = request.method ?? "GET";
  const isPlayer = pathname.startsWith("/v1/secret-santa/");
  const isAdmin = pathname.startsWith("/v1/admin/secret-santa/");
  if (!isPlayer && !isAdmin) return false;
  if (!deps.features.secretSanta) return false;
  const now = deps.now?.() ?? new Date();
  const { service } = deps;

  if (isPlayer) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const me = player.playerId;
    if (method === "GET" && pathname === "/v1/secret-santa/me") {
      sendSuccess(response, requestId, { santa: await service.state(me) });
      return true;
    }
    if (method === "POST" && pathname === "/v1/secret-santa/join") {
      sendSuccess(response, requestId, { santa: await service.join(me, now) });
      return true;
    }
    if (method === "POST" && pathname === "/v1/secret-santa/leave") {
      sendSuccess(response, requestId, { santa: await service.leave(me) });
      return true;
    }
    if (pathname === "/v1/secret-santa/messages") {
      if (method === "GET") {
        sendSuccess(
          response,
          requestId,
          await service.messages(me, url.searchParams.get("after")),
        );
        return true;
      }
      if (method === "POST") {
        sendSuccess(
          response,
          requestId,
          await service.send(me, await readJsonBody(request), now),
          201,
        );
        return true;
      }
    }
    const report = /^\/v1\/secret-santa\/messages\/([^/]+)\/report$/.exec(
      pathname,
    );
    if (method === "POST" && report) {
      sendSuccess(
        response,
        requestId,
        await service.report(
          me,
          decodeURIComponent(report[1]!),
          await readJsonBody(request),
          now,
        ),
        201,
      );
      return true;
    }
    return false;
  }

  // Staff
  if (method === "GET" && pathname === "/v1/admin/secret-santa/overview") {
    requireStaffRole(
      await requireEligiblePlayer(request, deps.auth),
      ADMIN_ROLES,
    );
    sendSuccess(response, requestId, { overview: await service.overview() });
    return true;
  }
  if (method === "POST" && pathname === "/v1/admin/secret-santa/registration") {
    const admin = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(admin, ADMIN_ROLES);
    const body = asObject(await readJsonBody(request), ["open", "reason"]);
    sendSuccess(response, requestId, {
      overview: await service.setRegistration(
        admin.playerId,
        body.open,
        body.reason,
        now,
      ),
    });
    return true;
  }
  if (method === "POST" && pathname === "/v1/admin/secret-santa/pair") {
    const admin = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(admin, ADMIN_ROLES);
    const body = asObject(await readJsonBody(request), ["reason"]);
    sendSuccess(
      response,
      requestId,
      await service.pair(admin.playerId, body.reason, now),
    );
    return true;
  }
  if (method === "GET" && pathname === "/v1/admin/secret-santa/reports") {
    requireStaffRole(
      await requireEligiblePlayer(request, deps.auth),
      MODERATOR_ROLES,
    );
    sendSuccess(response, requestId, {
      items: await service.reports(url.searchParams.get("status")),
    });
    return true;
  }
  const moderate = /^\/v1\/admin\/secret-santa\/reports\/([^/]+)$/.exec(
    pathname,
  );
  if (method === "POST" && moderate) {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    sendSuccess(
      response,
      requestId,
      await service.moderate(
        staff.playerId,
        decodeURIComponent(moderate[1]!),
        await readJsonBody(request),
        now,
      ),
    );
    return true;
  }
  return false;
}

/** A JSON object holding only the named keys. */
function asObject(
  body: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !keys.includes(key))
  )
    throw new ApiRouteError(400, "VALIDATION_ERROR", "Invalid request");
  return body as Record<string, unknown>;
}
