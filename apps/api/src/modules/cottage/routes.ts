import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
  ApiRouteError,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { CottageService } from "./service.js";

export async function handleCottageRoutes(
  ctx: RouteContext,
  deps: {
    cottage: CottageService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  if (method === "GET" && url.pathname === "/v1/me/cottage") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      deps.cottage.getConfiguration(player.playerId),
    );
    return true;
  }

  if (method === "PUT" && url.pathname === "/v1/me/cottage/visit-visibility") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !("visibility" in body) ||
      (body.visibility !== "private" && body.visibility !== "public")
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Provide a visibility of private or public",
      );
    }
    sendSuccess(
      response,
      requestId,
      await deps.cottage.setVisitVisibility(
        player.playerId,
        body.visibility,
        deps.now?.() ?? new Date(),
      ),
    );
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/me/cottage/purchase-preview") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const { itemIds } = ((await readJsonBody(request)) ?? {}) as {
      itemIds?: unknown;
    };
    if (
      !Array.isArray(itemIds) ||
      itemIds.length < 1 ||
      itemIds.length > 20 ||
      new Set(itemIds).size !== itemIds.length ||
      !itemIds.every((id) => typeof id === "string")
    )
      throw new ApiRouteError(400, "VALIDATION_ERROR", "Provide itemIds");
    const quote = deps.cottage.quote(player.playerId, itemIds as string[]);
    sendSuccess(response, requestId, {
      ...quote,
      onChainReceipt: Boolean(deps.cottage.recordsReceipts),
    });
    return true;
  }

  if (
    method === "POST" &&
    url.pathname === "/v1/me/cottage/decoration-purchases"
  ) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Provide an itemId and an 8-128 character idempotencyKey",
      );
    }
    const purchase = body as Record<string, unknown>;
    if (
      !["idempotencyKey,itemId", "idempotencyKey,itemId,shownPrice"].includes(
        Object.keys(purchase).sort().join(","),
      ) ||
      (purchase.shownPrice !== undefined &&
        !Number.isSafeInteger(purchase.shownPrice)) ||
      typeof purchase.itemId !== "string" ||
      typeof purchase.idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9_-]{8,128}$/.test(purchase.idempotencyKey)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Provide an itemId and an 8-128 character idempotencyKey",
      );
    }
    sendSuccess(
      response,
      requestId,
      await deps.cottage.purchaseDecoration(
        player.playerId,
        purchase.itemId,
        purchase.idempotencyKey,
        deps.now?.() ?? new Date(),
        purchase.shownPrice as number | undefined,
      ),
    );
    return true;
  }

  const match = /^\/v1\/me\/cottage\/anchors\/([^/]+)$/.exec(url.pathname);
  if (method === "PUT" && match) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "itemId") ||
      !("itemId" in body) ||
      (body.itemId !== null && typeof body.itemId !== "string")
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Provide only an itemId string or null",
      );
    sendSuccess(
      response,
      requestId,
      await deps.cottage.setAnchor(
        player.playerId,
        decodeURIComponent(match[1]!),
        body.itemId,
        deps.now?.() ?? new Date(),
      ),
    );
    return true;
  }
  return false;
}
