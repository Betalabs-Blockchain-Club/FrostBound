import { describe, expect, it } from "vitest";
import { loadAuthServiceFromEnv } from "./config.js";

const env = {
  AUTH_FIREBASE_PROJECT_ID: "project",
  AUTH_ALLOWED_EMAIL_DOMAINS: " iiitkottayam.ac.in , Gmail.com ",
  AUTH_ALLOWLIST_PATH: "list.txt",
};

function start() {
  const file = {
    text: "# participants\r\n  Student@IIITKottayam.ac.in \r\nguest@gmail.com\r\n",
    broken: false,
  };
  const auth = loadAuthServiceFromEnv(env, () => {
    if (file.broken) throw new Error("gone");
    return file.text;
  })!;
  return { file, check: (email: string) => auth.eligibility.check(email) };
}

describe("participant eligibility from the environment", () => {
  it("admits a listed college account and a listed Gmail account", () => {
    const { check } = start();
    expect(check("student@iiitkottayam.ac.in")).toEqual({ eligible: true });
    expect(check(" GUEST@gmail.com ")).toEqual({ eligible: true });
  });

  it("still needs both an allowed domain and a listing", () => {
    const { check } = start();
    expect(check("stranger@gmail.com")).toEqual({
      eligible: false,
      reason: "not_on_allowlist",
    });
    expect(check("guest@outlook.com")).toEqual({
      eligible: false,
      reason: "domain_not_allowed",
    });
  });

  it("applies edits without a restart and admits nobody if unreadable", () => {
    const { file, check } = start();
    file.text += "late@gmail.com\n";
    expect(check("late@gmail.com")).toEqual({ eligible: true });
    file.text = "guest@gmail.com\n";
    expect(check("late@gmail.com").eligible).toBe(false);
    file.broken = true;
    expect(check("guest@gmail.com").eligible).toBe(false);
  });
});

describe("AUTH_DOMAIN_EXCEPTION_EMAILS", () => {
  const base = {
    AUTH_FIREBASE_PROJECT_ID: "project",
    AUTH_ALLOWED_EMAIL_DOMAINS: "iiitkottayam.ac.in",
    AUTH_ALLOWLIST_PATH: "list.txt",
  };
  const list =
    "student@iiitkottayam.ac.in\ntester@gmail.com\nother@gmail.com\n";
  const load = (extra: Record<string, string>) =>
    loadAuthServiceFromEnv({ ...base, ...extra }, () => list)!;

  it("admits only the named, allowlisted address from another domain", () => {
    const { eligibility } = load({
      AUTH_DOMAIN_EXCEPTION_EMAILS: " Tester@Gmail.com ",
    });
    expect(eligibility.check("tester@gmail.com")).toEqual({ eligible: true });
    expect(eligibility.check("other@gmail.com")).toEqual({
      eligible: false,
      reason: "domain_not_allowed",
    });
    expect(eligibility.check("student@iiitkottayam.ac.in")).toEqual({
      eligible: true,
    });
  });

  it("changes nothing when it is unset", () => {
    const { eligibility } = load({});
    expect(eligibility.check("tester@gmail.com")).toEqual({
      eligible: false,
      reason: "domain_not_allowed",
    });
  });

  it.each([
    "*@gmail.com",
    "gmail.com",
    "a@b",
    "a@gmail.com b@gmail.com",
    "@gmail.com",
  ])("refuses to start with the malformed value %s", (value) => {
    expect(() => load({ AUTH_DOMAIN_EXCEPTION_EMAILS: value })).toThrow(
      /AUTH_DOMAIN_EXCEPTION_EMAILS/,
    );
  });

  it("refuses more than ten addresses", () => {
    const many = Array.from({ length: 11 }, (_, i) => `u${i}@gmail.com`).join(
      ",",
    );
    expect(() => load({ AUTH_DOMAIN_EXCEPTION_EMAILS: many })).toThrow(
      /AUTH_DOMAIN_EXCEPTION_EMAILS/,
    );
  });
});

describe("AUTH_ALLOWLIST_EXEMPT_DOMAINS", () => {
  const base = {
    AUTH_FIREBASE_PROJECT_ID: "project",
    AUTH_ALLOWED_EMAIL_DOMAINS: "iiitkottayam.ac.in,gmail.com",
    AUTH_ALLOWLIST_PATH: "list.txt",
  };
  const list = "tester@gmail.com\n";
  const load = (extra: Record<string, string>) =>
    loadAuthServiceFromEnv({ ...base, ...extra }, () => list)!;

  it("lets every college address in, and nobody else, without an allowlist entry", () => {
    const { eligibility } = load({
      AUTH_ALLOWLIST_EXEMPT_DOMAINS: " IIITKottayam.ac.in ",
    });
    expect(eligibility.check("anyone.new@iiitkottayam.ac.in")).toEqual({
      eligible: true,
    });
    expect(eligibility.check("Student@IIITKottayam.AC.IN")).toEqual({
      eligible: true,
    });
    expect(eligibility.check("stranger@gmail.com")).toEqual({
      eligible: false,
      reason: "not_on_allowlist",
    });
    expect(eligibility.check("tester@gmail.com")).toEqual({ eligible: true });
    expect(eligibility.check("x@sub.iiitkottayam.ac.in").eligible).toBe(false);
  });

  it("changes nothing when it is unset", () => {
    const { eligibility } = load({});
    expect(eligibility.check("anyone@iiitkottayam.ac.in")).toEqual({
      eligible: false,
      reason: "not_on_allowlist",
    });
  });

  it.each(["*.ac.in", "iiitkottayam", "a@b.com", ".ac.in", "a b.com"])(
    "refuses to start with the malformed value %s",
    (value) => {
      expect(() => load({ AUTH_ALLOWLIST_EXEMPT_DOMAINS: value })).toThrow(
        /AUTH_ALLOWLIST_EXEMPT_DOMAINS/,
      );
    },
  );
});
