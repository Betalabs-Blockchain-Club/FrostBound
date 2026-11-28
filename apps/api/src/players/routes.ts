import type { IncomingMessage } from "node:http";
import {
  isAllowedAvatarId,
  validateDisplayName,
  type AvatarId,
  type Me,
  type PublicPlayer,
} from "@frostbound/contracts";
import { authenticateRequest, type AuthService } from "../auth/session.js";
import { HttpError, readJsonObject } from "../http.js";
import { toMe, toPublicPlayer } from "./projection.js";
import type {
  PlayerPatch,
  PlayerRecord,
  PlayerRepository,
} from "./repository.js";

export interface PlayerRouteDeps {
  auth: AuthService;
  players: PlayerRepository;
  now?: () => Date;
}

function nowIso(deps: PlayerRouteDeps): string {
  return (deps.now?.() ?? new Date()).toISOString();
}

/**
 * Authenticates the caller and returns their player, creating it on first
 * contact. Creation is keyed by the auth UID, so refreshes, retries and
 * duplicate auth callbacks all resolve to the same immutable player ID.
 */
async function currentPlayer(
  request: IncomingMessage,
  deps: PlayerRouteDeps,
): Promise<PlayerRecord> {
  const result = await authenticateRequest(request, deps.auth);
  if (!result.ok) {
    const { status, code, message } = result.failure;
    throw new HttpError(status, code, message);
  }
  const { uid, email } = result.session.identity;
  const record = await deps.players.getOrCreate(
    { authUid: uid, collegeEmail: email },
    nowIso(deps),
  );
  if (record.accountStatus !== "active")
    throw new HttpError(
      403,
      "ACCOUNT_UNAVAILABLE",
      "This account is not available. Contact the organisers for help",
    );
  return record;
}

function invalid(field: string, message: string): HttpError {
  return new HttpError(400, "VALIDATION_ERROR", message, { field });
}

function rejectUnknownFields(
  body: Record<string, unknown>,
  allowed: readonly string[],
): void {
  const unknown = Object.keys(body).find((key) => !allowed.includes(key));
  if (unknown) throw invalid(unknown, "Unknown field in request");
}

function parseDisplayName(value: unknown): string {
  const result = validateDisplayName(value);
  if (!result.ok) throw invalid("displayName", result.message);
  return result.value;
}

function parseAvatarId(value: unknown): AvatarId {
  if (!isAllowedAvatarId(value))
    throw invalid("avatarId", "Choose one of the available avatars");
  return value;
}

/** `GET /v1/me`: the caller's own player, created on first call. */
export async function getMe(
  request: IncomingMessage,
  deps: PlayerRouteDeps,
): Promise<Me> {
  return toMe(await currentPlayer(request, deps));
}

/**
 * `POST /v1/onboarding/complete`: sets the first display name and avatar.
 * Idempotent: once onboarding is complete, repeats return the current
 * player unchanged (later edits go through `PATCH /v1/me/profile`).
 */
export async function completeOnboarding(
  request: IncomingMessage,
  deps: PlayerRouteDeps,
): Promise<Me> {
  const record = await currentPlayer(request, deps);
  const body = await readJsonObject(request);
  rejectUnknownFields(body, ["displayName", "avatarId"]);
  const displayName = parseDisplayName(body.displayName);
  const avatarId = parseAvatarId(body.avatarId);
  if (record.onboardingCompletedAt) return toMe(record);

  const now = nowIso(deps);
  return toMe(
    await deps.players.update(
      record.id,
      { displayName, avatarId, onboardingCompletedAt: now },
      now,
    ),
  );
}

/** `PATCH /v1/me/profile`: changes display name and/or avatar. */
export async function updateProfile(
  request: IncomingMessage,
  deps: PlayerRouteDeps,
): Promise<Me> {
  const record = await currentPlayer(request, deps);
  if (!record.onboardingCompletedAt)
    throw new HttpError(
      409,
      "ONBOARDING_REQUIRED",
      "Finish setting up your player first",
    );
  const body = await readJsonObject(request);
  rejectUnknownFields(body, ["displayName", "avatarId"]);

  const patch: PlayerPatch = {};
  if ("displayName" in body)
    patch.displayName = parseDisplayName(body.displayName);
  if ("avatarId" in body) patch.avatarId = parseAvatarId(body.avatarId);
  if (Object.keys(patch).length === 0)
    throw invalid("body", "Provide a display name or avatar to change");

  return toMe(await deps.players.update(record.id, patch, nowIso(deps)));
}

/**
 * `GET /v1/players/:id/public`: another player's public projection. Needs an
 * eligible session; players who have not finished onboarding or are not
 * active are reported as not found.
 */
export async function getPublicPlayer(
  request: IncomingMessage,
  playerId: string,
  deps: PlayerRouteDeps,
): Promise<PublicPlayer> {
  await currentPlayer(request, deps);
  const record = await deps.players.findById(playerId);
  if (
    !record ||
    !record.onboardingCompletedAt ||
    record.accountStatus !== "active"
  )
    throw new HttpError(404, "NOT_FOUND", "Player not found");
  return toPublicPlayer(record);
}
