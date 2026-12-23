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

const LOOKUP_BACKOFF_MS = 60_000;

/** Errors from reaching Firebase, as opposed to a verdict on the token. */
function isLookupFailure(code: string): boolean {
  return (
    code.startsWith("app/") ||
    code === "auth/internal-error" ||
    code === "auth/service-unavailable"
  );
}

export type VerifyIdToken = (
  token: string,
  checkRevoked?: boolean,
) => Promise<DecodedFirebaseToken>;

/** The Admin SDK needs only the project id to verify ID tokens. */
function adminVerifyIdToken(projectId: string): VerifyIdToken {
  const name = `frostbound-${projectId}`;
  const app =
    getApps().find((candidate) => candidate.name === name) ??
    initializeApp({ projectId }, name);
  const auth = getAuth(app);
  return (token, checkRevoked) => auth.verifyIdToken(token, checkRevoked);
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
  /**
   * In production the `admin` role is honoured only for addresses listed in
   * `adminEmails`; with no list, no one is an admin. Elsewhere, with no list,
   * the claim alone counts.
   */
  production?: boolean;
}): TokenVerifier {
  const adminEmails = options.adminEmails?.length
    ? new Set(options.adminEmails.map((email) => email.trim().toLowerCase()))
    : undefined;
  const verifyIdToken =
    options.verifyIdToken ?? adminVerifyIdToken(options.projectId);

  // The revocation check asks Firebase about the account, which needs
  // service-account credentials; token verification itself does not. When
  // that lookup cannot be made (no credentials, no network) it says nothing
  // about the token, so it is told apart from a revoked token. Elsewhere than
  // production the check is skipped with a warning; in production it fails
  // closed. Either way the failure is remembered briefly, so each request does
  // not wait for the credential lookup to time out again.
  let unavailableUntil = 0;
  let warned = false;
  async function checkNotRevoked(token: string): Promise<void> {
    if (Date.now() < unavailableUntil) {
      if (options.production) throw new TokenVerificationError("invalid");
      return;
    }
    try {
      await verifyIdToken(token, true);
    } catch (error) {
      const code = String((error as { code?: unknown }).code);
      if (code === "auth/id-token-expired")
        throw new TokenVerificationError("expired");
      if (!isLookupFailure(code)) throw new TokenVerificationError("invalid");
      unavailableUntil = Date.now() + LOOKUP_BACKOFF_MS;
      if (!warned) {
        warned = true;
        console.warn(
          "Could not check staff tokens for revocation: the Firebase Admin " +
            "SDK has no usable credentials (set GOOGLE_APPLICATION_CREDENTIALS " +
            "to a service-account file for this project). " +
            (options.production
              ? "Staff sign-in is refused until this is fixed."
              : "Skipping the check outside production."),
        );
      }
      if (options.production) throw new TokenVerificationError("invalid");
    }
  }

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

      const mayBeAdmin = adminEmails
        ? decoded.email_verified === true &&
          adminEmails.has(email.trim().toLowerCase())
        : !options.production;
      const roles = Array.isArray(decoded.frostbound_roles)
        ? decoded.frostbound_roles.filter(
            (role): role is StaffRole =>
              typeof role === "string" &&
              (STAFF_ROLES as readonly string[]).includes(role) &&
              (role !== "admin" || mayBeAdmin),
          )
        : [];
      // Staff tokens are also checked against revocation, so disabling or
      // signing out an administrator takes effect at once rather than when
      // the hour-long token expires. Players are not: it costs a lookup.
      if (roles.length > 0) await checkNotRevoked(token);
      return {
        uid,
        email,
        emailVerified: decoded.email_verified === true,
        ...(roles.length > 0 ? { roles: [...new Set(roles)] } : {}),
      };
    },
  };
}
