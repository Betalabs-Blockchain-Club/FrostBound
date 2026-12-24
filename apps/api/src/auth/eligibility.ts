/**
 * Server-side participant eligibility.
 *
 * A participant is eligible only when BOTH hold:
 *   1. their verified email is on one of the configured college domains, and
 *   2. their normalized email is on the explicit participant allowlist.
 *
 * One narrow exception exists: an address named EXACTLY in `domainExceptions`
 * skips only test 1 (the domain). It must still be on the allowlist, so an
 * exception never admits anyone the allowlist does not list, and no domain,
 * pattern or other address on that domain is ever widened.
 *
 * The allowlist lives only in server memory. Nothing in this module returns
 * allowlist contents, sizes or near-matches to callers, so API responses can
 * only ever reveal the caller's own eligibility.
 */

export type EligibilityDecision =
  | { eligible: true }
  | { eligible: false; reason: "domain_not_allowed" | "not_on_allowlist" };

export interface EligibilityPolicy {
  check(email: string): EligibilityDecision;
}

/**
 * Normalizes an email for comparison: trims, applies Unicode NFKC and
 * lowercases. Provider-specific rewriting (dots, plus-tags) is deliberately
 * not applied; college mail systems treat those as distinct mailboxes.
 */
export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").trim().toLowerCase();
}

function domainOf(normalizedEmail: string): string | null {
  const at = normalizedEmail.lastIndexOf("@");
  if (at <= 0 || at === normalizedEmail.length - 1) return null;
  return normalizedEmail.slice(at + 1);
}

/** Parses an allowlist file: one email per line, `#` starts a comment. */
export function parseAllowlist(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, ""))
    .map(normalizeEmail)
    .filter((line) => line.length > 0);
}

export function createEligibilityPolicy(options: {
  allowedDomains: readonly string[];
  allowlist: readonly string[];
  /** Exact addresses that may skip the domain test (still need the allowlist). */
  domainExceptions?: readonly string[];
  /**
   * Domains whose verified addresses need no allowlist entry. Exact match only
   * ("college.edu" never admits "sub.college.edu"), and the domain must also be
   * in `allowedDomains`. Empty by default: every domain needs the allowlist.
   */
  allowlistExemptDomains?: readonly string[];
}): EligibilityPolicy {
  const domains = new Set(
    options.allowedDomains.map((domain) => normalizeEmail(domain)),
  );
  const allowlist = new Set(options.allowlist.map(normalizeEmail));
  const exemptDomains = new Set(
    (options.allowlistExemptDomains ?? []).map(normalizeEmail),
  );
  const exceptions = new Set(
    (options.domainExceptions ?? []).map(normalizeEmail),
  );

  return {
    check(email) {
      const normalized = normalizeEmail(email);
      const domain = domainOf(normalized);
      // Exact domain match only: "evilcollege.edu" and
      // "college.edu.example.com" must not pass for "college.edu".
      if (!domain) return { eligible: false, reason: "domain_not_allowed" };
      if (!domains.has(domain) && !exceptions.has(normalized))
        return { eligible: false, reason: "domain_not_allowed" };
      if (exemptDomains.has(domain)) return { eligible: true };
      if (!allowlist.has(normalized))
        return { eligible: false, reason: "not_on_allowlist" };
      return { eligible: true };
    },
  };
}
