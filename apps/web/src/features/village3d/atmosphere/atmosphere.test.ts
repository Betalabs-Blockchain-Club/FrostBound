import { describe, expect, it } from "vitest";
import { snowLayers, windAt } from "./snow.js";
import { daylightAt, keyLightDirection } from "./daylight.js";
import { villageFraming } from "./framing.js";
import { levelForPeriod, weatherAt } from "./weather.js";

describe("day and night", () => {
  it("follows the local clock through the four phases", () => {
    expect([2, 7, 12, 17, 22].map((hour) => daylightAt(hour).phase)).toEqual([
      "night",
      "sunrise",
      "day",
      "sunset",
      "night",
    ]);
  });

  it("lights the streets at dusk and switches them off for the day", () => {
    expect(daylightAt(12).lamps).toBe(0);
    expect(daylightAt(16).lamps).toBe(0);
    expect(daylightAt(17.5).lamps).toBe(1);
    expect(daylightAt(3).lamps).toBe(1);
    expect(daylightAt(8.5).lamps).toBe(0);
  });

  it("changes smoothly, including over midnight", () => {
    for (let minute = 0; minute < 24 * 60; minute++) {
      const a = daylightAt(minute / 60);
      const b = daylightAt((minute + 1) / 60);
      expect(Math.abs(a.keyIntensity - b.keyIntensity)).toBeLessThan(0.05);
      expect(Math.abs(a.lamps - b.lamps)).toBeLessThan(0.05);
      expect(keyLightDirection(minute / 60)[1]).toBeGreaterThan(0.3);
    }
  });
});

describe("snow weather", () => {
  it("varies, with heavy snow only now and then", () => {
    const levels = Array.from({ length: 400 }, (_, i) => levelForPeriod(i));
    const share = (name: string) =>
      levels.filter((level) => level === name).length / levels.length;
    expect(share("light")).toBeGreaterThan(0.35);
    expect(share("moderate")).toBeGreaterThan(0.2);
    expect(share("heavy")).toBeGreaterThan(0.05);
    expect(share("heavy")).toBeLessThan(0.2);
    levels.forEach((level, i) => {
      if (level === "heavy") expect(levels[i + 1]).not.toBe("heavy");
    });
  });

  it("eases between periods without jumps", () => {
    for (let ms = 0; ms < 900_000; ms += 500)
      expect(
        Math.abs(weatherAt(ms + 500).snow - weatherAt(ms).snow),
      ).toBeLessThan(0.05);
  });
});

it("stands at the same distance on every screen", () => {
  expect(villageFraming().distance).toBe(6.2);
});

describe("snowfall", () => {
  it("reaches past the furthest the camera can stand back", () => {
    // The farthest layer spans twice its radius ahead of the lens.
    const furthest = Math.max(...snowLayers(false, false).map((l) => l.radius));
    expect(furthest * 2).toBeGreaterThan(300);
  });

  it("asks much less of a phone, and less again with reduced motion", () => {
    const total = (mobile: boolean, reduced: boolean) =>
      snowLayers(mobile, reduced).reduce((n, layer) => n + layer.count, 0);
    expect(total(false, false)).toBeLessThanOrEqual(13_000);
    expect(total(true, false)).toBeLessThan(total(false, false) / 2);
    expect(total(true, true)).toBeLessThan(total(true, false));
  });

  it("has a wind that swings gently and never jumps", () => {
    for (let time = 0; time < 600; time += 0.5) {
      const [x, z] = windAt(time, 1);
      const [nx, nz] = windAt(time + 0.1, 1);
      expect(Math.hypot(x, z)).toBeLessThan(0.7);
      expect(Math.hypot(nx - x, nz - z)).toBeLessThan(0.02);
      // Always broadly the same way: no reversals.
      expect(x).toBeGreaterThan(0);
    }
  });
});
