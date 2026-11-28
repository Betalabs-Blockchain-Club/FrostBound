import { describe, expect, it } from "vitest";
import { AVATAR_IDS, isAllowedAvatarId, validateDisplayName } from "./index.js";

describe("validateDisplayName", () => {
  it("trims and collapses whitespace", () => {
    expect(validateDisplayName("  Snow   Fall ")).toEqual({
      ok: true,
      value: "Snow Fall",
    });
  });

  it.each(["Snowfall", "ice_42", "Ann-Marie", "J.R. Frost", "Åsa", "雪人雪人"])(
    "accepts %s",
    (name) => {
      expect(validateDisplayName(name).ok).toBe(true);
    },
  );

  it.each([
    ["too short", "ab"],
    ["too long", "a".repeat(21)],
    ["markup", "<b>Snow</b>"],
    ["leading symbol", "_snow"],
    ["emoji", "Snow ❄️"],
    ["reserved", "Admin"],
    ["reserved with separators", "F.r.o.s.t.y"],
    ["not a string", 42],
  ])("rejects %s", (_label, name) => {
    expect(validateDisplayName(name).ok).toBe(false);
  });
});

describe("isAllowedAvatarId", () => {
  it("accepts only the published avatar IDs", () => {
    for (const id of AVATAR_IDS) expect(isAllowedAvatarId(id)).toBe(true);
    expect(isAllowedAvatarId("avatar_99")).toBe(false);
    expect(isAllowedAvatarId(undefined)).toBe(false);
  });
});
