import type { IncomingMessage } from "node:http";
import type { AuthErrorCode } from "@frostbound/contracts";
import type { EligibilityPolicy } from "./eligibility.js";
import {
  TokenVerificationError,
  type TokenVerifier,
  type VerifiedIdentity,
} from "./tokens.js";

export interface AuthService {
  verifier: TokenVerifier;
  eligibility: EligibilityPolicy;
}

/**
 * An authenticated, verified and eligible caller. Carries private identity
 * (uid, email) for server use only; never serialize it into a response.
 */
export interface EligibleSession {
  identity: VerifiedIdentity;
}

export type AuthFailure = {
  status: 401 | 403;
  code: Exclude<AuthErrorCode, "AUTH_NOT_CONFIGURED">;
  message: string;
};

export type AuthResult =
  { ok: true; session: EligibleSession } | { ok: false; failure: AuthFailure };

const BEARER = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/;
const MAX_TOKEN_LENGTH = 8192;

function fail(failure: AuthFailure): AuthResult {
  return { ok: false, failure };
}

/**
 * Authenticates a request from its `Authorization: Bearer <token>` header and
 * enforces email verification and participant eligibility. Wallet state is
 * never consulted: signing in must not require a wallet.
 *
 * Reuse this in every endpoint that needs an eligible player.
 */
export async function authenticateRequest(
  request: IncomingMessage,
  auth: AuthService,
): Promise<AuthResult> {
  const header = request.headers.authorization;
  const token =
    header && header.length <= MAX_TOKEN_LENGTH
      ? BEARER.exec(header)?.[1]
      : undefined;
  if (!token)
    return fail({
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Sign in to continue",
    });

  let identity: VerifiedIdentity;
  try {
    identity = await auth.verifier.verify(token);
  } catch (error) {
    if (error instanceof TokenVerificationError && error.failure === "expired")
      return fail({
        status: 401,
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Sign in again",
      });
    return fail({
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Sign in to continue",
    });
  }

  if (!identity.emailVerified)
    return fail({
      status: 403,
      code: "EMAIL_NOT_VERIFIED",
      message: "Verify your college email to continue",
    });

  // The specific reason (domain vs allowlist) stays server-side so responses
  // cannot be used to probe the allowlist.
  const decision = auth.eligibility.check(identity.email);
  if (!decision.eligible) {
    // For the operator only, with the address masked.
    console.warn(
      `Sign-in refused (${decision.reason}): ${identity.email.replace(/^(.{2})[^@]*/, "$1…")}`,
    );
    return fail({
      status: 403,
      code: "NOT_ELIGIBLE",
      message: "This account is not eligible to join FROSTBOUND",
    });
  }

  return { ok: true, session: { identity } };
}
