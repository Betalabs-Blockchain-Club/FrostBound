import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NO_INPUT,
  RINK,
  ROUTES,
  nextCheckpoint,
  startSkater,
  stepSkater,
  type SkateInput,
  type Skater,
} from "./skating.js";

const skate = (
  input: Partial<SkateInput>,
  seconds: number,
  from: Skater = startSkater(),
  obstacles: { x: number; z: number }[] = [],
) => {
  let skater = from;
  for (let t = 0; t < seconds; t += 1 / 60)
    skater = stepSkater(skater, { ...NO_INPUT, ...input }, obstacles, 1 / 60);
  return skater;
};

describe("free activities award nothing", () => {
  it("never calls the server or any reward code", () => {
    const folder = new URL("./", import.meta.url);
    for (const file of readdirSync(folder)) {
      // Source files only, not tests or tool folders.
      if (file.includes(".test.") || !/\.(tsx?|css)$/.test(file)) continue;
      const source = readFileSync(new URL(file, folder), "utf8");
      expect(source, file).not.toMatch(
        /\bfetch\(|requestApi|\/v1\/|features\/activities|quests\/|ledger\.|credit\(/,
      );
    }
  });
});

describe("skating", () => {
  it("speeds up, glides, brakes and reverses", () => {
    const moving = skate({ forward: true }, 0.8);
    expect(moving.speed).toBeGreaterThan(2);
    expect(skate({}, 0.5, moving).speed).toBeGreaterThan(1.5);
    expect(skate({ brake: true }, 0.6, moving).speed).toBe(0);
    expect(skate({ back: true }, 1).speed).toBeLessThan(0);
    expect(skate({ left: true }, 0.5).heading).toBeGreaterThan(
      startSkater().heading,
    );
  });

  it("keeps the skater on the ice and out of the cones", () => {
    for (const turn of [{}, { left: true }, { right: true }]) {
      const s = skate({ forward: true, ...turn }, 8);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(RINK.x);
      expect(Math.abs(s.z)).toBeLessThanOrEqual(RINK.z);
    }
    const cone = { x: 1.5, z: 2.6 };
    const bumped = skate({ forward: true }, 1, startSkater(), [cone]);
    expect(
      Math.hypot(bumped.x - cone.x, bumped.z - cone.z),
    ).toBeGreaterThanOrEqual(0.39);
  });

  it("has routes that fit the ice and clear the obstacles", () => {
    for (const route of ROUTES) {
      let index = 0;
      for (const point of route.checkpoints) {
        expect(Math.abs(point.x)).toBeLessThanOrEqual(RINK.x);
        expect(Math.abs(point.z)).toBeLessThanOrEqual(RINK.z);
        for (const o of route.obstacles)
          expect(
            Math.hypot(point.x - o.x, point.z - o.z),
            route.id,
          ).toBeGreaterThan(0.6);
        index = nextCheckpoint(route, index, point);
      }
      expect(index).toBe(route.checkpoints.length);
    }
  });
});
