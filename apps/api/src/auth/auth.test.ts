import { generateKeyPair, UnsecuredJWT } from "jose";
import { describe, expect, it } from "vitest";
import { AuthConfigError, loadAuthServiceFromEnv } from "./config.js";
import {
  createEligibilityPolicy,
  normalizeEmail,
  parseAllowlist,
} from "./eligibility.js";
import { createTestIssuer, TEST_PROJECT_ID } from "./test-helpers.js";
import {
  createFirebaseTokenVerifier,
  TokenVerificationError,
} from "./tokens.js";

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Snow@College.EDU ")).toBe("snow@college.edu");
  });
});

describe("parseAllowlist", () => {
  it("ignores blank lines and comments and normalizes entries", () => {
    expect(
      parseAllowlist(
        "# participants\nA@College.edu\n\n b@college.edu # late\r\n",
      ),
    ).toEqual(["a@college.edu", "b@college.edu"]);
  });
});

describe("eligibility policy", () => {
  const policy = createEligibilityPolicy({
    allowedDomains: ["college.edu"],
    allowlist: ["snow@college.edu"],
  });

  it("accepts an allowlisted college email regardless of case", () => {
    expect(policy.check("SNOW@college.edu")).toEqual({ eligible: true });
  });

  it("rejects college emails missing from the allowlist", () => {
    expect(policy.check("frost@college.edu")).toEqual({
      eligible: false,
      reason: "not_on_allowlist",
    });
  });

  it.each([
    "snow@gmail.com",
    "snow@evilcollege.edu",
    "snow@college.edu.example.com",
    "snow@sub.college.edu",
    "college.edu",
    "@college.edu",
  ])("rejects non-college address %s", (email) => {
    expect(policy.check(email).eligible).toBe(false);
  });

  describe("allowlist-exempt domains", () => {
    const open = createEligibilityPolicy({
      allowedDomains: ["college.edu", "other.org"],
      allowlist: ["listed@other.org"],
      allowlistExemptDomains: ["College.edu"],
    });

    it("admits any address on an exempt domain without an allowlist entry", () => {
      expect(open.check("anyone@college.edu")).toEqual({ eligible: true });
      expect(open.check(" NEW.Student@COLLEGE.EDU ")).toEqual({
        eligible: true,
      });
    });

    it("still needs the allowlist on every other allowed domain", () => {
      expect(open.check("listed@other.org")).toEqual({ eligible: true });
      expect(open.check("unlisted@other.org")).toEqual({
        eligible: false,
        reason: "not_on_allowlist",
      });
    });

    it.each([
      "x@sub.college.edu",
      "x@college.edu.example.com",
      "x@evilcollege.edu",
      "x@gmail.com",
      "college.edu",
      "@college.edu",
    ])("does not widen to look-alike %s", (email) => {
      expect(open.check(email).eligible).toBe(false);
    });

    it("exempts nothing by default, and never a domain that is not allowed", () => {
      const none = createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: [],
      });
      expect(none.check("anyone@college.edu").eligible).toBe(false);
      const notAllowed = createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: [],
        allowlistExemptDomains: ["other.org"],
      });
      expect(notAllowed.check("anyone@other.org")).toEqual({
        eligible: false,
        reason: "domain_not_allowed",
      });
    });
  });

  describe("exact-address domain exception", () => {
    const withException = createEligibilityPolicy({
      allowedDomains: ["college.edu"],
      allowlist: ["snow@college.edu", "tester@gmail.com", "other@gmail.com"],
      domainExceptions: ["Tester@Gmail.com"],
    });

    it("admits the named address when it is also on the allowlist", () => {
      expect(withException.check(" TESTER@gmail.com ")).toEqual({
        eligible: true,
      });
    });

    it("keeps other addresses on the same domain out, even if allowlisted", () => {
      expect(withException.check("other@gmail.com")).toEqual({
        eligible: false,
        reason: "domain_not_allowed",
      });
    });

    it("still needs the allowlist for the named address", () => {
      const unlisted = createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: ["snow@college.edu"],
        domainExceptions: ["tester@gmail.com"],
      });
      expect(unlisted.check("tester@gmail.com")).toEqual({
        eligible: false,
        reason: "not_on_allowlist",
      });
    });

    it.each([
      "tester@gmail.com.evil.example",
      "xtester@gmail.com",
      "tester+1@gmail.com",
      "tester@googlemail.com",
    ])("does not widen to look-alike %s", (email) => {
      expect(withException.check(email).eligible).toBe(false);
    });

    it("leaves college-domain checks unchanged", () => {
      expect(withException.check("snow@college.edu")).toEqual({
        eligible: true,
      });
      expect(withException.check("frost@college.edu")).toEqual({
        eligible: false,
        reason: "not_on_allowlist",
      });
    });
  });

  it("fails closed when the allowlist is empty", () => {
    const empty = createEligibilityPolicy({
      allowedDomains: ["college.edu"],
      allowlist: [],
    });
    expect(empty.check("snow@college.edu").eligible).toBe(false);
  });
});

describe("Firebase token verifier", () => {
  async function setup() {
    const issuer = await createTestIssuer();
    const verifier = createFirebaseTokenVerifier({
      projectId: TEST_PROJECT_ID,
      verifyIdToken: issuer.verifyIdToken,
    });
    return { ...issuer, verifier };
  }

  async function failureOf(promise: Promise<unknown>) {
    const error = await promise.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TokenVerificationError);
    return (error as TokenVerificationError).failure;
  }

  it("returns the identity for a valid token", async () => {
    const { verifier, mint } = await setup();
    await expect(verifier.verify(await mint())).resolves.toEqual({
      uid: "uid_snow",
      email: "snow@college.edu",
      emailVerified: true,
    });
  });

  it("accepts only signed FROSTBOUND staff-role claims", async () => {
    const { verifier, mint } = await setup();
    const identity = await verifier.verify(
      await mint({
        frostbound_roles: ["moderator", "admin", "owner", "admin"],
      }),
    );
    expect(identity.roles).toEqual(["moderator", "admin"]);
  });

  it("reports unverified email instead of trusting it", async () => {
    const { verifier, mint } = await setup();
    const identity = await verifier.verify(
      await mint({ email_verified: false }),
    );
    expect(identity.emailVerified).toBe(false);
  });

  it("rejects expired tokens as expired", async () => {
    const { verifier, mint } = await setup();
    const past = Math.floor(Date.now() / 1000) - 600;
    expect(
      await failureOf(verifier.verify(await mint({}, { expiresAt: past }))),
    ).toBe("expired");
  });

  it("rejects a token for another Firebase project", async () => {
    const { verifier, mint } = await setup();
    const token = await mint({}, { audience: "other-project" });
    expect(await failureOf(verifier.verify(token))).toBe("invalid");
  });

  it("rejects a token from another issuer", async () => {
    const { verifier, mint } = await setup();
    const token = await mint({}, { issuer: "https://evil.example.com" });
    expect(await failureOf(verifier.verify(token))).toBe("invalid");
  });

  it("rejects a token signed by an unknown key", async () => {
    const { verifier, mint } = await setup();
    const { privateKey } = await generateKeyPair("RS256");
    expect(
      await failureOf(verifier.verify(await mint({}, { key: privateKey }))),
    ).toBe("invalid");
  });

  it("rejects unsigned tokens", async () => {
    const { verifier } = await setup();
    const token = new UnsecuredJWT({
      email: "snow@college.edu",
      email_verified: true,
    })
      .setIssuer(`https://securetoken.google.com/${TEST_PROJECT_ID}`)
      .setAudience(TEST_PROJECT_ID)
      .setSubject("uid_snow")
      .setIssuedAt()
      .setExpirationTime("1h")
      .encode();
    expect(await failureOf(verifier.verify(token))).toBe("invalid");
  });

  it("rejects tokens without an email", async () => {
    const { verifier, mint } = await setup();
    expect(
      await failureOf(verifier.verify(await mint({ email: undefined }))),
    ).toBe("invalid");
  });

  it("rejects garbage", async () => {
    const { verifier } = await setup();
    expect(await failureOf(verifier.verify("not-a-jwt"))).toBe("invalid");
  });
});

describe("loadAuthServiceFromEnv", () => {
  const complete = {
    AUTH_FIREBASE_PROJECT_ID: "frostbound-test",
    AUTH_ALLOWED_EMAIL_DOMAINS: "college.edu, other.edu",
    AUTH_ALLOWLIST_PATH: "/secrets/allowlist.txt",
  };

  it("returns undefined when unconfigured outside production", () => {
    expect(loadAuthServiceFromEnv({ NODE_ENV: "development" })).toBeUndefined();
  });

  it("refuses to start unconfigured in production", () => {
    expect(() => loadAuthServiceFromEnv({ NODE_ENV: "production" })).toThrow(
      AuthConfigError,
    );
  });

  it("rejects partial configuration", () => {
    expect(() =>
      loadAuthServiceFromEnv({ AUTH_FIREBASE_PROJECT_ID: "frostbound-test" }),
    ).toThrow(/AUTH_ALLOWED_EMAIL_DOMAINS, AUTH_ALLOWLIST_PATH/);
  });

  it("builds a policy from the allowlist file and every domain", () => {
    const service = loadAuthServiceFromEnv(
      complete,
      () => "snow@college.edu\nice@other.edu\n",
    );
    expect(service?.eligibility.check("snow@college.edu").eligible).toBe(true);
    expect(service?.eligibility.check("ice@other.edu").eligible).toBe(true);
  });

  it("does not leak file errors", () => {
    expect(() =>
      loadAuthServiceFromEnv(complete, () => {
        throw new Error("ENOENT: /secrets/allowlist.txt");
      }),
    ).toThrow("Could not read the participant allowlist file");
  });
});
