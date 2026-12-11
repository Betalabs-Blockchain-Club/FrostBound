import type { IncomingMessage } from "node:http";
import { ApiRouteError } from "../http/router.js";
import type {
  AuthenticatedPlayer,
  PlayerSessionResolver,
} from "../middleware/auth.js";
import type { PlayerRepository } from "../players/repository.js";
import { authenticateRequest, type AuthService } from "./session.js";

/**
 * Connects production sign-in (FB-07) and player records (FB-08) to the
 * gameplay modules' PlayerSessionResolver.
 *
 * A request is resolved to the same player record that `/v1/me` returns:
 * the Firebase token is verified, email verification and eligibility are
 * enforced, and the player is looked up (or created once) by auth UID.
 * Failures use the auth error codes the web client already understands
 * (UNAUTHENTICATED, SESSION_EXPIRED, EMAIL_NOT_VERIFIED, NOT_ELIGIBLE).
 */
export function createFirebaseSessionResolver(deps: {
  auth: AuthService;
  players: PlayerRepository;
  now?: () => Date;
}): PlayerSessionResolver {
  return {
    async resolve(request: IncomingMessage): Promise<AuthenticatedPlayer> {
      const result = await authenticateRequest(request, deps.auth);
      if (!result.ok) {
        const { status, code, message } = result.failure;
        throw new ApiRouteError(status, code, message);
      }

      const { uid, email } = result.session.identity;
      const record = await deps.players.getOrCreate(
        { authUid: uid, collegeEmail: email },
        (deps.now?.() ?? new Date()).toISOString(),
      );

      return {
        playerId: record.id,
        eligibilityStatus: record.eligibilityStatus,
        accountStatus: record.accountStatus,
        roles: result.session.identity.roles ?? [],
      };
    },
  };
}
