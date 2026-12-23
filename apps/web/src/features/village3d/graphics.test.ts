import { describe, expect, it } from "vitest";
import { PROFILES, detectTier } from "./graphics.js";

describe("graphics tiers", () => {
  it("picks low for phones and data savers, medium for modest machines, high otherwise", () => {
    expect(detectTier({ width: 390 })).toBe("low");
    expect(detectTier({ width: 1440, saveData: true })).toBe("low");
    expect(detectTier({ width: 1440, memory: 4 })).toBe("medium");
    expect(detectTier({ width: 1440, cores: 4 })).toBe("medium");
    expect(detectTier({ width: 1440, memory: 16, cores: 12 })).toBe("high");
    expect(detectTier({ width: 1440 })).toBe("high");
  });

  it("only ever lowers cost from high to low", () => {
    const { low, medium, high } = PROFILES;
    expect(low.dpr[1]).toBeLessThanOrEqual(medium.dpr[1]);
    expect(medium.dpr[1]).toBeLessThanOrEqual(high.dpr[1]);
    expect(low.trees).toBeLessThan(medium.trees);
    expect(medium.trees).toBeLessThan(high.trees);
    expect(high.shadows && high.shadowMapSize).toBe(2048);
    expect(low.shadows).toBe(false);
    expect(high.trees).toBe(1);
  });
});
