import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy } from "../navigation.js";
import { testTown } from "../testTown.js";
import { layoutInput } from "./input.js";
import { QUOTAS, buildLayout, countAt, instancesAt } from "./layout.js";
import { decorProgress, rankOf, visibleMotifs } from "./progress.js";
import type { CommunityProgress } from "../npc/crowd.js";

const town = testTown();
const open = (x: number, z: number) =>
  canOccupy(new Vector3(x, 0, z), town.nav.bounds, town.nav.obstacles);
const input = layoutInput({
  obstacles: town.nav.obstacles,
  doors: town.doors,
  open,
  groundY: () => 0,
});
const layout = buildLayout(input);

describe("decoration progress", () => {
  const at = (
    stage: 1 | 2 | 3 | 4,
    level: number,
    manual = false,
  ): CommunityProgress => ({
    stage,
    manual,
    communityLevel: level,
    thresholds: [10, 15, 23, 33],
  });

  it("is the stage itself for an administrator's stage or a preview", () => {
    for (const stage of [1, 2, 3, 4] as const) {
      expect(decorProgress(stage, at(stage, 99, true))).toBe(stage);
      expect(decorProgress(stage, null)).toBe(stage);
    }
  });

  it("grows between stages as the community does, without reaching the next", () => {
    expect(decorProgress(2, at(2, 15))).toBe(2);
    const middle = decorProgress(2, at(2, 19));
    expect(middle).toBeGreaterThan(2);
    expect(decorProgress(2, at(2, 22))).toBeGreaterThan(middle);
    expect(decorProgress(2, at(2, 22))).toBeLessThan(3);
    expect(decorProgress(4, at(4, 60))).toBe(4);
    // Before anything is known, the village is dressed as the first stage.
    expect(decorProgress(null, null)).toBe(1);
  });

  it("shows exactly each stage's quota of every category at that stage", () => {
    for (const [name, quota] of Object.entries(QUOTAS))
      for (const stage of [1, 2, 3, 4])
        expect(visibleMotifs(quota, stage), name).toBe(quota[stage - 1]);
    // And more with every step in between.
    const q = QUOTAS.gifts;
    const counts = [1, 1.5, 2, 2.5, 3, 3.5, 4].map((p) => visibleMotifs(q, p));
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(new Set(counts).size).toBe(counts.length);
  });

  it("ranks motifs so the first are the earliest", () => {
    const ranks = Array.from({ length: 40 }, (_, i) =>
      rankOf(i, QUOTAS.stations),
    );
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(ranks[0]).toBe(1);
    expect(ranks[39]).toBe(4);
  });
});

describe("decoration layout", () => {
  it("is the same every time", () => {
    const again = buildLayout(input);
    expect(again.bulbs.length).toBe(layout.bulbs.length);
    expect(again.gifts[7]).toEqual(layout.gifts[7]);
  });

  it("holds far more at each successive stage", () => {
    const [a = 0, b = 0, c = 0, d = 0] = [1, 2, 3, 4].map((p) =>
      instancesAt(layout, p),
    );
    expect(b).toBeGreaterThan(a * 1.8);
    expect(c).toBeGreaterThan(b * 1.8);
    expect(d).toBeGreaterThan(c * 1.5);
    // Grand Celebration is many times richer than Dormant.
    expect(d).toBeGreaterThan(a * 8);
  });

  it("uses every kind of decoration, more of each as the village grows", () => {
    const first = countAt(layout, 1);
    const last = countAt(layout, 4);
    for (const kind of [
      "bulbs",
      "gifts",
      "baubles",
      "wreaths",
      "swags",
      "posts",
      "bells",
      "stars",
      "models",
    ] as const) {
      expect(last[kind], kind).toBeGreaterThan(0);
      expect(last[kind], kind).toBeGreaterThanOrEqual(first[kind]);
    }
    const kinds = new Set(layout.models.map((m) => m.kind));
    for (const kind of ["tree", "snowman", "candy", "arch", "ornament"])
      expect(kinds.has(kind as never), kind).toBe(true);
  });

  it("gives trees of three sizes", () => {
    const heights = new Set(
      layout.models.filter((m) => m.kind === "tree").map((t) => t.height),
    );
    expect(heights.size).toBe(3);
  });

  it("keeps clear of buildings, doors and the square's standing places", () => {
    const rooted = [
      ...layout.gifts.map((g) => ({ x: g.x, z: g.z })),
      ...layout.models
        .filter((m) => m.kind !== "arch")
        .map((m) => ({ x: m.x, z: m.z })),
    ];
    for (const p of rooted) {
      for (const r of input.blocked)
        expect(
          p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1,
          `${p.x},${p.z}`,
        ).toBe(false);
      for (const door of input.doors)
        expect(Math.hypot(p.x - door[0], p.z - door[1])).toBeGreaterThan(2);
    }
    // The crowd's strips round the tree are left alone.
    for (const p of rooted)
      if (!layout.models.some((m) => m.kind === "arch" && m.x === p.x))
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(12);
  });

  it("does not stack two big installations in one place", () => {
    const big = layout.models.filter((m) => m.height >= 3);
    for (const a of big)
      for (const b of big)
        if (a !== b)
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1);
  });

  it("spreads over the whole village, not just the square", () => {
    const standing = [...layout.gifts, ...layout.posts, ...layout.wreaths];
    const sector = (x: number, z: number) =>
      `${Math.sign(Math.round(x / 18))}${Math.sign(Math.round(z / 18))}`;
    const sectors = new Set(standing.map((p) => sector(p.x, p.z)));
    expect(sectors.size).toBeGreaterThanOrEqual(7);
  });

  it("is never taller than the village stage says: nothing appears early", () => {
    for (const list of [
      layout.bulbs,
      layout.gifts,
      layout.posts,
      layout.models,
    ])
      for (const item of list) {
        expect(item.rank).toBeGreaterThanOrEqual(1);
        expect(item.rank).toBeLessThanOrEqual(4.0001);
      }
  });
});

describe("decorations on turned buildings", () => {
  const turned = input.buildings.map((b) => ({ ...b, yaw: b.yaw + 0.55 }));
  const spun = buildLayout({ ...input, buildings: turned });

  /** How far a point is from the nearest wall plane, in the wall's frame. */
  const gap = (x: number, z: number) =>
    Math.min(
      ...turned.map((b) => {
        const [cs, sn] = [Math.cos(b.yaw), Math.sin(b.yaw)];
        const [dx, dz] = [x - b.x, z - b.z];
        const u = dx * cs - dz * sn;
        const v = dx * sn + dz * cs;
        // Only points along the wall count: within its width, beside it.
        const alongX =
          Math.abs(u) <= b.hx + 0.01 ? Math.abs(Math.abs(v) - b.hz) : Infinity;
        const alongZ =
          Math.abs(v) <= b.hz + 0.01 ? Math.abs(Math.abs(u) - b.hx) : Infinity;
        return Math.min(alongX, alongZ);
      }),
    );

  it("hangs wreaths on the wall itself, not on a bounding box", () => {
    expect(spun.wreaths.length).toBeGreaterThan(5);
    for (const w of spun.wreaths) expect(gap(w.x, w.z)).toBeLessThan(0.3);
  });

  it("turns each wreath to face out from its wall", () => {
    for (const w of spun.wreaths) {
      const facing = [Math.sin(w.yaw), Math.cos(w.yaw)] as const;
      const near = turned.find((b) => {
        const [dx, dz] = [w.x - b.x, w.z - b.z];
        return Math.hypot(dx, dz) < Math.hypot(b.hx, b.hz) + 0.5;
      })!;
      const away = (w.x - near.x) * facing[0] + (w.z - near.z) * facing[1];
      expect(away).toBeGreaterThan(0);
    }
  });
});

describe("searchlights", () => {
  it("has four for Festive and eight for Grand Celebration, in the open", () => {
    const sites = layout.searchlights;
    expect(sites.filter((s) => s.rank <= 3).length).toBe(4);
    expect(sites.length).toBe(8);
    for (const s of sites) {
      for (const b of input.buildings)
        expect(Math.hypot(s.x - b.x, s.z - b.z)).toBeGreaterThan(
          Math.max(b.hx, b.hz) + 6,
        );
      expect(s.rank).toBeGreaterThanOrEqual(3);
      expect(s.rank).toBeLessThanOrEqual(4);
    }
  });
});
