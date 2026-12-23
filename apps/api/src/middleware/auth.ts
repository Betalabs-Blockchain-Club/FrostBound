import type { IncomingMessage } from "node:http";
import type { PlayerId, StaffRole } from "@frostbound/contracts";
import { ApiRouteError } from "../http/router.js";

export interface AuthenticatedPlayer {
  playerId: PlayerId;
  eligibilityStatus: "eligible" | "pending" | "ineligible";
  accountStatus: "active" | "suspended" | "deleted";
  roles: readonly StaffRole[];
}

export interface PlayerSessionResolver {
  resolve(request: IncomingMessage): Promise<AuthenticatedPlayer | null>;
}

/**
 * Whether the stand-in sign-in that trusts an `X-Dev-Player-Id` header may be
 * used. It lets any caller act as any player, so it is on only for tests and
 * for a developer who asks for it by name; a server whose NODE_ENV is unset or
 * mistyped does not get it.
 */
export function devHeaderAuthAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.NODE_ENV === "production") return false;
  return (
    env.NODE_ENV === "test" ||
    env.NODE_ENV === "development" ||
    env.ALLOW_DEV_AUTH === "true"
  );
}

/** Refuses every request: the resolver used when real sign-in is missing. */
export const DENY_ALL_RESOLVER: PlayerSessionResolver = {
  async resolve() {
    return null;
  },
};

/**
 * In-memory session token registry for local development and automated tests.
 * Production auth (FB-07/FB-08) plugs into PlayerSessionResolver.
 */
export class InMemorySessionResolver implements PlayerSessionResolver {
  private readonly tokens = new Map<string, AuthenticatedPlayer>();

  registerSession(token: string, player: AuthenticatedPlayer): void {
    this.tokens.set(token, player);
  }

  revokeSession(token: string): void {
    this.tokens.delete(token);
  }

  async resolve(request: IncomingMessage): Promise<AuthenticatedPlayer | null> {
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      return this.tokens.get(token) ?? null;
    }

    // Optional explicit dev/test player header when ALLOW_DEV_HEADER_AUTH=true
    if (devHeaderAuthAllowed()) {
      const devPlayerId = request.headers["x-dev-player-id"]?.toString().trim();
      if (devPlayerId && /^[A-Za-z0-9_-]{3,64}$/.test(devPlayerId)) {
        const eligibleHeader =
          request.headers["x-dev-player-eligible"]?.toString() ?? "true";
        return {
          playerId: devPlayerId,
          eligibilityStatus:
            eligibleHeader === "false" ? "ineligible" : "eligible",
          accountStatus: "active",
          roles: [],
        };
      }
    }

    return null;
  }
}

export async function requireEligiblePlayer(
  request: IncomingMessage,
  resolver: PlayerSessionResolver,
): Promise<AuthenticatedPlayer> {
  const player = await resolver.resolve(request);
  if (!player) {
    throw new ApiRouteError(
      401,
      "UNAUTHORIZED",
      "Authentication is required to access this endpoint",
    );
  }
  if (player.accountStatus !== "active") {
    throw new ApiRouteError(
      403,
      "ACCOUNT_INACTIVE",
      "Player account is not active",
    );
  }
  if (player.eligibilityStatus !== "eligible") {
    throw new ApiRouteError(
      403,
      "PLAYER_INELIGIBLE",
      "Participant eligibility is required",
    );
  }
  return player;
}

export function requireStaffRole(
  player: AuthenticatedPlayer,
  acceptedRoles: readonly StaffRole[],
): void {
  if (!acceptedRoles.some((role) => player.roles.includes(role))) {
    throw new ApiRouteError(
      403,
      "STAFF_ROLE_REQUIRED",
      "This operation requires an authorized staff role",
    );
  }
}
