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
  // Optional: exact addresses (for example one test Gmail account) that may skip
  // the domain test. They still have to be on the allowlist file.
  // Optional: domains whose verified addresses need no allowlist entry (the
  // domain must also be in AUTH_ALLOWED_EMAIL_DOMAINS). Exact names only.
  const allowlistExemptDomains = (env.AUTH_ALLOWLIST_EXEMPT_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  if (
    allowlistExemptDomains.length > 5 ||
    allowlistExemptDomains.some(
      (domain) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain),
    )
  )
    throw new AuthConfigError(
      "AUTH_ALLOWLIST_EXEMPT_DOMAINS must be at most 5 exact domain names",
    );
  const domainExceptions = (env.AUTH_DOMAIN_EXCEPTION_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (
    domainExceptions.length > 10 ||
    domainExceptions.some(
      (email) => !/^[^\s@*?]+@[^\s@*?]+\.[^\s@*?]+$/.test(email),
    )
  )
    throw new AuthConfigError(
      "AUTH_DOMAIN_EXCEPTION_EMAILS must be at most 10 exact email addresses",
    );

  // The Admin SDK trusts unsigned tokens when this is set.
  if (
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    env.FIREBASE_AUTH_EMULATOR_HOST
  )
    throw new AuthConfigError("Unset FIREBASE_AUTH_EMULATOR_HOST");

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

  // Optional: the only addresses whose `admin` claim counts.
  const adminEmails = (env.AUTH_ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  for (const email of adminEmails)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AuthConfigError("AUTH_ADMIN_EMAILS has an invalid address");

  const policy = (text: string) =>
    createEligibilityPolicy({
      allowedDomains: domains,
      allowlist: parseAllowlist(text),
      domainExceptions,
      allowlistExemptDomains,
    });
  let allowlistText: string;
  try {
    allowlistText = readFile(allowlistPath);
  } catch {
    // Do not echo file contents or OS error details.
    throw new AuthConfigError("Could not read the participant allowlist file");
  }
  let current = policy(allowlistText);

  return {
    verifier: createFirebaseTokenVerifier({
      projectId,
      adminEmails,
      production: env.NODE_ENV === "production",
    }),
    eligibility: {
      // Read on every check, so adding or removing a participant needs no
      // restart. A file that cannot be read admits nobody.
      check(email) {
        let text: string;
        try {
          text = readFile(allowlistPath);
        } catch {
          return { eligible: false, reason: "not_on_allowlist" };
        }
        if (text !== allowlistText) {
          allowlistText = text;
          current = policy(text);
        }
        return current.check(email);
      },
    },
  };
}
