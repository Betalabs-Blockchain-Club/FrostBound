import { describe, expect, it } from "vitest";
import {
  formatPolEquivalent,
  POL_EQUIVALENT_LABEL,
  SNOWFLAKES_PER_POL,
  snowflakesToPol,
} from "./polEquivalent.js";

describe("illustrative POL equivalent", () => {
  it("uses the fixed rate of 100,000 Snowflakes to 1 POL", () => {
    expect(SNOWFLAKES_PER_POL).toBe(100_000);
    expect(snowflakesToPol(100_000)).toBe("1.00000");
    expect(snowflakesToPol(30)).toBe("0.00030");
    expect(formatPolEquivalent(30)).toBe("≈ 0.00030 POL");
  });

  it("is exact at the edges and for large amounts", () => {
    expect(snowflakesToPol(0)).toBe("0.00000");
    expect(snowflakesToPol(1)).toBe("0.00001");
    expect(snowflakesToPol(99_999)).toBe("0.99999");
    expect(snowflakesToPol(100_001)).toBe("1.00001");
    expect(snowflakesToPol(1_234_567)).toBe("12.34567");
    expect(snowflakesToPol(Number.MAX_SAFE_INTEGER)).toBe("90071992547.40991");
  });

  it("rejects amounts that are not whole, non-negative numbers", () => {
    for (const bad of [-1, 0.5, NaN, Infinity])
      expect(() => snowflakesToPol(bad)).toThrow(RangeError);
  });

  it("carries the required disclaimer", () => {
    expect(POL_EQUIVALENT_LABEL).toBe(
      "Illustrative POL equivalent — not actual payment.",
    );
  });
});
