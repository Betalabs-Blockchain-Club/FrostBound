import { describe, expect, it } from "vitest";
import { canStand, route, type Area } from "./walk.js";

const sofa: Area = { x0: 0, x1: 1.5, z0: -0.5, z1: 0.5 };

describe("walking in the cottage", () => {
  it("joins the rooms through the doorway only", () => {
    const path = route([0, 0], [7, -1], []);
    expect(path.at(-1)![0]).toBeCloseTo(7, 0);
    for (const [x, z] of path) expect(canStand(x, z, [])).toBe(true);
    const crossing = path.find(([x]) => x >= 3.75 && x <= 4.25)!;
    expect(crossing[1]).toBeGreaterThanOrEqual(0.15);
    expect(crossing[1]).toBeLessThanOrEqual(1.35);
    expect(canStand(4, -1.5, [])).toBe(false);
  });

  it("goes round furniture and stops beside it", () => {
    for (const [x, z] of route([-1, 0], [3, 0], [sofa]))
      expect(canStand(x, z, [sofa])).toBe(true);
    const near = route([-1, 0], [0.75, 0], [sofa]).at(-1)!;
    expect(canStand(near[0], near[1], [sofa])).toBe(true);
    expect(Math.hypot(near[0] - 0.75, near[1])).toBeLessThan(1.2);
  });
});
