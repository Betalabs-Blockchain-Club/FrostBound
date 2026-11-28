import { readFileSync } from "node:fs";
import { createEligibilityPolicy, parseAllowlist } from "./eligibility.js";
import type { AuthService } from "./session.js";
import { createFirebaseTokenVerifier } from "./tokens.js";

type Env = Record<string, string | undefined>;

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigError";
  }
}

/**
 * Builds the auth service from environment variables. Returns `undefined`
 * when auth is not configured, which is allowed outside production; auth
 * endpoints then answer 503. In production, missing config is fatal.
 */
export function loadAuthServiceFromEnv(
  env: Env,
  readFile: (path: string) => string = (path) => readFileSync(path, "utf8"),
): AuthService | undefined {
  const projectId = env.AUTH_FIREBASE_PROJECT_ID?.trim();
  const domains = (env.AUTH_ALLOWED_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim())
    .filter(Boolean);
  const allowlistPath = env.AUTH_ALLOWLIST_PATH?.trim();

  if (!projectId && domains.length === 0 && !allowlistPath) {
    if (env.NODE_ENV === "production")
      throw new AuthConfigError(
        "Authentication must be configured in production",
      );
    return undefined;
  }

  const missing = [
    !projectId && "AUTH_FIREBASE_PROJECT_ID",
    domains.length === 0 && "AUTH_ALLOWED_EMAIL_DOMAINS",
    !allowlistPath && "AUTH_ALLOWLIST_PATH",
  ].filter(Boolean);
  if (missing.length > 0 || !projectId || !allowlistPath)
    throw new AuthConfigError(
      `Missing auth configuration: ${missing.join(", ")}`,
    );

  let allowlistText: string;
  try {
    allowlistText = readFile(allowlistPath);
  } catch {
    // Do not echo file contents or OS error details.
    throw new AuthConfigError("Could not read the participant allowlist file");
  }

  return {
    verifier: createFirebaseTokenVerifier({ projectId }),
    eligibility: createEligibilityPolicy({
      allowedDomains: domains,
      allowlist: parseAllowlist(allowlistText),
    }),
  };
}
