import { describe, expect, it } from "vitest";
import { pollIntervalMs } from "./pollInterval.js";

describe("pollIntervalMs", () => {
  it("keeps the default when unset or blank", () => {
    expect(pollIntervalMs({}, "X", 10_000)).toBe(10_000);
    expect(pollIntervalMs({ X: "  " }, "X", 10_000)).toBe(10_000);
  });
  it("uses a valid whole number of milliseconds", () => {
    expect(pollIntervalMs({ X: "300000" }, "X", 10_000)).toBe(300_000);
    expect(pollIntervalMs({ X: " 60000 " }, "X", 10_000)).toBe(60_000);
  });
  it("ignores values that are not numbers or are out of range", () => {
    for (const bad of ["abc", "-5", "1.5", "0", "999", "3600001", "1e5"])
      expect(pollIntervalMs({ X: bad }, "X", 10_000)).toBe(10_000);
  });
});
