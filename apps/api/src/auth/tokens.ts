import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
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

/** The part of a decoded Firebase ID token this API reads. */
export interface DecodedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  firebase?: { sign_in_provider?: string };
  frostbound_roles?: unknown;
}

export type VerifyIdToken = (token: string) => Promise<DecodedFirebaseToken>;

/** The Admin SDK needs only the project id to verify ID tokens. */
function adminVerifyIdToken(projectId: string): VerifyIdToken {
  const name = `frostbound-${projectId}`;
  const app =
    getApps().find((candidate) => candidate.name === name) ??
    initializeApp({ projectId }, name);
  const auth = getAuth(app);
  return (token) => auth.verifyIdToken(token);
}

/**
 * Verifies Firebase ID tokens with the Admin SDK (signature, issuer, audience
 * and expiry) and accepts only those from Google sign-in. `verifyIdToken` can
 * be injected for tests.
 */
export function createFirebaseTokenVerifier(options: {
  projectId: string;
  verifyIdToken?: VerifyIdToken;
  /**
   * If set, the `admin` role is honoured only for these addresses, and only
   * when Google has verified the address. A claim on anyone else is ignored,
   * so a mistaken or stolen claim cannot make another account an admin.
   */
  adminEmails?: readonly string[];
}): TokenVerifier {
  const adminEmails = options.adminEmails?.length
    ? new Set(options.adminEmails.map((email) => email.trim().toLowerCase()))
    : undefined;
  const verifyIdToken =
    options.verifyIdToken ?? adminVerifyIdToken(options.projectId);

  return {
    async verify(token) {
      let decoded: DecodedFirebaseToken;
      try {
        decoded = await verifyIdToken(token);
      } catch (error) {
        throw new TokenVerificationError(
          (error as { code?: unknown }).code === "auth/id-token-expired"
            ? "expired"
            : "invalid",
        );
      }

      const { uid, email } = decoded;
      if (
        typeof uid !== "string" ||
        uid.length === 0 ||
        uid.length > 128 ||
        typeof email !== "string" ||
        email.length === 0 ||
        decoded.firebase?.sign_in_provider !== "google.com"
      )
        throw new TokenVerificationError("invalid");

      const mayBeAdmin =
        !adminEmails ||
        (decoded.email_verified === true &&
          adminEmails.has(email.trim().toLowerCase()));
      const roles = Array.isArray(decoded.frostbound_roles)
        ? decoded.frostbound_roles.filter(
            (role): role is StaffRole =>
              typeof role === "string" &&
              (STAFF_ROLES as readonly string[]).includes(role) &&
              (role !== "admin" || mayBeAdmin),
          )
        : [];
      return {
        uid,
        email,
        emailVerified: decoded.email_verified === true,
        ...(roles.length > 0 ? { roles: [...new Set(roles)] } : {}),
      };
    },
  };
}
