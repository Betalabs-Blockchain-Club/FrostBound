import { describe, expect, it } from "vitest";
import {
  easeToward,
  groundNormal,
  isWalking,
  nextRingLevel,
  RING_MOVING,
  RING_STILL,
} from "./playerRing.js";

describe("player ring", () => {
  it("is brighter while walking than at rest, within 0 and 1", () => {
    expect(RING_MOVING).toBe(1);
    expect(RING_STILL).toBeGreaterThan(0);
    expect(RING_STILL).toBeLessThan(RING_MOVING);
  });

  it("brightens fast when walking starts and fades slowly when it stops", () => {
    const up = nextRingLevel(RING_STILL, true, 0.2);
    const down = nextRingLevel(RING_MOVING, false, 0.2);
    expect(up - RING_STILL).toBeGreaterThan(0.3);
    expect(RING_MOVING - down).toBeLessThan(0.3); // slower
    // It settles at rest and at full glow, never beyond.
    let level = RING_STILL;
    for (let i = 0; i < 200; i++) level = nextRingLevel(level, true, 1 / 60);
    expect(level).toBeCloseTo(RING_MOVING, 2);
    for (let i = 0; i < 600; i++) level = nextRingLevel(level, false, 1 / 60);
    expect(level).toBeCloseTo(RING_STILL, 2);
  });

  it("changes the same amount over the same time at any frame rate", () => {
    const at30 = Array.from({ length: 30 }).reduce<number>(
      (level) => easeToward(level, 1, 5, 1 / 30),
      0,
    );
    const at120 = Array.from({ length: 120 }).reduce<number>(
      (level) => easeToward(level, 1, 5, 1 / 120),
      0,
    );
    expect(at30).toBeCloseTo(at120, 6);
  });

  it("tells walking from standing by speed, not by frame", () => {
    expect(isWalking(0.07, 0, 1 / 60)).toBe(true); // 4.2 m/s
    expect(isWalking(0, 0, 1 / 60)).toBe(false);
    expect(isWalking(0.0001, 0, 1 / 60)).toBe(false);
    expect(isWalking(1, 1, 0)).toBe(false);
  });

  it("lies flat on level ground and leans with a slope", () => {
    const [fx, fy, fz] = groundNormal(2, 2, 2, 0.6);
    expect(fx).toBeCloseTo(0, 9);
    expect(fy).toBeCloseTo(1, 9);
    expect(fz).toBeCloseTo(0, 9);
    const [sx, sy] = groundNormal(2, 2.3, 2, 0.6); // rises along +x
    expect(sx).toBeLessThan(0);
    expect(sy).toBeLessThan(1);
    expect(Math.hypot(...groundNormal(2, 2.3, 1.8, 0.6))).toBeCloseTo(1, 6);
  });

  it("ignores a sudden jump or a missing sample", () => {
    expect(groundNormal(2, 9, 2, 0.6)[1]).toBe(1); // a cliff edge
    expect(groundNormal(2, Number.NaN, 2, 0.6)[1]).toBe(1);
  });
});
