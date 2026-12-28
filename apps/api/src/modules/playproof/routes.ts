import type { IncomingMessage } from "node:http";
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
import {
  PLAY_KINDS,
  parseSignals,
  type PlayKind,
  type PlayProofService,
} from "./service.js";

/** Checks a human-check token with the provider (Cloudflare Turnstile). */
export interface HumanCheck {
  verify(token: string): Promise<boolean>;
}

const MODERATOR_ROLES = ["admin", "moderator"] as const;
const ACTIVITY_COMPLETE = /^\/v1\/activities\/([a-z0-9_]+)\/complete$/;
const QUEST_COMPLETE = /^\/v1\/quests\/daily\/([a-z]+\.[a-z-]+)\/complete$/;
const TARGET_ID: Record<PlayKind, RegExp> = {
  activity: /^[a-z0-9_]{1,64}$/,
  daily_quest: /^[a-z]+\.[a-z-]{1,64}$/,
};

/** Called before a reward route runs: refuses a claim with no good ticket. */
export async function checkPlayProof(
  request: IncomingMessage,
  url: URL,
  deps: {
    playProof: PlayProofService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<void> {
  if (request.method !== "POST") return;
  const activity = ACTIVITY_COMPLETE.exec(url.pathname);
  const quest = QUEST_COMPLETE.exec(url.pathname);
  const target = activity ?? quest;
  if (!target) return;
  const player = await requireEligiblePlayer(request, deps.auth);
  const header = request.headers["x-play-ticket"];
  const at = deps.now?.() ?? new Date();
  deps.playProof.applySignals(
    player.playerId,
    parseSignals(request.headers["x-play-signals"]),
    at,
  );
  deps.playProof.check(
    player.playerId,
    activity ? "activity" : "daily_quest",
    target[1]!,
    Array.isArray(header) ? header[0] : header,
    at,
  );
}

export async function handlePlayProofRoutes(
  ctx: RouteContext,
  deps: {
    playProof: PlayProofService;
    audit: AdminAuditService;
    auth: PlayerSessionResolver;
    /** When set, a ticket also needs a passed human check (Turnstile). */
    humanCheck?: HumanCheck | undefined;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = () => deps.now?.() ?? new Date();

  // A hidden control that no person can reach. The answer is always the same,
  // so a script learns nothing from it.
  if (method === "POST" && url.pathname === "/v1/play/tripwire") {
    const player = await requireEligiblePlayer(request, deps.auth);
    deps.playProof.trip(player.playerId, now());
    sendSuccess(response, requestId, { ok: true });
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/play/start") {
    const player = await requireEligiblePlayer(request, deps.auth);
    deps.playProof.applySignals(
      player.playerId,
      parseSignals(request.headers["x-play-signals"]),
      now(),
    );
    if (
      deps.humanCheck &&
      !deps.playProof.hasHumanPass(player.playerId, now())
    ) {
      const given = request.headers["x-human-token"];
      const token = Array.isArray(given) ? given[0] : given;
      if (!token || !(await deps.humanCheck.verify(token.slice(0, 2048))))
        throw new ApiRouteError(
          403,
          "HUMAN_CHECK_REQUIRED",
          "Please confirm you are a person, then try again.",
        );
      deps.playProof.grantHumanPass(player.playerId, now());
    }
    const body = (await readJsonBody(request)) as {
      kind?: unknown;
      id?: unknown;
    } | null;
    const kind = body?.kind;
    const id = body?.id;
    if (
      typeof kind !== "string" ||
      !PLAY_KINDS.includes(kind as PlayKind) ||
      typeof id !== "string" ||
      !TARGET_ID[kind as PlayKind].test(id)
    )
      throw new ApiRouteError(400, "VALIDATION_ERROR", "Unknown card.");
    sendSuccess(
      response,
      requestId,
      deps.playProof.start(player.playerId, kind as PlayKind, id, now()),
    );
    return true;
  }

  if (
    method === "GET" &&
    url.pathname === "/v1/admin/moderation/reward-holds"
  ) {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    sendSuccess(response, requestId, { items: deps.playProof.listHolds() });
    return true;
  }

  const release =
    /^\/v1\/admin\/moderation\/reward-holds\/([^/]+)\/release$/.exec(
      url.pathname,
    );
  if (method === "POST" && release) {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, MODERATOR_ROLES);
    const playerId = decodeURIComponent(release[1]!);
    const released = await deps.playProof.release(
      playerId,
      staff.playerId,
      now(),
    );
    if (!released)
      throw new ApiRouteError(404, "NOT_FOUND", "That account is not on hold.");
    deps.audit.record({
      actorId: staff.playerId,
      action: "release_reward_hold",
      target: playerId,
      reason: "Rewards released after review",
      timestamp: now().toISOString(),
    });
    sendSuccess(response, requestId, { released: true });
    return true;
  }

  return false;
}
