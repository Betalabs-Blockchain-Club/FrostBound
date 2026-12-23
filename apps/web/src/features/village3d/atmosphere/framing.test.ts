import { describe, expect, it } from "vitest";
import {
  REFERENCE_DISTANCE,
  villageFraming,
  villageOffset,
} from "./framing.js";

describe("village camera framing", () => {
  it("uses one fixed distance, the same on every screen", () => {
    expect(villageFraming().distance).toBe(REFERENCE_DISTANCE);
    expect(REFERENCE_DISTANCE).toBe(6.2);
  });

  it("holds the reference pitch (27 degrees) at any distance", () => {
    for (const distance of [6.2, 10.5, 40]) {
      const [x, y, z] = villageOffset(distance);
      expect(Math.hypot(x, z, y)).toBeCloseTo(distance, 6);
      expect(Math.atan2(y, Math.hypot(x, z))).toBeCloseTo(
        (27 * Math.PI) / 180,
        6,
      );
    }
  });
});
