import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import { STAFF_ROLES, type StaffRole } from "@frostbound/contracts";

/** Identity extracted from a provider token that passed signature checks. */
export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  roles?: readonly StaffRole[];
}

export type TokenFailure = "expired" | "invalid";

export class TokenVerificationError extends Error {
  constructor(readonly failure: TokenFailure) {
    super(failure === "expired" ? "Token expired" : "Token invalid");
    this.name = "TokenVerificationError";
  }
}

export interface TokenVerifier {
  /** Resolves with the identity or rejects with TokenVerificationError. */
  verify(token: string): Promise<VerifiedIdentity>;
}

/** Google's published signing keys for Firebase Authentication ID tokens. */
export const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

/**
 * Verifies Firebase Authentication ID tokens (RS256 JWTs) without a service
 * account: signature against Google's JWKS, issuer, audience, expiry and
 * issued-at are all checked. `keys` can be injected for tests or emulators.
 */
export function createFirebaseTokenVerifier(options: {
  projectId: string;
  keys?: JWTVerifyGetKey;
  clockToleranceSeconds?: number;
}): TokenVerifier {
  const keys = options.keys ?? createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));
  const issuer = `https://securetoken.google.com/${options.projectId}`;

  return {
    async verify(token) {
      let payload;
      try {
        ({ payload } = await jwtVerify(token, keys, {
          issuer,
          audience: options.projectId,
          algorithms: ["RS256"],
          requiredClaims: ["exp", "iat", "sub"],
          clockTolerance: options.clockToleranceSeconds ?? 5,
        }));
      } catch (error) {
        if (error instanceof errors.JWTExpired)
          throw new TokenVerificationError("expired");
        throw new TokenVerificationError("invalid");
      }

      const { sub, email, email_verified: emailVerified } = payload;
      if (
        typeof sub !== "string" ||
        sub.length === 0 ||
        sub.length > 128 ||
        typeof email !== "string" ||
        email.length === 0
      )
        throw new TokenVerificationError("invalid");

      const rolesClaim = payload.frostbound_roles;
      const roles = Array.isArray(rolesClaim)
        ? rolesClaim.filter(
            (role): role is StaffRole =>
              typeof role === "string" &&
              (STAFF_ROLES as readonly string[]).includes(role),
          )
        : [];
      return {
        uid: sub,
        email,
        emailVerified: emailVerified === true,
        ...(roles.length > 0 ? { roles: [...new Set(roles)] } : {}),
      };
    },
  };
}
