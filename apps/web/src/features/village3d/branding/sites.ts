import type { Road } from "../townPlan.js";
import type { Point } from "../townPlan.js";

/** The two names, exactly as they are to be read on the signs. */
export const BRAND_CLUB = "BetaLabs Blockchain Club";
export const BRAND_INSTITUTE = "IIIT KOTTAYAM";

export interface GatewaySite {
  x: number;
  z: number;
  /** Half the span between the two posts. */
  half: number;
}
export interface BannerSite {
  x: number;
  z: number;
  /** Facing, as a unit vector on the ground. */
  nx: number;
  nz: number;
  /** Half the width, along the ground, perpendicular to the facing. */
  half: number;
}
export interface StreetBanner {
  /** Where its post stands. */
  x: number;
  z: number;
  /** Unit vector from the post towards the street's middle. */
  across: [number, number];
  /** Unit vector along the street. */
  along: [number, number];
  rank: number;
}

type Open = (x: number, z: number) => boolean;

/**
 * The entrance gateway: over the southern avenue as it leaves the ring street
 * for the square, its posts just outside the strips where villagers stand.
 */
export function gatewaySite(open: Open): GatewaySite {
  const half = 5.7;
  for (const z of [21.5, 19.5, 17, 15]) {
    if (open(-half, z) && open(half, z)) return { x: 0, z, half };
  }
  return { x: 0, z: 21.5, half };
}

/** Distance from a point to the nearest street's edge (negative on one). */
function roadClearance(roads: readonly Road[], x: number, z: number): number {
  let best = Infinity;
  for (const { points, width } of roads)
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(
        0,
        Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2),
      );
      best = Math.min(
        best,
        Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - width / 2,
      );
    }
  return best;
}

/**
 * Banners near the Common Tree, outside the square and facing it: the first
 * two places, going round from the south-west, where both poles and the span
 * between them are open ground, clear of every street.
 */
export function treeBannerSites(
  open: Open,
  roads: readonly Road[] = [],
  avoid: readonly Point[] = [],
): BannerSite[] {
  const sites: BannerSite[] = [];
  // The first is the square's large institute banner, so a little wider.
  for (const [r, deg] of [14, 16.5, 19].flatMap((radius) =>
    [
      225, 135, 180, 270, 90, 315, 45, 200, 160, 250, 110, 290, 70, 340, 20,
      150, 120,
    ].map((d) => [radius, d] as const),
  )) {
    if (sites.length >= 3) break;
    const half = sites.length === 0 ? 3.7 : 3.1;
    const a = (deg * Math.PI) / 180;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [nx, nz] = [-Math.cos(a), -Math.sin(a)];
    // Along the banner, across the way the tree is.
    const [tx, tz] = [-nz, nx];
    const spots = [-1, -0.5, 0, 0.5, 1].map(
      (k) => [x + tx * k * half, z + tz * k * half] as const,
    );
    const clear = spots.every(
      ([px, pz]) => open(px, pz) && roadClearance(roads, px, pz) > 1,
    );
    // Nothing, not even a lantern post, stands in front of the lettering.
    const unblocked = spots.every(([px, pz]) =>
      avoid.every(
        ([ax, az]) => Math.hypot(ax - px - nx * 1.2, az - pz - nz * 1.2) > 2.2,
      ),
    );
    const apart = sites.every((s) => Math.hypot(s.x - x, s.z - z) > 8);
    if (clear && unblocked && apart) sites.push({ x, z, nx, nz, half });
  }
  return sites;
}

/** The street's own direction at a point: the nearest road leg. */
export function streetDirection(
  roads: readonly Road[],
  x: number,
  z: number,
): { along: [number, number]; across: [number, number] } {
  let best = {
    d: Infinity,
    along: [1, 0] as [number, number],
    across: [0, 1] as [number, number],
  };
  for (const { points } of roads)
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const len2 = dx * dx + dz * dz || 1;
      const t = Math.max(
        0,
        Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2),
      );
      const [px, pz] = [a[0] + dx * t, a[1] + dz * t];
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) {
        const length = Math.sqrt(len2);
        const along: [number, number] = [dx / length, dz / length];
        const away: [number, number] = [x - px, z - pz];
        const m = Math.hypot(...away) || 1;
        best = { d, along, across: [-away[0] / m, -away[1] / m] };
      }
    }
  return { along: best.along, across: best.across };
}

export type StreetKind = "institute" | "club";

/**
 * A small banner on every sixth lantern post, in the order the posts light up,
 * so they grow with the village like the lanterns do. Most carry the institute;
 * every third of the others carries the club, which is the rarer of the two.
 */
export function streetBanners(
  posts: readonly { x: number; z: number; rank: number }[],
  roads: readonly Road[],
  every = 6,
): (StreetBanner & { kind: StreetKind })[] {
  const sorted = [...posts].sort((a, b) => a.rank - b.rank);
  const out: (StreetBanner & { kind: StreetKind })[] = [];
  sorted.forEach((p, i) => {
    const institute = i % every === 0;
    const club = i % (every * 3) === every * 3 - every / 2;
    if (!institute && !club) return;
    out.push({
      x: p.x,
      z: p.z,
      rank: p.rank,
      kind: institute ? "institute" : "club",
      ...streetDirection(roads, p.x, p.z),
    });
  });
  return out;
}

export interface FlagPost extends StreetBanner {
  bridge: boolean;
}

/**
 * Small institute flags: on every third lantern post, and on every post at
 * either end of the bridge, wherever they are in the order.
 */
export function flagPosts(
  posts: readonly { x: number; z: number; rank: number }[],
  roads: readonly Road[],
  bridge: { center: Point; length: number },
): FlagPost[] {
  const near = (p: { x: number; z: number }) =>
    Math.hypot(p.x - bridge.center[0], p.z - bridge.center[1]) <
    bridge.length / 2 + 2.5;
  const sorted = [...posts].sort((a, b) => a.rank - b.rank);
  return sorted
    .filter((p, i) => near(p) || i % 3 === 1)
    .map((p) => ({
      x: p.x,
      z: p.z,
      rank: p.rank,
      bridge: near(p),
      ...streetDirection(roads, p.x, p.z),
    }));
}

/**
 * The festival stage: open ground with room for a floor, curtains and a
 * backdrop, off the square and the streets, facing the square. The choir
 * sings at the square's north-west edge, so look near there first.
 */
export function stageSite(
  open: Open,
  roads: readonly Road[],
  avoid: readonly Point[] = [],
  keepClear: readonly Point[] = [],
): {
  x: number;
  z: number;
  nx: number;
  nz: number;
  halfW: number;
  depth: number;
} | null {
  const halfW = 4.2;
  const depth = 4.6;
  const candidates: Point[] = [];
  for (const r of [18, 20, 22, 17, 24, 16])
    for (const deg of [
      215, 225, 205, 235, 195, 245, 185, 255, 175, 165, 155, 145, 135, 125, 115,
      105, 265, 275, 285, 295, 305, 315, 325, 335, 345, 355, 5, 15, 25, 35, 45,
      55, 65, 75, 85, 95,
    ])
      candidates.push([
        Math.cos((deg * Math.PI) / 180) * r,
        Math.sin((deg * Math.PI) / 180) * r,
      ]);
  for (const [x, z] of candidates) {
    const len = Math.hypot(x, z);
    const [nx, nz] = [-x / len, -z / len];
    const [tx, tz] = [-nz, nx];
    const samples: Point[] = [];
    for (const u of [-1, -0.5, 0, 0.5, 1])
      for (const v of [0, 0.5, 1])
        samples.push([
          x + tx * u * halfW - nx * v * depth * 0.5,
          z + tz * u * halfW - nz * v * depth * 0.5,
        ]);
    const clear = samples.every(
      ([px, pz]) => open(px, pz) && roadClearance(roads, px, pz) > 1,
    );
    const free = avoid.every(([ax, az]) =>
      samples.every(([px, pz]) => Math.hypot(ax - px, az - pz) > 0.8),
    );
    // Nothing else is hung in front of the backdrop, within sight of it.
    const seen = keepClear.every(
      ([kx, kz]) => Math.hypot(kx - x, kz - z) > 6.5,
    );
    if (clear && free && seen) return { x, z, nx, nz, halfW, depth };
  }
  return null;
}
