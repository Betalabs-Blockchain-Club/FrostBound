import { describe, expect, it } from "vitest";
import { JOYSTICK_DEAD_ZONE, readJoystick } from "./joystick.js";

const R = 30;
const length = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);

describe("virtual joystick maths", () => {
  it("reads centred at the middle, inside the dead zone and for bad input", () => {
    expect(readJoystick(0, 0, R)).toEqual({ x: 0, y: 0, thumbX: 0, thumbY: 0 });
    const inside = readJoystick(R * 0.05, 0, R);
    expect(inside.x).toBe(0);
    expect(inside.y).toBe(0);
    // The thumb still follows the finger inside the dead zone.
    expect(inside.thumbX).toBeCloseTo(0.05);
    for (const bad of [
      readJoystick(Number.NaN, 4, R),
      readJoystick(4, Number.POSITIVE_INFINITY, R),
      readJoystick(4, 4, 0),
      readJoystick(4, 4, -3),
    ])
      expect(bad).toEqual({ x: 0, y: 0, thumbX: 0, thumbY: 0 });
  });

  it("has an 8% dead zone and starts smoothly from zero at its edge", () => {
    expect(JOYSTICK_DEAD_ZONE).toBe(0.08);
    expect(readJoystick(R * 0.08, 0, R).x).toBe(0);
    const justOutside = readJoystick(R * 0.09, 0, R).x;
    expect(justOutside).toBeGreaterThan(0);
    expect(justOutside).toBeLessThan(0.02);
  });

  it("gives full strength at the rim and beyond, in the pushed direction", () => {
    expect(readJoystick(R, 0, R).x).toBeCloseTo(1);
    expect(readJoystick(R * 5, 0, R).x).toBeCloseTo(1);
    expect(readJoystick(0, -R * 3, R).y).toBeCloseTo(-1);
    expect(readJoystick(-R, 0, R).x).toBeCloseTo(-1);
  });

  it("clamps to a circle, so a diagonal is never stronger than a straight push", () => {
    for (const [dx, dy] of [
      [R, R],
      [R * 4, R * 4],
      [-R * 2, R * 3],
      [R * 0.6, -R * 0.6],
    ] as const) {
      const reading = readJoystick(dx, dy, R);
      expect(length(reading)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.hypot(reading.thumbX, reading.thumbY)).toBeLessThanOrEqual(
        1 + 1e-9,
      );
    }
    const diagonal = readJoystick(R * 4, R * 4, R);
    expect(length(diagonal)).toBeCloseTo(1);
    expect(diagonal.x).toBeCloseTo(Math.SQRT1_2);
    expect(diagonal.y).toBeCloseTo(Math.SQRT1_2);
  });

  it("scales smoothly with distance", () => {
    const strengths = [0.2, 0.4, 0.6, 0.8, 1].map((share) =>
      length(readJoystick(R * share, 0, R)),
    );
    for (let i = 1; i < strengths.length; i += 1)
      expect(strengths[i]!).toBeGreaterThan(strengths[i - 1]!);
  });
});
