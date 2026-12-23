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
import type { AdminAuditService } from "../admin/audit.js";
import type { ReceiptPublishing } from "./publishing.js";
import type { ReceiptService } from "./service.js";

const VERIFY = /^\/v1\/me\/purchases\/receipts\/(0x[0-9a-f]{64})\/verify$/;

export async function handleReceiptRoutes(
  ctx: RouteContext,
  deps: {
    receipts: ReceiptService;
    publishing?: ReceiptPublishing | undefined;
    auth: PlayerSessionResolver;
    audit: AdminAuditService;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const get = request.method === "GET";

  if (get && url.pathname === "/v1/me/purchases") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      await deps.receipts.history(player.playerId),
    );
    return true;
  }

  const match = VERIFY.exec(url.pathname);
  if (get && match) {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      await deps.receipts.verify(player.playerId, match[1]!),
    );
    return true;
  }

  const admin = async () => {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, ["admin"]);
    return staff;
  };
  const hashOf = async () => {
    const body = (await readJsonBody(request)) as Record<string, unknown>;
    const hash = body?.transactionHash;
    if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash))
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "transactionHash must be a 0x transaction hash",
      );
    return hash.toLowerCase();
  };
  const publishing = () => {
    if (!deps.publishing)
      throw new ApiRouteError(
        409,
        "RECEIPTS_DISABLED",
        "Purchase receipts are switched off (PURCHASE_RECEIPTS_ENABLED)",
      );
    return deps.publishing;
  };
  const at = () => (deps.now?.() ?? new Date()).toISOString();

  if (get && url.pathname === "/v1/admin/chain") {
    await admin();
    sendSuccess(response, requestId, await deps.receipts.overview());
    return true;
  }

  if (
    request.method === "POST" &&
    url.pathname === "/v1/admin/chain/deployment"
  ) {
    const staff = await admin();
    const hash = await hashOf();
    const pub = publishing();
    const { result: contract } = await deps.audit.audited(
      {
        actorId: staff.playerId,
        action: "receipt_contract_deployed",
        target: hash,
        reason:
          "Recorded a receipt contract deployed from the connected wallet",
        timestamp: at(),
      },
      () => pub.recordDeployment(hash),
    );
    sendSuccess(response, requestId, { address: contract.address });
    return true;
  }

  if (
    request.method === "POST" &&
    url.pathname === "/v1/admin/chain/transactions"
  ) {
    const staff = await admin();
    // Recording a published batch is part of purchase receipts: it stays off
    // until PURCHASE_RECEIPTS_ENABLED, even though a deployment may be
    // registered before then.
    if (!deps.receipts.recording)
      throw new ApiRouteError(
        409,
        "RECEIPTS_DISABLED",
        "Purchase receipts are switched off (PURCHASE_RECEIPTS_ENABLED)",
      );
    const hash = await hashOf();
    const pub = publishing();
    const { result } = await deps.audit.audited(
      {
        actorId: staff.playerId,
        action: "receipts_published",
        target: hash,
        reason: "Recording a transaction published from the connected wallet",
        timestamp: at(),
      },
      () => pub.submitTransaction(hash),
    );
    sendSuccess(response, requestId, result);
    return true;
  }
  return false;
}
