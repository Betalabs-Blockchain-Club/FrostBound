import { describe, expect, it } from "vitest";
import { cleanDetails, cleanMessage } from "./text.js";

const value = (raw: unknown) => {
  const result = cleanMessage(raw);
  return result.ok ? result.value : `ERR:${result.message}`;
};

describe("message cleaning", () => {
  it("keeps ordinary warm words, emoji and accents", () => {
    expect(value("Merry Christmas, Zoë! 🎄 I <3 your cookies")).toBe(
      "Merry Christmas, Zoë! 🎄 I <3 your cookies",
    );
  });

  it("removes markup but not a stray less-than", () => {
    expect(value("hi <script>alert(1)</script> there")).toBe(
      "hi alert(1) there",
    );
    expect(value('<img src=x onerror="a()">hello')).toBe("hello");
    expect(value("2 < 3 and 5 > 4")).toBe("2 < 3 and 5 > 4");
  });

  it("removes control and direction-changing characters", () => {
    expect(value("a\u0000b\u0007c\u202Edef\u200Bg")).toBe("abcdefg");
  });

  it("tidies whitespace and blank lines", () => {
    expect(value("  one  \r\n\r\n\r\n\r\ntwo \n")).toBe("one\n\ntwo");
  });

  it("rejects empty, blank, non-text and over-long messages", () => {
    expect(value("")).toMatch(/ERR:/);
    expect(value("   \n ")).toMatch(/ERR:/);
    expect(value("<b></b>")).toMatch(/ERR:/);
    expect(value(42)).toMatch(/ERR:/);
    expect(value(undefined)).toMatch(/ERR:/);
    expect(value("x".repeat(501))).toMatch(/ERR:/);
    expect(value("x".repeat(500))).toBe("x".repeat(500));
    // Counted in characters, not UTF-16 units.
    expect(value("🎄".repeat(500))).toBe("🎄".repeat(500));
    expect(value("🎄".repeat(501))).toMatch(/ERR:/);
    expect(value("x".repeat(100_000))).toMatch(/ERR:/);
  });

  it("treats report details as optional", () => {
    expect(cleanDetails(undefined)).toBe("");
    expect(cleanDetails("   ")).toBe("");
    expect(cleanDetails("rude <b>words</b>")).toBe("rude words");
    expect(cleanDetails(5)).toBeUndefined();
    expect(cleanDetails("y".repeat(900))?.length).toBe(500);
  });
});
