// Christmas Village — procedural fresh-snowfall terrain.
//
// The ground under this kit is the open land at the end of Neighborhood
// Pathways' road the week before Christmas: the village green, the field the
// North Pole lane runs into and the edge of the fir wood behind Santa's
// workshop, all under a foot of new snow. The kit builds its streets, lane tiles
// and rink as parts; this program is everything those parts stand on that
// nobody built.
//
// What makes it different from every other land kit on the shared core is that
// the SNOW is the subject, not a paint over somebody else's ground. Snow does
// three things to a landform and every feature below is one of them: it piles up
// where the wind drops it, it lies thin where the wind takes it away, and it
// freezes the water under it into a flat pale floor. So the kit-wide `snow` knob
// the brief asks every part to carry is a geometry knob here too — it grows the
// drifts, fills the brook bed and decides how much frozen ground shows through.
//
// FIVE FEATURES, painted in this order (paint is last-wins):
//
//   thin-snow       no height of its own: where the wind has scoured the cover
//                   on raised, exposed ground, dead grass and needle litter show
//                   through in patches. Grows as the snow knob falls.
//   fir-knoll       low gated rises at the edge of the fir wood, pocked with the
//                   soft blue-shadow tree wells snow leaves under every fir.
//   snow-drift      long wind-built ridges, a gentle windward ramp and a short
//                   steep lee with the blue shadow under its lip, crossing the
//                   block on one wind bearing.
//   sledging-hill   THE signature: a rounded placed hill with a short steep back
//                   and a long run-out, and the packed sledge runs fanning down
//                   that run-out — the thing every kid in the street is heading
//                   for.
//   frozen-brook    a meandering flat-floored brook frozen to a pale blue ice
//                   ribbon between shadowed snow banks, crossing the drifts at
//                   about 80 degrees so the two never read as parallel stripes.
//
// Plus the village square: the `pad` knob levels a whole number of the kit's
// 4 m modules in the middle and paints it trodden, which is where the workshop,
// the village tree and the market stalls go.
//
// REVISED 2026-11-24 (kit judge), three defects no knob setting avoided:
//   - the island outline and its side stepped in 2 m notches at span 3, because
//     the core keeps whole quads. The island is now cut by this module along a
//     smooth polar outline and its side drops straight from it (THE RIM).
//   - `flatten` levelled the landforms but not their paint, so brook ice, drift
//     lee shadow and sledge runs printed flat across the clearing. Paint is now
//     this module's, gated on how much of each landform the clearing and the
//     pads left standing (THE PAINT).
//   - the core's island base plate clamped the ground to the field - 2.1 m, so
//     no clearing or pad could cut a level shelf deeper. The plate is off; the
//     slab is hung below the lower of the field and the finished ground.
//   Heights are unchanged, so the measurements below still hold.
//
// Everything between the core markers is shared with every other kit's terrain
// and must not be edited here: it is vendored by tools/terrain-sync.mjs and its
// sha256 is checked by bin/terrain-check.mjs.
//
// MEASURED, on the default block (chunk 5,1 at span 2, edges tile, every knob
// at default), as metres of relief above the shared field over the inner
// 8..120 m. Median 0.22: landforms standing in open snow, not a raised plateau.
//
//   min -1.97   p05 -1.56   p50 0.22   p95 2.26   max 4.91
//
// span 1: p50 0.27. snow 0: p50 0.10 (shallow drifts, full-depth brook).
// snow 1: p50 0.28.
//
// Each feature's share of the block (relief moved by more than 0.1 m with only
// that feature on and the square off):
//
//   sledging-hill 10.9%   fir-knoll 35.6%   snow-drift 25.5%   frozen-brook 11.1%
//
// Top-face colour shares at defaults: fresh snow 73%, shadowed snow 11%,
// trodden 8% (square + sledge runs), ice 7%, rock 0.2%, ground 0% — the
// ground only opens up as the snow knob drops (2.9% at 0.3, 13% at 0).

import * as THREE from 'three';

/* === TERRAIN CORE v1 === (canonical copy; tools/terrain-sync.mjs vendors this
 * block verbatim into every kit's terrain module, and bin/terrain-check.mjs
 * refuses a build where any copy has drifted.)
 *
 * WHY A SHARED CORE AT ALL.
 *
 * A terrain generator per kit is easy. Terrain generators that JOIN are not,
 * and the joining cannot be bolted on later: it is a property of how every
 * generator computes its heights, so it has to be true of the first one.
 *
 * The contract is three fixed numbers and one rule.
 *
 *   CHUNK = 64 m.  One chunk is one square of world. 64 divides evenly by every
 *     kit module in the catalogue (4 m for NYC / Space Base / Retro Cars /
 *     Little Tokyo / Steampunk Farm / Coral Reef, 2 m for Medieval, 1 m for the
 *     farm kits), so a grid kit's floor tiles land exactly on chunk edges
 *     instead of half a tile over the seam. It is also about one kit diorama
 *     wide, which is what COMPOSE.md already asks for.
 *
 *   SKIRT = 4 m.  The band inside each edge where a kit's own character has to
 *     fade out. At the boundary itself the kit contributes exactly nothing.
 *
 *   res in {1, 2, 4} m.  Vertex pitch. Two chunks may only be joined at equal
 *     res: differing pitch means differing vertex counts along the seam, and no
 *     height rule can close that gap. The check tool tests every res and the
 *     assembler refuses a mismatch rather than emitting a crack.
 *
 * THE RULE: every generator's height is `baseHeight(worldX, worldZ, seed)` plus
 * its own displacement multiplied by a weight that is 0 on the boundary. So two
 * chunks from two different kits, placed side by side, agree vertex for vertex
 * along the seam, because both are evaluating the SAME pure function at the
 * same world coordinates. There is no registry, no neighbour handshake and no
 * runtime negotiation: joinability is a consequence of arithmetic.
 *
 * A consequence worth knowing: baseHeight already says where ocean is and where
 * land is, so a reef chunk is only placeable where the base is below zero. The
 * shared field sorts underwater kits from land kits instead of needing a rule.
 *
 * NO THREE.JS IN HERE. The core is pure arithmetic over plain arrays, so it can
 * be imported and diffed by a node test with no renderer, and so the kit module
 * above it owns every three.js decision. It also uses only +, -, *, /, floor
 * and sqrt: no sin, cos or pow, whose last bits are implementation-defined and
 * would let node and the browser disagree about a seam.
 */

export const TERRAIN_CORE_VERSION = 1;
export const CHUNK = 64;         // metres, square
export const SKIRT = 4;          // metres, taper band at each edge
/* Vertex pitches, finest first. 0.5 m exists for a SMALL block: a 64 m chunk at
 * half-metre pitch is the same 32k triangles a 256 m block spends at 2 m, so the
 * detail a buyer can have is a budget they spend on either size or sharpness. */
export const RESOLUTIONS = [0.5, 1, 2, 4];

/* ------------------------------------------------------------------ math */

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Integer hash -> [0,1). Math.imul keeps this exact in 32-bit across engines. */
function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, smoothstep-interpolated. Pure function of world position. */
function vnoise(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = smooth(x - x0), fz = smooth(z - z0);
  const a = hash2(x0, z0, seed), b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed), d = hash2(x0 + 1, z0 + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

/** Fractal sum of value noise, SPREAD to fill [0,1].
 *
 *  The spread is not cosmetic. A plain octave sum piles up around its own mean —
 *  measured here, 3 octaves put 90% of all values between 0.27 and 0.73 — so
 *  every threshold written against it means something far narrower than it
 *  looks, and a feature gated at "> 0.62" fires nearly everywhere instead of on
 *  the crests. That produced a first reef whose outcrops, cracks and channels
 *  all came out as one flat blanket 2 m above the seabed.
 *
 *  Summing octaves of independent noise shrinks the deviation by
 *  sqrt(sum of amp^2) / sum of amp, so dividing it back out gives the same
 *  spread at any octave count and lets callers treat 0.5 as the true middle. */
function fbm(x, z, seed, octaves = 3) {
  let sum = 0, amp = 1, norm = 0, sq = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += vnoise(x * f, z * f, (seed | 0) + i * 7919) * amp;
    norm += amp;
    sq += amp * amp;
    amp *= 0.5;
    f *= 2;
  }
  const gain = 1.3 * norm / Math.sqrt(sq);   // 1.3 puts one octave's p05/p95 on 0.05/0.95
  return clamp((sum / norm - 0.5) * gain + 0.5, 0, 1);
}

/** Value noise WITH its analytic derivative: [n, dn/dx, dn/dz].
 *
 *  Needed by erode(). The smoothstep weights are polynomials, so their
 *  derivatives are exact and cheap — no finite differences, which would be both
 *  slower and only approximately right at the lattice lines. */
function vnoiseD(x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const tx = x - x0, tz = z - z0;
  const ux = smooth(tx), uz = smooth(tz);
  const dux = 6 * tx * (1 - tx), duz = 6 * tz * (1 - tz);   // d/dt of 3t^2-2t^3
  const a = hash2(x0, z0, seed), b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed), d = hash2(x0 + 1, z0 + 1, seed);
  const k1 = b - a, k2 = c - a, k3 = a - b - c + d;
  return [a + k1 * ux + k2 * uz + k3 * ux * uz,
          dux * (k1 + k3 * uz),
          duz * (k2 + k3 * ux)];
}

/** EROSION-SHAPED noise: fbm whose octaves are damped by the slope accumulated
 *  so far, so detail dies on steep faces and survives in the flats.
 *
 *  Real hydraulic erosion is a grid simulation, and a grid simulation cannot be
 *  a pure function of (x, z) — which every height in this core has to be, or
 *  heightAt() stops working at arbitrary points and the join contract loses the
 *  one property it rests on. This is the standard analytic stand-in: dividing
 *  each octave by 1 + |accumulated gradient|^2 carves smooth valleys and leaves
 *  sharp crests, which is what erosion looks like from a distance and is free.
 *
 *  The paper that prompted it (arXiv:2608.05248) lists erosion beside peaks,
 *  dunes and terraces as a geomorphic operator over noise, which is exactly the
 *  shape this takes. */
export function erode(x, z, seed, octaves = 5) {
  let sum = 0, amp = 1, norm = 0, f = 1, dx = 0, dz = 0;
  for (let i = 0; i < octaves; i++) {
    const [n, nx, nz] = vnoiseD(x * f, z * f, (seed | 0) + i * 6151);
    dx += nx * f;
    dz += nz * f;
    sum += (amp * n) / (1 + 0.7 * (dx * dx + dz * dz));
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  /* SPREAD, for the same reason fbm is spread: the damping drags everything
   * down, so raw output sits around 0.33 with 90% of it between 0.15 and 0.54.
   * A caller writing "> 0.6 is a ridge" against that would be describing the top
   * 2% of the terrain rather than its crests. Measured across 3 to 6 octaves the
   * centre moves 0.357 to 0.324 and the gain 2.11 to 2.35, so one pair of
   * constants is honest across the useful range. */
  return clamp((sum / norm - 0.335) * 2.25 + 0.5, 0, 1);
}

/** Ridged noise: the |1 - 2n| fold that turns smooth hills into crests and
 *  gullies. Kits use it for rock formations and channel walls. */
function ridge(x, z, seed, octaves = 3) {
  const n = fbm(x, z, seed, octaves);
  const r = 1 - Math.abs(1 - 2 * n);
  return r * r;
}

/* ------------------------------------------------------- the shared field */

/** THE contract. Elevation of the world at (x, z) in metres, relative to sea
 *  level at y = 0. Every kit's terrain equals this exactly on its boundary.
 *
 *  Two scales only, deliberately: continent-scale masses that decide land from
 *  ocean, plus broad relief so a seam is never a dead-flat line. Everything
 *  finer is the kit's job, and the kit's job stops at the skirt.
 *
 *  Amplitudes are chosen so a chunk-sized window spans a workable 8-14 m of
 *  relief: enough that a seam is never a dead-flat line, little enough that a
 *  kit's own features are still the thing you look at. */
export function baseHeight(x, z, seed = 1) {
  const continent = fbm(x / 380, z / 380, seed, 4);
  const relief = fbm(x / 88, z / 88, (seed | 0) + 7717, 3);
  return (continent - 0.5) * 46 + (relief - 0.5) * 7;
}

/* ============================================================== RIVERS ==
 *
 * A river is a PROGRAM, not a blue stripe.
 *
 * The first stream here was a noise contour: wherever a warped fbm crossed 0.5,
 * cut a groove and paint it blue. That has two defects you cannot patch. It runs
 * uphill as happily as down, because a contour of noise knows nothing about
 * elevation; and its "water" was a colour on the sloping faceted bed, so it read
 * as a jagged blue sawtooth catching the light at a different angle on every
 * facet.
 *
 * This traces an actual watercourse. Sources sit on a coarse world lattice,
 * every one of them somewhere the shared field is above sea level, and each is
 * walked DOWNHILL along the gradient of baseHeight with a meander term added,
 * until it reaches the sea or runs out of steps. What comes back is a polyline
 * with an elevation that decreases monotonically, which gives three things a
 * contour cannot:
 *
 *   - the channel always descends, so the water in it is going somewhere;
 *   - it WIDENS and DEEPENS downstream, because a river gathers;
 *   - the water surface is the traced elevation, so it is level across the
 *     channel and falling along it, which is what water looks like.
 *
 * It is a pure function of the world seed, and the lattice is in WORLD
 * coordinates, so two neighbouring blocks trace the same river and it crosses
 * the seam instead of stopping at it.
 */

const RIVER_CELL = 380;      // metres between potential sources
const RIVER_STEP = 7;        // metres per traced step
const RIVER_MAX = 260;       // steps before a course gives up
const _riverCache = new Map();

/** Gradient of the shared field, by central difference. */
function baseGrad(x, z, seed, e = 6) {
  return [(baseHeight(x + e, z, seed) - baseHeight(x - e, z, seed)) / (2 * e),
          (baseHeight(x, z + e, seed) - baseHeight(x, z - e, seed)) / (2 * e)];
}

/** Every river course whose lattice cell touches the given world rectangle. */
function riverCourses(seed, x0, z0, x1, z1) {
  const c0 = Math.floor(x0 / RIVER_CELL) - 2, c1 = Math.floor(x1 / RIVER_CELL) + 2;
  const d0 = Math.floor(z0 / RIVER_CELL) - 2, d1 = Math.floor(z1 / RIVER_CELL) + 2;
  const out = [];
  for (let d = d0; d <= d1; d++) {
    for (let c = c0; c <= c1; c++) {
      const key = `${seed}:${c}:${d}`;
      let course = _riverCache.get(key);
      if (course === undefined) {
        course = traceRiver(seed, c, d);
        _riverCache.set(key, course);
      }
      if (course) out.push(course);
    }
  }
  return out;
}

/** Walk one source downhill. Returns null when the cell has no river in it. */
function traceRiver(seed, c, d) {
  let x = (c + 0.15 + 0.7 * hash2(c, d, seed + 61)) * RIVER_CELL;
  let z = (d + 0.15 + 0.7 * hash2(c, d, seed + 62)) * RIVER_CELL;
  /* CLIMB TO A SOURCE FIRST. Dropped straight onto the lattice point, a course
   * starts wherever that point happens to sit — which is usually most of the way
   * down already, so it reaches the sea in thirty steps and the whole river is
   * 90 m long with a 6 m drop. Walking UP the gradient first finds the local
   * high ground that a real catchment drains from, and the course that follows
   * is long because it has the whole hillside to come down. */
  for (let i = 0; i < 60; i++) {
    const [gx, gz] = baseGrad(x, z, seed);
    const len = Math.sqrt(gx * gx + gz * gz);
    if (len < 0.004) break;                    // a summit, or flat: stop climbing
    x += (gx / len) * RIVER_STEP;
    z += (gz / len) * RIVER_STEP;
  }
  // A river starts in high ground. Below this the catchment is a coastal flat,
  // and tracing it produces a puddle that wanders the shoreline.
  if (baseHeight(x, z, seed) < 8) return null;
  const pts = [];
  let stalled = 0, bestY = Infinity;
  for (let i = 0; i < RIVER_MAX; i++) {
    const y = baseHeight(x, z, seed);
    pts.push([x, z, y]);
    if (y < -1.5) break;                       // reached the sea
    /* A course that stops descending is going round a basin, not flowing. Left
     * unguarded it spends its whole step budget circling: measured, one course
     * walked 1,820 m of steps inside a 44 m box. */
    if (y < bestY - 0.05) { bestY = y; stalled = 0; } else if (++stalled > 12) break;
    const [gx, gz] = baseGrad(x, z, seed);
    const len = Math.sqrt(gx * gx + gz * gz);
    /* No fall line, no river. Water does not flow across flat ground, it pools,
     * and a course that keeps walking anyway is steered entirely by its meander
     * term — which is a constant turn, so it goes round in a circle. Measured
     * with the meander at +-40 degrees: courses spending 28 steps inside a 9 m
     * box. Ending the course here is both cheaper and more truthful. */
    if (len < 0.004) break;
    const fx = -gx / len, fz = -gz / len;
    /* And the meander stays small enough that the fall line always wins. At
     * +-17 degrees the course is sinuous; past about 30 it starts to spiral on
     * any ground gentle enough to let it. */
    const m = (fbm(x / 90, z / 90, seed + 811, 2) - 0.5) * 0.6;
    /* A ROTATION of the fall line, so the course bends without ever turning back
     * uphill. Written in place as `dx += -dz*m; dz += dx*m` it is not a rotation
     * at all: the second line reads the dx the first line just changed, which
     * compounds the turn every step and spirals the river. */
    let dx = fx - fz * m, dz = fz + fx * m;
    const dl = Math.sqrt(dx * dx + dz * dz) || 1;
    x += (dx / dl) * RIVER_STEP;
    z += (dz / dl) * RIVER_STEP;
  }
  if (pts.length < 8) return null;
  /* Elevation is forced MONOTONIC. The traced ground can rise slightly through a
   * meander or a noise bump, and water that climbs even 20 cm ruins the whole
   * illusion, so the surface only ever falls. */
  let run = pts[0][2];
  for (const p of pts) { run = Math.min(run, p[2]); p[2] = run; }
  return pts;
}

/** Distance from a point to ONE segment of a course, plus how far down the
 *  course that is. Null when the point is out of reach of this segment. */
function segNear(pts, i, x, z, reach) {
  const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
  const vx = bx - ax, vz = bz - az;
  const vv = vx * vx + vz * vz;
  let t = vv > 0 ? ((x - ax) * vx + (z - az) * vz) / vv : 0;
  t = clamp(t, 0, 1);
  const px = ax + vx * t, pz = az + vz * t;
  const dd = (x - px) * (x - px) + (z - pz) * (z - pz);
  if (dd > reach * reach) return null;
  return { d2: dd, i, t, px, pz, y: lerp(pts[i][2], pts[i + 1][2], t), frac: (i + t) / (pts.length - 1) };
}

/**
 * The river system over one block. Hand the result to buildChunk:
 *
 *   const river = makeRiver({ seed, x0, z0, x1, z1, width: 6, depth: 2.6 });
 *   features: [{ name: 'river', height: river.carve }]
 *   water: { levelAt: river.levelAt, color: [...] }
 *
 * `width` and `depth` are the values at the MOUTH; upstream is narrower and
 * shallower in proportion, because that is the one thing everybody notices when
 * it is missing.
 */
export function makeRiver(o = {}) {
  const seed = (o.seed ?? 1) | 0;
  const wMax = o.width ?? 6;
  const dMax = o.depth ?? 2.6;
  const bank = o.bank ?? 3.5;                   // metres of graded bank each side
  /* Reach is a HALF width plus the bank, not a full width plus the bank. Using
   * the full width made the wetted area about 30 m across for a 7 m river,
   * because everything lower than the water line within reach of the course
   * counts as wet. */
  const reach = wMax / 2 + bank + 1;
  /* Keep only the courses that actually reach this block, and only the biggest
   * couple of those. Every traced course within two lattice cells used to be
   * carved, which put thirteen of them through one 128 m block: the water came
   * out as a braided marsh rather than a river, because that is what thirteen
   * overlapping channels at slightly different levels look like. A landscape
   * gets one river and maybe a tributary. */
  const x0 = o.x0 ?? -1e4, z0 = o.z0 ?? -1e4, x1 = o.x1 ?? 1e4, z1 = o.z1 ?? 1e4;
  const near = riverCourses(seed, x0, z0, x1, z1).filter((pts) => {
    for (const [px, pz] of pts) {
      if (px > x0 - reach && px < x1 + reach && pz > z0 - reach && pz < z1 + reach) return true;
    }
    return false;
  });
  near.sort((a, b) => b.length - a.length);
  const courses = near.slice(0, o.maxCourses ?? 2);

  /* A SPATIAL INDEX over the segments, because the naive version is unusable:
   * every height sample would test every segment of every course, which at 16
   * courses of 260 points against a 128 m block at 1 m pitch is about 65 million
   * segment tests for one build. Bucketed by cell, a sample tests the handful of
   * segments that could possibly be within reach. */
  const CELL = 24;
  const grid = new Map();
  const put = (cx2, cz2, seg) => {
    const k = cx2 + ',' + cz2;
    const a = grid.get(k);
    if (a) a.push(seg); else grid.set(k, [seg]);
  };
  for (const pts of courses) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const x0s = Math.min(pts[i][0], pts[i + 1][0]) - reach;
      const x1s = Math.max(pts[i][0], pts[i + 1][0]) + reach;
      const z0s = Math.min(pts[i][1], pts[i + 1][1]) - reach;
      const z1s = Math.max(pts[i][1], pts[i + 1][1]) + reach;
      for (let cz2 = Math.floor(z0s / CELL); cz2 <= Math.floor(z1s / CELL); cz2++) {
        for (let cx2 = Math.floor(x0s / CELL); cx2 <= Math.floor(x1s / CELL); cx2++) {
          put(cx2, cz2, [pts, i]);
        }
      }
    }
  }

  /** The nearest course at this point, or null. */
  function at(x, z) {
    const segs = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
    if (!segs) return null;
    let best = null;
    for (const [pts, i] of segs) {
      const n = segNear(pts, i, x, z, reach);
      if (n && (!best || n.d2 < best.d2)) best = n;
    }
    return best;
  }

  /** Height displacement: the cut. Negative inside the channel, tapering up
   *  through the bank to nothing. */
  function carve(x, z) {
    const n = at(x, z);
    if (!n) return 0;
    // Downstream growth: a quarter of full at the source, full at the mouth.
    const grow = 0.25 + 0.75 * n.frac;
    const half = wMax * grow / 2;
    const dist = Math.sqrt(n.d2);
    if (dist > half + bank) return 0;
    const t = dist <= half ? 1 : 1 - (dist - half) / bank;
    return -smooth(clamp(t, 0, 1)) * dMax * grow;
  }

  /* The water line is measured on the COURSE, at the nearest point on it, which
   * is what makes the surface flat across the channel however lumpy the bed is.
   *
   * And it is measured from the surface the kit actually built, not from the
   * bare shared field. The channel is cut as a displacement on top of whatever
   * else the kit raised there, so a hillock lifts the bed with it; measuring the
   * water from the bare field then leaves the river running dry across every
   * rise. Measured: 6 wet quads in a whole 128 m block that should have had
   * about 600. `surfaceAt` is the kit's dry terrain height. */
  const surf = typeof o.surfaceAt === 'function' ? o.surfaceAt : null;
  function levelAt(x, z) {
    const n = at(x, z);
    if (!n) return -1e6;                        // never wet
    const grow = 0.25 + 0.75 * n.frac;
    const bed = surf ? surf(n.px, n.pz) : n.y;
    return bed - dMax * grow * 0.45;            // below the bank lip, above the bed
  }

  return { carve, levelAt, courses, count: courses.length };
}

/** 0 on the block boundary, 1 once you are SKIRT metres inside it. `w` is the
 *  block's width in metres: one chunk, or several when `span` is up. Only the
 *  OUTER edge of a block is a seam with anybody; the chunk lines inside it are
 *  not boundaries at all, because one continuous height function crosses them. */
function skirtWeight(lx, lz, w) {
  const d = Math.min(lx, lz, w - lx, w - lz);
  return smooth(clamp(d / SKIRT, 0, 1));
}

/** Island rim mask: 1 in the middle, 0 outside an irregular noise-warped
 *  outline. This is what makes the store presentation a floating island rather
 *  than a square of ground, and it is a KNOB (edges: 'island'), not a separate
 *  program: the same features, palette and pads run underneath either edge. */
function islandMask(lx, lz, seed, w) {
  // Sampled in a normalised 64 m space, so the silhouette keeps the same shape
  // at any block size instead of a 128 m island growing twice the wobble.
  const u = lx * CHUNK / w, v = lz * CHUNK / w;
  const dx = u - CHUNK / 2, dz = v - CHUNK / 2;
  const r = Math.sqrt(dx * dx + dz * dz) / (CHUNK / 2);
  const wob = fbm(u / 17, v / 17, (seed | 0) + 4241, 3);
  const rim = 0.48 + wob * 0.34;          // 0.48..0.82 of the half-width
  return clamp((rim - r) / 0.09, 0, 1);
}

/** 1 inside a pad rect, ramping to 0 `blend` metres outside it. */
function padWeight(wx, wz, p, blend) {
  const dx = Math.abs(wx - p.x) - p.w / 2;
  const dz = Math.abs(wz - p.z) - p.d / 2;
  const d = Math.max(dx, dz);
  if (d <= 0) return 1;
  if (d >= blend) return 0;
  return smooth(1 - d / blend);
}

/* ------------------------------------------------------------- the build */

/**
 * Build one chunk.
 *
 *   buildChunk({
 *     cx, cz,          // chunk coordinates in the world grid (integers)
 *     seed,            // world seed; chunks only join if they share it
 *     res,             // 1 | 2 | 4 metres per quad
 *     edges,           // 'tile' (joins) | 'island' (floats, store presentation)
 *     features,        // [{ name, height(x,z,ctx), paint(x,z,h,ny,ctx) }]
 *     bands,           // [{ upTo, color:[r,g,b] }] ascending, last is catch-all
 *     cliff,           // [r,g,b] used where the face is steeper than cliffAngle
 *     cliffAngle,      // degrees from horizontal
 *     pads,            // [{ x, z, w, d, y? }] flattened buildable areas
 *     padBlend,        // metres of ramp around each pad
 *     skirtDepth,      // island only: how far the sides fall before stopping
 *   })
 *
 * Returns plain arrays plus the query functions a composer needs. Nothing here
 * knows what a Mesh is.
 */
export function buildChunk(o = {}) {
  const cx = o.cx | 0, cz = o.cz | 0;
  const seed = (o.seed ?? 1) | 0;
  let res = o.res ?? 2;
  if (!RESOLUTIONS.includes(res)) {
    throw new Error(`terrain: res must be one of ${RESOLUTIONS.join(', ')}, got ${res}`);
  }
  const edges = o.edges === 'island' ? 'island' : 'tile';
  /* SPAN: how many chunks across this block is. The join contract is unchanged,
   * because a block's outer edge still falls on chunk lines and still equals
   * baseHeight() there — so a 1-chunk block and a 2-chunk block join each other
   * as happily as two singles. The chunk lines INSIDE a block are not seams at
   * all: one continuous height function crosses them, with no taper. */
  const span = clamp(Math.round(o.span ?? 1), 1, 4);
  const W = CHUNK * span;                      // block width in metres
  /* Size and detail MULTIPLY, so the two knobs together decide the triangle
   * count and either one alone looks harmless. A 256 m block at 1 m pitch is
   * 131,072 triangles, four times the store's ceiling. The block is capped at
   * 128 quads a side and the pitch coarsens to hold it, which is what a buyer
   * dragging the size slider expects anyway: more ground, not more detail. */
  const MAX_QUADS = 128;
  const features = o.features ?? [];
  const bands = (o.bands ?? [{ upTo: Infinity, color: [0.5, 0.5, 0.5] }]).slice()
    .sort((a, b) => a.upTo - b.upTo);
  const cliff = o.cliff ?? null;
  const cliffCos = Math.cos(((o.cliffAngle ?? 38) * Math.PI) / 180);
  const padBlend = o.padBlend ?? 3;
  const skirtDepth = o.skirtDepth ?? 3.5;

  /* Coarsen to the next pitch ON THE LADDER, never to an arbitrary number. The
   * first version divided W by the cap, which handed a 192 m block a pitch of
   * 1.5 m: not a value any other block can be built at, so nothing could join
   * it. Joins need both sides on the same rung. */
  while (W / res > MAX_QUADS) {
    const next = RESOLUTIONS.filter((r) => r > res).sort((a, b) => a - b)[0];
    if (!next) break;
    res = next;
  }

  const ox = cx * CHUNK, oz = cz * CHUNK;
  const ctx = { CHUNK, SKIRT, seed, cx, cz, ox, oz, res, hash2, vnoise, vnoiseD, fbm, ridge, erode, baseHeight, clamp, smooth, lerp };

  /* Pads are resolved once, here, because a pad whose height depended on where
   * you sampled it would not be flat. An explicit y wins; otherwise the pad
   * takes the untouched terrain height at its centre, snapped to 25 cm so a
   * building sits on a round number. */
  const pads = (o.pads ?? []).map((p) => {
    const pad = { x: p.x, z: p.z, w: p.w, d: p.d, y: p.y };
    if (edges === 'tile') {
      // A pad that reached the boundary would flatten the seam and break the
      // join for every neighbour. Refuse loudly rather than ship a bad edge.
      const lx = pad.x - ox, lz = pad.z - oz;
      const near = Math.min(lx - pad.w / 2, lz - pad.d / 2, W - (lx + pad.w / 2), W - (lz + pad.d / 2));
      if (near - padBlend < SKIRT) {
        throw new Error(`terrain: pad at (${p.x}, ${p.z}) reaches inside the ${SKIRT}m skirt; move it or shrink it`);
      }
    }
    return pad;
  });

  /** Height with features but WITHOUT pads: what a pad's own level is read from.
   *
   *  `shape` runs after the features and sees the ACCUMULATED height, which is
   *  what terracing needs: snapping relief to a kit's step height is a statement
   *  about the total, not a displacement you can add. It is blended by the same
   *  skirt weight, so it cannot disturb the seam either. */
  /* FLATTEN clears a LEVEL AREA IN THE MIDDLE, for a town to stand on.
   *
   * Not a global level. Levelling the whole block gives you a plain, and a plain
   * is not what a scene needs: what it needs is somewhere buildable with real
   * landscape around it, so the village sits in a valley floor or on a shelf
   * rather than on a table (owner, 2026-08-11).
   *
   * The knob is the SIZE of that clearing, as a fraction of the block's
   * half-width, with a soft rim so the ground rises out of it instead of
   * stepping. It reaches the shared field's own slope, not just the kit's
   * features: that slope runs 8 to 14 m across a block and is most of what makes
   * ground unbuildable, so a clearing that skipped it would still be a hillside.
   *
   * THE EDGES ARE NEVER TOUCHED, twice over. The clearing plus its rim is capped
   * so it cannot reach within SKIRT of the boundary, and the pull is multiplied
   * by the skirt weight anyway, which is zero there. A block with a town levelled
   * into it still meets its neighbours on the shared field exactly, which
   * bin/terrain-check.mjs keeps proving at delta 0.
   */
  const erosion = clamp(o.erosion ?? 0, 0, 1);
  const erosionDepth = o.erosionDepth ?? 3.2;      // metres at full strength
  const erosionScale = o.erosionScale ?? 34;       // metres per cycle of the coarsest octave
  const flatten = clamp(o.flatten ?? 0, 0, 1);
  const FEATHER = 0.22;                       // rim width, in the same fraction units
  // Cap so the clearing plus its rim stays clear of the skirt band.
  const flatMax = Math.max(0, (W / 2 - SKIRT - 2) / (W / 2)) - FEATHER;
  const flatR = Math.min(flatten * 0.95, flatMax);
  const fcx = ox + W / 2, fcz = oz + W / 2;

  /** 1 inside the clearing, 0 outside its rim. */
  function flatMask(wx, wz) {
    if (flatR <= 0) return 0;
    const dx = (wx - fcx) / (W / 2), dz = (wz - fcz) / (W / 2);
    const r = Math.sqrt(dx * dx + dz * dz);
    return smooth(clamp((flatR + FEATHER - r) / FEATHER, 0, 1));
  }

  /** The surface BEFORE the clearing is cut into it. Separated because the
   *  clearing's own level is read off it: a level derived from a height that
   *  already includes the clearing would chase itself. */
  function preFlat(wx, wz) {
    const base = baseHeight(wx, wz, seed);
    const w = edges === 'tile' ? skirtWeight(wx - ox, wz - oz, W) : 1;
    if (w <= 0) return base;
    let h = base;
    for (const f of features) if (f.height) h += w * f.height(wx, wz, ctx);
    if (o.shape) h = lerp(h, o.shape(h, wx, wz, ctx), w);
    /* EROSION, applied after the kit has built its landforms, because erosion
     * acts on what is there rather than being one more thing that is there.
     * Symmetric about the operator's midpoint, so crests go up and valleys go
     * down rather than the whole block sinking. It does not come out exactly
     * balanced — measured on one chunk, full strength moves the median relief to
     * about -1m — because the operator's own median sits near 0.46 rather than
     * 0.5 and varies by region. That residue is erosion removing material, which
     * is what it is for, and a metre at full strength is small against the 8-14m
     * a block spans.
     * Multiplied by the skirt weight like everything else, so an eroded block
     * still meets its neighbours on the shared field exactly. */
    if (erosion > 0) h += w * erosion * erosionDepth * (erode(wx / erosionScale, wz / erosionScale, seed + 4457, 5) - 0.5) * 2;
    return h;
  }

  /* The clearing sits at the MEAN of the ground it replaces, so it beds into the
   * landscape instead of cutting a step. Snapped to a whole 25 cm, because a
   * building put down on it should land on a round number. */
  let flatY = 0;
  if (flatR > 0) {
    let sum = 0, n = 0;
    const rad = flatR * (W / 2);
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        if (i * i + j * j > 4) continue;                 // stay inside the circle
        sum += preFlat(fcx + (i * rad) / 2, fcz + (j * rad) / 2);
        n++;
      }
    }
    flatY = Math.round((sum / n) * 4) / 4;
  }

  function rawHeight(wx, wz) {
    const h = preFlat(wx, wz);
    if (flatR <= 0) return h;
    const w = edges === 'tile' ? skirtWeight(wx - ox, wz - oz, W) : 1;
    return lerp(h, flatY, flatMask(wx, wz) * w);
  }
  /* AUTOMATIC FLAT AREAS.
   *
   * The rest of the catalogue is FLAT-BOTTOMED. A building, a road tile, a
   * plaza slab and a wall module all assume they are put down on level ground,
   * because that is what a floor tile is. Procedural terrain that is level
   * nowhere is terrain none of those parts can stand on: one corner floats, or
   * the near edge buries itself, and the buyer is left levelling ground by hand
   * for every piece they place. That makes the generator a liability rather
   * than the thing the kit sits on.
   *
   * So flat areas are not an optional extra, they are part of what terrain owes
   * the kit. They are FOUND rather than placed: the flattest low-slope spots
   * the terrain already has get levelled the rest of the way, so a building
   * site looks like somewhere a builder would have chosen instead of a rectangle
   * stamped through a hillside.
   *
   * Snapped to the kit's own module where it has one, so a 4 m tile run lands on
   * the pad edge rather than half a tile over it.
   */
  const flatN = Math.max(0, Math.round(o.flats ?? 0));
  if (flatN > 0) {
    const snap = o.flatSnap || 4;                       // the kit's module, usually
    const size = Math.max(snap, Math.round((o.flatSize ?? 16) / snap) * snap);
    // Stay clear of the seam: the pad plus its ramp must not reach the skirt.
    const lo = SKIRT + padBlend + size / 2;
    const hi = W - lo;
    const cand = [];
    if (hi > lo) {
      for (let k = 0; k < 160; k++) {
        // Snapped candidate centres, so the pad's EDGES land on module lines.
        const cxl = Math.round((lo + hash2(k, 17, seed) * (hi - lo)) / snap) * snap + (size / 2) % snap;
        const czl = Math.round((lo + hash2(k, 83, seed + 5) * (hi - lo)) / snap) * snap + (size / 2) % snap;
        if (cxl < lo || cxl > hi || czl < lo || czl > hi) continue;
        const wx = ox + cxl, wz = oz + czl;
        if (edges === 'island' && islandMask(cxl, czl, seed, W) < 0.9) continue;  // not on the rim
        /* And not in the river. A pad levels the ground it covers, so one laid
         * across a watercourse flattens the channel and the water spreads out
         * over the whole pad as a rectangular lagoon. */
        if (o.flatAvoid && o.flatAvoid(ox + cxl, oz + czl, size / 2 + padBlend)) continue;
        // Roughness: how far the ground already departs from its own mean here.
        let sum = 0, n = 0, mn = Infinity, mx = -Infinity;
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            const h = rawHeight(wx + a * size / 2, wz + b * size / 2);
            sum += h; n++;
            if (h < mn) mn = h;
            if (h > mx) mx = h;
          }
        }
        cand.push({ x: wx, z: wz, mean: sum / n, spread: mx - mn });
      }
    }
    cand.sort((a, b) => a.spread - b.spread);
    const gap = size + padBlend * 2;
    for (const c of cand) {
      if (pads.length >= flatN) break;
      if (pads.some((p) => Math.abs(p.x - c.x) < gap && Math.abs(p.z - c.z) < gap)) continue;
      pads.push({ x: c.x, z: c.z, w: size, d: size, y: Math.round(c.mean * 4) / 4, auto: true });
    }
  }

  for (const p of pads) {
    if (p.y === undefined || p.y === null) p.y = Math.round(rawHeight(p.x, p.z) * 4) / 4;
  }

  /** The full height field, pads included. The mesh and heightAt() share it, so
   *  a part placed with heightAt() sits on the ground and not near it. */
  function sampleHeight(wx, wz) {
    let h = rawHeight(wx, wz);
    for (const p of pads) {
      const w = padWeight(wx, wz, p, padBlend);
      if (w > 0) h = lerp(h, p.y, w);
    }
    return h;
  }

  /* The FINISHED ground, handed to whoever computes a water line.
   *
   * A water level worked out from the kit's own feature functions is a level
   * measured against a surface that does not exist: terrace snapping, erosion,
   * the clearing and the pads all move the ground afterwards, by metres. A pool
   * whose level was read off the pre-shape height then stands proud of the
   * ground beside it, which is exactly what the owner photographed. Anything
   * that has to compare water against land must compare it against THIS. */
  ctx.groundAt = sampleHeight;

  /* --------------------------------------------------------- vertex grid */

  const N = W / res;                          // quads per side
  const S = N + 1;                            // vertices per side
  const hs = new Float64Array(S * S);
  const mask = edges === 'island' ? new Float64Array(S * S) : null;
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const wx = ox + i * res, wz = oz + j * res;
      hs[j * S + i] = sampleHeight(wx, wz);
      if (mask) mask[j * S + i] = islandMask(i * res, j * res, seed, W);
    }
  }

  /* --------------------------------------------------------------- mesh */

  const pos = [];
  const col = [];
  const vx = (i) => ox + i * res;
  const vz = (j) => oz + j * res;
  const vy = (i, j) => hs[j * S + i];

  /* What the height bands are measured against.
   *
   *  'relief' (the default) bands by height ABOVE THE NATURAL FLOOR, so sand is
   *  wherever the kit added nothing, crust is on what it raised and the dark
   *  band is what it cut. Absolute height cannot express that: the same chunk
   *  slopes 10 m across its own width, so a fixed set of world heights paints
   *  one half of it as summit and the other as trench regardless of what the
   *  kit actually built there. 'height' stays available for a kit whose colour
   *  really is depth (a snow line, a tide mark). */
  const byRelief = (o.bandBy ?? 'relief') === 'relief';

  /* EDGE COLOUR BLENDING between neighbouring kits.
   *
   * Height must match exactly at a seam; colour must not. Two kits meeting on a
   * hard line reads as a biome border, which is often right, but a reef running
   * into a beach wants to fade. Colour has no geometric consequence, so unlike
   * height it is free to know about its neighbour: the assembler passes the tone
   * on the other side and each block blends toward it.
   *
   * THE WEIGHT REACHES 0.5 AT THE SEAM, NOT 1, and that is the whole trick. At 1
   * each block would paint the seam entirely in its NEIGHBOUR's colour, which
   * swaps the two rather than blending them and leaves a hard line in exactly
   * the same place. At 0.5 both sides arrive at the same half-and-half mix, so
   * the colour is continuous across the join without either block knowing what
   * the other actually computed.
   *
   * A side may be given either a TONE or the neighbour's own colour FUNCTION:
   *
   *   blend: { east: [r,g,b],                 width: 14 }   // approximate
   *   blend: { east: neighbour.colorAt,       width: 14 }   // exact
   *
   * The tone is cheap and gets most of the way (measured on a reef meeting a
   * forest: the seam difference drops from 0.575 to 0.078). It cannot reach zero
   * because each side blends toward the OTHER's average ground rather than
   * toward what the other actually painted at that spot, and at the seam the
   * local colour is often a cliff or a crack rather than ground.
   *
   * The function is exact. Both sides then compute lerp(mine, theirs, 0.5) from
   * the same two values and land on the same colour to the bit.
   */
  const blend = o.blend ?? null;
  const blendW = blend ? (blend.width ?? 14) : 0;
  function blended(c, wx, wz, hy, ny) {
    if (!blend || blendW <= 0) return c;
    const lx = wx - ox, lz = wz - oz;
    let out = c;
    /* The neighbour is asked about the MIRRORED point, not this one.
     *
     * Colour is decided per face from its centroid, and the two blocks' edge
     * faces have centroids on opposite sides of the line: 127.5 here, 128.5
     * there. Asking the neighbour about 127.5 and letting it ask us about 128.5
     * compares two different places, and the seam stayed 0.024 apart however
     * exact the rest of the arithmetic was. Mirroring makes both sides mix the
     * SAME pair of points at the same weight, so they agree exactly. */
    const sides = [
      ['west', lx, [2 * ox - wx, wz]],
      ['east', W - lx, [2 * (ox + W) - wx, wz]],
      ['north', lz, [wx, 2 * oz - wz]],
      ['south', W - lz, [wx, 2 * (oz + W) - wz]],
    ];
    for (const [side, d, mirror] of sides) {
      const other = blend[side];
      if (!other || d >= blendW || d < 0) continue;
      const t = typeof other === 'function' ? other(mirror[0], mirror[1]) : other;
      if (!t) continue;
      const w = 0.5 * smooth(1 - d / blendW);
      out = [lerp(out[0], t[0], w), lerp(out[1], t[1], w), lerp(out[2], t[2], w)];
    }
    return out;
  }

  function faceColor(cxw, czw, hy, ny) {
    // Features paint last-wins, so a crack drawn after a rock formation reads as
    // a crack. A feature that returns nothing leaves the height bands alone.
    for (let k = features.length - 1; k >= 0; k--) {
      const c = features[k].paint?.(cxw, czw, hy, ny, ctx);
      if (c) return blended(c, cxw, czw, hy, ny);
    }
    if (cliff && ny < cliffCos) return blended(cliff, cxw, czw, hy, ny);
    /* Relief is measured against the ground the CLEARING REPLACED, not against
     * the bare world field. Levelling moves the surface away from that field by
     * design, so banding on the raw difference paints the clearing as trench on
     * one side and summit on the other: a village site came out as a brown mud
     * pit ringed in meadow. Adding back how far the clearing moved the ground
     * restores the colour the terrain had there, which is what a levelled site
     * should look like. Outside the clearing the correction is exactly zero. */
    const lift = flatR > 0 ? preFlat(cxw, czw) - rawHeight(cxw, czw) : 0;
    const v = byRelief ? hy - baseHeight(cxw, czw, seed) + lift : hy;
    for (const b of bands) if (v <= b.upTo) return blended(b.color, cxw, czw, hy, ny);
    return blended(bands[bands.length - 1].color, cxw, czw, hy, ny);
  }

  function emitTri(ax, ay, az, bx, by, bz, cxx, cy, cz2) {
    /* Flat shading is the house look, and the colour is part of it: one tone per
     * FACE, decided from its own centroid and normal.
     *
     * Per-VERTEX colour was tried, so that height bands would blend across a
     * triangle instead of stepping at its edge. It is worse. The gradients read
     * as low quality against a catalogue of crisp flat facets — the whole look
     * depends on every face being one flat colour, and a terrain that softens
     * them stops matching the models standing on it (owner, 2026-08-11). The
     * banding staircase it was meant to fix is better fixed with the bands
     * themselves, or with a finer pitch.
     *
     * REVISITED 2026-09-20, and the two decisions do not conflict. What failed
     * above was a gradient inside a FLAT-shaded triangle. Shown three renders of
     * the Space Base ground side by side (/bench.php, "Look tests", 3a-3c), the
     * owner chose smooth NORMALS with colour blended at the vertex, never across
     * a crease: with smooth shading it is a colour per FACE that looks wrong (it
     * reads as tiles), and ground is the one thing here that is not an object,
     * so its facets are tessellation showing rather than style. The parts keep
     * theirs. That treatment is applied AFTER this function, at run time, by
     * softenTerrain() in public/stage.mjs (buildKit does it to a kit's terrain
     * by default), so this core still emits one flat colour per face and every
     * published terrain, seam check and store render is unchanged. Moving it in
     * here means regenerating and re-rendering every kit's terrain and teaching
     * bin/terrain-check.mjs that seam colours now agree per vertex: a job to do
     * on purpose, not as a side effect. */
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const wx2 = cxx - ax, wy = cy - ay, wz2 = cz2 - az;
    let nx = uy * wz2 - uz * wy, ny = uz * wx2 - ux * wz2, nz = ux * wy - uy * wx2;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    ny /= len;
    const c = faceColor((ax + bx + cxx) / 3, (az + bz + cz2) / 3, (ay + by + cy) / 3, ny);
    pos.push(ax, ay, az, bx, by, bz, cxx, cy, cz2);
    for (let k = 0; k < 3; k++) col.push(c[0], c[1], c[2]);
  }

  const kept = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (mask) {
        // A quad survives if any corner is inside the rim; that keeps the
        // outline ragged at quad scale instead of eroding it to a soft circle.
        const m = Math.max(mask[j * S + i], mask[j * S + i + 1], mask[(j + 1) * S + i], mask[(j + 1) * S + i + 1]);
        if (m <= 0) continue;
      }
      kept[j * N + i] = 1;
    }
  }

  /* The outline, needed BEFORE any face is emitted because it is what sets how
   * deep the island goes. A directed edge is on the outline when its reverse is
   * not owned by any kept quad; using DIRECTED edges also hands us the outward
   * side for free, so the wall never comes out inside-out. */
  const key = (i0, j0, i1, j1) => `${i0},${j0},${i1},${j1}`;
  const dir = new Set();
  const outline = [];
  let floorAt = null;
  if (edges === 'island') {
    /* Trim spurs: quads hanging off the body by a single edge, plus quads that
     * are alone entirely. They look like stray teeth on the silhouette, and they
     * are also unbuildable — a one-quad tab makes the outline run out and back
     * along the same line, which is a polygon with no area, and no triangulation
     * of it exists that is not degenerate. Two passes clears the tabs a radial
     * mask actually produces without eating into the landmass. */
    const nbrs = (i, j) =>
      (i > 0 && kept[j * N + i - 1] ? 1 : 0) + (i < N - 1 && kept[j * N + i + 1] ? 1 : 0) +
      (j > 0 && kept[(j - 1) * N + i] ? 1 : 0) + (j < N - 1 && kept[(j + 1) * N + i] ? 1 : 0);
    for (let pass = 0; pass < 2; pass++) {
      const drop = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        if (kept[j * N + i] && nbrs(i, j) < 2) drop.push(j * N + i);
      }
      if (!drop.length) break;
      for (const k of drop) kept[k] = 0;
    }

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (!kept[j * N + i]) continue;
        dir.add(key(i, j, i, j + 1));
        dir.add(key(i, j + 1, i + 1, j + 1));
        dir.add(key(i + 1, j + 1, i + 1, j));
        dir.add(key(i + 1, j, i, j));
      }
    }
    for (const e of dir) {
      const [i0, j0, i1, j1] = e.split(',').map(Number);
      if (dir.has(key(i1, j1, i0, j0))) continue;   // interior: shared by two quads
      outline.push([i0, j0, i1, j1]);
    }
    /* The underside is a constant-thickness slab following the SHARED FIELD, not
     * a flat plate at one height.
     *
     * Two earlier tries were worse. Measured from the lowest point anywhere in
     * the chunk, a single 11 m fissure dragged the base down with it and the
     * island rendered as a tall grey block with terrain on the lid. Measured
     * from the lowest point on the RIM, that fixed the reef but not the forest,
     * whose chunk slopes 11 m across its own width: the plate sat under the low
     * corner, so the wall under the high corner was 11 m tall and the skirt was
     * still 60% of the picture.
     *
     * Hanging the base off baseHeight() instead gives a slab of even thickness
     * that tilts with the ground, which is what a piece of world cut out of the
     * world actually looks like. It also gives features a well-defined floor:
     * they may cut into the slab but not through it. */
    /* The slab follows the FLATTENED surface, not the bare field. Hung off
     * baseHeight alone, a fully flattened island came out as a wedge: a level
     * lawn on top of an underside still tilting with the world. */
    floorAt = (wx, wz) => baseHeight(wx, wz, seed) - skirtDepth;
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        const lo = floorAt(ox + i * res, oz + j * res) + 0.4;
        if (hs[j * S + i] < lo) hs[j * S + i] = lo;
      }
    }
  }

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (!kept[j * N + i]) continue;
      const a = [vx(i), vy(i, j), vz(j)];
      const b = [vx(i), vy(i, j + 1), vz(j + 1)];
      const c = [vx(i + 1), vy(i + 1, j + 1), vz(j + 1)];
      const d = [vx(i + 1), vy(i + 1, j), vz(j)];
      emitTri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      emitTri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    }
  }

  /* ------------------------------------------------------------- water */

  /* A WATER SURFACE, not a blue stripe painted on the bed.
   *
   * The stream used to be a colour returned by the feature's paint(), which put
   * the water tone on the sloping, faceted floor of the cut. That reads as a
   * jagged blue sawtooth, because it IS the terrain: every facet of the bank
   * catches the light at a different angle and the "water" zigzags with them.
   * Real water is a separate surface with its own plane, and that is the whole
   * fix — it is not a triangles-versus-quads problem. Every renderer draws
   * triangles in the end, and two triangles of a flat quad shade identically;
   * what made it look bad was the surface being the wrong shape, not the wrong
   * primitive.
   *
   * `water.levelAt(x, z, ctx)` returns the water SURFACE height, which for a
   * stream is the valley floor it would have had without the cut. So the surface
   * runs downhill with the valley and stays dead level across it, which is what
   * water does.
   */
  const wpos = [], wcol = [];
  if (o.water) {
    const wcolor = o.water.color ?? [0.2, 0.5, 0.6];
    /* SWELL. A sea at one exact height is a sheet of glass, and the giveaway is
     * that it reads as a lid rather than as water. A few centimetres of noise on
     * the level is enough for the facets to catch the light unevenly, which is
     * all a low-poly sea needs. It is on the LEVEL, not on the mesh, so the
     * shoreline moves with it and the surface stays continuous. */
    const swell = o.water.swell ?? 0;
    const swellScale = o.water.swellScale ?? 9;
    const base = typeof o.water.levelAt === 'function'
      ? (x, z) => o.water.levelAt(x, z, ctx)
      : () => Number(o.water.level ?? 0);
    const levelAt = swell > 0
      ? (x, z) => base(x, z) + (fbm(x / swellScale, z / swellScale, seed + 9091, 2) - 0.5) * 2 * swell
      : base;
    const drop = o.water.drop ?? 0.04;   // sit a hair under the surface line

    /* The water level lives on the VERTEX GRID, not per quad.
     *
     * Both other ways were tried and both are visibly wrong. Sampling a level
     * per CORNER of each quad independently lets neighbouring quads tilt
     * opposite ways wherever the level function steps, and throws bright
     * vertical shards out of the surface. Sampling ONE level per quad fixes the
     * shards and breaks the sheet instead: adjacent quads sit at slightly
     * different heights with nothing joining them, so the river renders as a
     * checkerboard of floating tiles with the bed showing through the gaps.
     *
     * A shared vertex grid is the only arrangement that is both continuous and
     * flat: two quads meeting at an edge use the same two heights for it, by
     * construction.
     */
    const SENT = -1e5;
    const wl = new Float64Array(S * S);
    const blocked = new Uint8Array(S * S);   // ground water may never reach
    for (let j = 0; j < S; j++) {
      for (let i = 0; i < S; i++) {
        /* No water inside the CLEARING. Levelling a town site raises the ground
         * through whatever watercourse ran across it, and the water surface,
         * which follows the river's own traced elevation, is then left perched
         * over the new ground as a bright sheet standing on edge. Filling the
         * channel is what levelling a site does anyway. Faded with the same mask
         * as the clearing, so the river thins out as it reaches it rather than
         * being chopped. */
        const dry = flatR > 0 ? flatMask(vx(i), vz(j)) : 0;
        if (dry > 0.5) blocked[j * S + i] = 1;
        const L = dry > 0.5 ? SENT : levelAt(vx(i), vz(j)) - drop;
        wl[j * S + i] = L <= SENT ? SENT : L;
      }
    }
    /* THE DRAIN — the guarantee, as opposed to the good intention.
     *
     * Everything above trusts `levelAt` to hand back a level the ground can
     * hold. A kit can measure that carefully (this one caps each pool at its
     * crater's own spill point) and still be wrong, because a level function
     * only ever looks at its own feature: terracing steps the whole block by
     * 4 m, a pad levels twenty metres of it, the clearing drops the middle, and
     * the barrier that actually decides where a pool drains can be further away
     * than any of them looked.
     *
     * So the surface is drained here, against the finished vertex grid, where
     * there is nothing left to be wrong about. Each pool is flooded outward at
     * its own level, THROUGH ground the level covers and without caring whether
     * the level function claimed water there — because that is precisely how a
     * pool escapes: over ground its author never sampled. The flood stops on
     * ground that stands above the level, and the LOWEST of those stopping
     * points is where the pool would really run out; the surface drops to just
     * under it. Lowering a level shrinks the body, which can expose a lower rim
     * still, so it runs to a fixed point — two or three passes in practice.
     *
     * AND THE BODY KEEPS THE GROUND IT FLOODED. This is the half that actually
     * removes the wall, and it took a measurement to see: lowering alone leaves
     * the SURFACE where the level function drew it, which on the terraced block
     * was the crater's own bowl, while the ground it covers carries on past that
     * at the same height. The sheet then ends in mid air a metre and a half over
     * a level bench that is plainly under it. Water fills what it reaches, so
     * every flooded vertex gets the level, and the sheet can only end where the
     * ground has risen through it — which is what a shoreline is.
     *
     * A pool that escapes further than `spread` metres is not standing water at
     * all, it is a sheet lying across the countryside, and it is emptied rather
     * than lowered. That case is a level measured against ground that has since
     * been terraced or levelled out from under it.
     *
     * A pool is the case this is right for and a RIVER is the case it is wrong
     * for: a watercourse is one connected body from source to mouth and flatting
     * it to its lowest point would empty the whole valley. `pools: true` is how
     * a kit says its water is standing water. */
    if (o.water.pools) {
      const reach = Math.ceil((o.water.spread ?? 30) / res);
      const cap = reach * reach * 4;
      const stack = [];
      /* Where the ground itself STOPS — the block boundary, and on an island the
       * ragged rim where quads were thrown away. A pool that reaches one of
       * these has nothing holding it in: it pours off the cut edge. There is no
       * level low enough to fix that, so the pool is emptied rather than
       * lowered, which is also what stops a sheet from ending in the air over
       * the skirt. */
      const spillsOff = new Uint8Array(S * S);
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          let open = 0;
          for (const [a, b] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) {
            if (a < 0 || b < 0 || a >= N || b >= N || !kept[b * N + a]) open = 1;
          }
          spillsOff[j * S + i] = open;
        }
      }
      for (let iter = 0; iter < 8; iter++) {
        const seen = new Int32Array(S * S).fill(-1);
        let changed = false, comp = 0;
        for (let s0 = 0; s0 < S * S; s0++) {
          if (seen[s0] >= 0 || wl[s0] <= SENT || hs[s0] >= wl[s0]) continue;
          const level = wl[s0];
          const cells = [];
          let barrier = Infinity, deepest = Infinity, escaped = false;
          seen[s0] = comp; stack.length = 0; stack.push(s0);
          while (stack.length) {
            const c = stack.pop();
            cells.push(c);
            if (hs[c] < deepest) deepest = hs[c];
            if (cells.length > cap || spillsOff[c]) { escaped = true; break; }
            const i = c % S, j = (c - i) / S;
            for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
              if (a < 0 || b < 0 || a >= S || b >= S) continue;
              const d = b * S + a;
              if (blocked[d]) continue;                         // a wall, not a rim
              if (hs[d] < level) {
                if (seen[d] < 0) { seen[d] = comp; stack.push(d); }
              } else if (hs[d] < barrier) barrier = hs[d];      // the dry rim
            }
          }
          comp++;
          /* maxDepth belongs on the LEVEL, not on the individual quad. Rejecting
           * quads for being too deep cuts a hole in the middle of a surface that
           * carries on around it, and the cut edge stands over the deep ground it
           * refused to cover — a wall of water, which is the very thing this
           * whole pass is about. Lowering the body until it is nowhere deeper
           * than the cap shrinks it from its own shoreline instead. */
          const target = escaped ? SENT
            : Math.min(level, barrier - 0.05, deepest + (o.water.maxDepth ?? 4));
          for (const c of cells) {
            const now = target <= SENT ? SENT : target;
            if (wl[c] !== now && (wl[c] > now || wl[c] <= SENT)) { wl[c] = now; changed = true; }
          }
        }
        if (!changed) break;
      }
    }

    /* A vertex just outside the water's reach still belongs to a quad that is
     * half under water, and it needs a height. Grown from its wet neighbours,
     * a couple of rings out, which is enough for the shoreline fringe.
     *
     * A GROWN LEVEL IS A HEIGHT, NOT A CLAIM THAT THERE IS WATER HERE, and the
     * two were being conflated. The grown value is the pool's own level carried
     * outward past the last place the level function said anything, so on the
     * downhill side of a bowl it lands on ground that is lower still — and the
     * wetness test, which only asks "is the ground under the level", then
     * counted those vertices as open water. The pool crawled two rings out over
     * the lip and stopped in mid air, a flat sheet standing above the field
     * beside it (the owner's screenshot). Grown vertices are recorded and are
     * allowed to CLOSE a quad, never to flood one. */
    const grown = new Uint8Array(S * S);
    for (let pass = 0; pass < 2; pass++) {
      const next = wl.slice();
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          if (wl[j * S + i] > SENT) continue;
          let sum = 0, n = 0;
          for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
            if (a < 0 || b < 0 || a >= S || b >= S) continue;
            const v = wl[b * S + a];
            if (v > SENT) { sum += v; n++; }
          }
          if (n) { next[j * S + i] = sum / n; grown[j * S + i] = 1; }
        }
      }
      wl.set(next);
    }
    /* One smoothing pass over the finished level field. A water surface that
     * changes height quickly between neighbouring vertices renders as a steep
     * facet, and a steep facet in a smooth material catches the key light as a
     * white shard — which is exactly what the outside of the bends looked like.
     * Averaging with the valid neighbours costs nothing and the shoreline moves
     * by centimetres. */
    {
      const sm = wl.slice();
      for (let j = 0; j < S; j++) {
        for (let i = 0; i < S; i++) {
          if (wl[j * S + i] <= SENT) continue;
          let sum = wl[j * S + i], n = 1;
          for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
            if (a < 0 || b < 0 || a >= S || b >= S) continue;
            const v = wl[b * S + a];
            if (v > SENT) { sum += v; n++; }
          }
          sm[j * S + i] = sum / n;
        }
      }
      wl.set(sm);
    }

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (!kept[j * N + i]) continue;
        const corner = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
        let wet = 0, known = 0, leaks = 0;
        for (const [a, b] of corner) {
          const L = wl[b * S + a];
          if (L <= SENT) continue;
          known++;
          if (vy(a, b) >= L) continue;
          // Under the level. Where the level was MEASURED that is open water;
          // where it was only grown outward it is the surface running past its
          // own shore onto lower ground, which is the perch the owner caught.
          if (grown[b * S + a]) leaks++; else wet++;
        }
        /* Two of four is the shoreline: fewer and the quad is bank, more and it
         * is open water. Taking any-corner-wet floods the bank instead.
         *
         * EXCEPT ON A DRAINED POOL, where one is enough and two leaves a hole.
         * The two-corner rule assumes a shore shallow enough that the quad
         * before the waterline is half wet, and a terraced or cut bank is not:
         * the ground climbs four metres in one quad, so the last cell has a
         * single submerged corner, fails the test, and the sheet stops a metre
         * short of the bank with its edge standing over ground that is plainly
         * under water. Extending it costs nothing — over the dry corners the
         * surface is below the ground and the terrain draws over it — and it is
         * only safe here because the drain has already proved the level is one
         * the ground can hold. */
        if (wet < (o.water.pools ? 1 : 2) || known < 4 || leaks) continue;
        /* And no perched water. A hollow that happens to sit near the course but
         * well below it would otherwise fill to the channel's level and read as
         * a flooded field rather than a river. */
        let deepest = 0;
        for (const [a, b] of corner) deepest = Math.max(deepest, wl[b * S + a] - vy(a, b));
        /* A SEA is unbounded: the seabed can be twenty metres down and the
         * surface is still the surface. maxDepth exists for a river, where water
         * perched in a hollow far from the channel reads as a flooded field. */
        if (deepest > (o.water.maxDepth ?? 4)) continue;
        const P = corner.map(([a, b]) => [vx(a), wl[b * S + a], vz(b)]);
        wpos.push(...P[0], ...P[1], ...P[2]);
        wpos.push(...P[0], ...P[2], ...P[3]);
        for (let q = 0; q < 6; q++) wcol.push(wcolor[0], wcolor[1], wcolor[2]);
      }
    }
  }

  /* ------------------------------------------------------- island skirt */

  if (edges === 'island') {
    const side = o.skirtColor ?? bands[0].color;
    /* The base ring is pulled INWARD, so the sides lean under the landmass
     * instead of dropping as a vertical extrusion. A straight prism reads as a
     * cookie cutter no matter how good the terrain on its lid is; the batter is
     * most of what makes this look like a piece of ground that was lifted out.
     * For a directed outline edge, (dz, -dx) is the inward perpendicular. */
    /* WALLS drop straight down from the outline to the slab floor.
     *
     * They used to lean inward, which looked better on a tall skirt and stopped
     * mattering once the slab became a constant thickness that follows the
     * ground: a 2.5 m rim reads as a slice cut out of the world whether or not
     * it is battered. What the batter cost was the underside. A tapered ring no
     * longer matches the quad grid, so the cap had to be triangulated from the
     * ring itself, and every triangulation of a 128 m blob from its own boundary
     * produces slivers — a centroid fan makes them 60 m long and 1 m wide, which
     * is what the owner found radiating out of the bottom of the reef.
     *
     * Straight walls keep the bottom ON THE GRID, so the cap is just quads.
     */
    for (const [i0, j0, i1, j1] of outline) {
      const ax = vx(i0), az = vz(j0), ay = vy(i0, j0), aby = floorAt(ax, az);
      const bx = vx(i1), bz = vz(j1), by = vy(i1, j1), bby = floorAt(bx, bz);
      // (a, aDown, bDown) + (a, bDown, b) faces outward for this winding.
      pos.push(ax, ay, az, ax, aby, az, bx, bby, bz);
      pos.push(ax, ay, az, bx, bby, bz, bx, by, bz);
      for (let k = 0; k < 6; k++) col.push(side[0], side[1], side[2]);
    }

    /* The underside, on the same grid as the top, ONE QUAD PER CELL.
     *
     * Merging each row into runs is the obvious saving and it is wrong here: the
     * slab floor follows the world, so a run's single long edge does not lie
     * along the per-cell edges the walls were built from. It measured 374
     * unpaired edges, which is 374 hairline gaps around the rim. Runs would only
     * be safe under a dead-flat plate, and a flat plate is what made the island
     * read as a block sitting on sloping ground in the first place. */
    const under = o.underColor ?? side;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (!kept[j * N + i]) continue;
        const x0 = vx(i), x1 = vx(i + 1), z0 = vz(j), z1 = vz(j + 1);
        const h = (x, z) => floorAt(x, z);
        // Reversed against the top faces, so the normal points down.
        pos.push(x0, h(x0, z0), z0, x1, h(x1, z1), z1, x0, h(x0, z1), z1);
        pos.push(x0, h(x0, z0), z0, x1, h(x1, z0), z0, x1, h(x1, z1), z1);
        for (let k = 0; k < 6; k++) col.push(under[0], under[1], under[2]);
      }
    }
  }

  /* ------------------------------------------------------------ queries */

  /** The height a caller should place something at. Identical to the mesh,
   *  including the island's base-plate clamp: a query that disagreed with the
   *  geometry would drop a prop through the floor of a fissure. */
  const groundAt = floorAt
    ? (wx, wz) => Math.max(sampleHeight(wx, wz), floorAt(wx, wz) + 0.4)
    : sampleHeight;

  function slopeAt(wx, wz) {
    const e = res / 2;
    const hx = groundAt(wx + e, wz) - groundAt(wx - e, wz);
    const hz = groundAt(wx, wz + e) - groundAt(wx, wz - e);
    const nx = -hx, nz = -hz, ny = 2 * e;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return Math.acos(clamp(ny / len, -1, 1)) * (180 / Math.PI);
  }

  /** Deterministic placement points, so a composition that scatters 40 rocks
   *  puts them in the same 40 places on every build. */
  function scatter(n, opt = {}) {
    const maxSlope = opt.maxSlope ?? 18;
    const minSlope = opt.minSlope ?? 0;
    const inset = opt.inset ?? 2;
    const avoidPads = opt.avoidPads !== false;
    const sseed = (opt.seed ?? seed) | 0;
    const out = [];
    for (let k = 0; k < n * 60 && out.length < n; k++) {
      const wx = ox + inset + hash2(k, 91, sseed) * (W - 2 * inset);
      const wz = oz + inset + hash2(k, 173, sseed + 31) * (W - 2 * inset);
      if (mask && islandMask(wx - ox, wz - oz, seed, W) <= 0.35) continue;
      if (avoidPads && pads.some((p) => padWeight(wx, wz, p, padBlend) > 0)) continue;
      const s = slopeAt(wx, wz);
      if (s < minSlope || s > maxSlope) continue;
      const y = groundAt(wx, wz);
      if (opt.minY !== undefined && y < opt.minY) continue;
      if (opt.maxY !== undefined && y > opt.maxY) continue;
      out.push({ x: wx, y, z: wz, slope: s, rot: hash2(k, 407, sseed + 77) * Math.PI * 2 });
    }
    return out;
  }

  /* ---------------------------------------------------- placement queries */

  /* WHERE CAN I BUILD? The question a town, a farm or a depot actually asks, and
   * the one a height field answers badly on its own: sampling heightAt() a few
   * times tells you nothing about whether a 20 m building will sit level.
   *
   * Scans the block for square footprints whose ground varies less than
   * `maxDrop` from corner to corner, largest first, and returns the ones that do
   * not overlap. A caller gets somewhere to put a village without knowing
   * anything about noise, features or how this kit builds its relief.
   *
   * Cached coarse grid, because the honest version is unusable: four footprint
   * sizes scanned at 2 m over a 128 m block is about 400,000 height samples, and
   * a height sample here runs the kit's features and its river. Sampling once
   * into a grid and scanning THAT is the same answer for a thousandth of the
   * work.
   */
  function flatAreas(opt = {}) {
    const maxDrop = opt.maxDrop ?? 0.75;
    const want = opt.count ?? 12;
    const minSize = opt.minSize ?? 8;
    const step = Math.max(res, 2);
    const G = Math.floor(W / step) + 1;
    const grid = new Float64Array(G * G);
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) grid[j * G + i] = groundAt(ox + i * step, oz + j * step);
    }
    const at = (i, j) => grid[clamp(j, 0, G - 1) * G + clamp(i, 0, G - 1)];

    const sizes = [];
    for (let sz = Math.min(48, Math.floor(W / 3)); sz >= minSize; sz = Math.floor(sz / 1.5)) sizes.push(sz);
    const found = [];
    for (const size of sizes) {
      const half = size / 2 / step;
      for (let j = half; j + half < G; j += 1) {
        for (let i = half; i + half < G; i += 1) {
          let lo = Infinity, hi = -Infinity;
          // 5x5 over the footprint: corners and middle are what decide level.
          for (let b = -2; b <= 2; b++) {
            for (let a = -2; a <= 2; a++) {
              const h = at(Math.round(i + (a * half) / 2), Math.round(j + (b * half) / 2));
              if (h < lo) lo = h;
              if (h > hi) hi = h;
            }
          }
          const drop = hi - lo;
          if (drop > maxDrop) continue;
          const x = ox + i * step, z = oz + j * step;
          // Never straddle the seam: the outer band belongs to the neighbours.
          if (x - size / 2 < ox + SKIRT || x + size / 2 > ox + W - SKIRT) continue;
          if (z - size / 2 < oz + SKIRT || z + size / 2 > oz + W - SKIRT) continue;
          if (mask && islandMask(x - ox, z - oz, seed, W) < 0.95) continue;
          if (opt.avoidWater !== false && o.water) {
            const lv = typeof o.water.levelAt === 'function'
              ? o.water.levelAt(x, z, ctx) : Number(o.water.level ?? 0);
            if (lo < lv) continue;                     // partly under water
          }
          found.push({ x, z, size, y: Math.round(((lo + hi) / 2) * 4) / 4, drop: +drop.toFixed(3) });
        }
      }
    }
    found.sort((a, b) => (b.size - a.size) || (a.drop - b.drop));
    const kept = [];
    for (const f of found) {
      if (kept.length >= want) break;
      const clash = kept.some((k) => Math.abs(k.x - f.x) < (k.size + f.size) / 2
                                  && Math.abs(k.z - f.z) < (k.size + f.size) / 2);
      if (!clash) kept.push(f);
    }
    return kept;
  }

  /** Ground along a straight line, for laying a road, a wall or a bridge: the
   *  heights, the slope between consecutive samples, and whether each point is
   *  under water. A road is chosen by looking at this, not by hoping. */
  function profile(x0, z0, x1, z1, n = 32) {
    const out = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = lerp(x0, x1, t), z = lerp(z0, z1, t);
      const y = groundAt(x, z);
      const wet = o.water
        ? y < (typeof o.water.levelAt === 'function' ? o.water.levelAt(x, z, ctx) : Number(o.water.level ?? 0))
        : false;
      const prev = out[out.length - 1];
      const run = prev ? Math.sqrt((x - prev.x) ** 2 + (z - prev.z) ** 2) : 0;
      out.push({ x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2),
                 grade: prev && run > 0 ? +(((y - prev.y) / run) * 100).toFixed(1) : 0, wet });
    }
    return out;
  }

  /** The heights along one boundary, in order. The join test compares these
   *  between neighbours; in tile mode they are baseHeight() by construction. */
  function seam(side) {
    const out = new Float64Array(S);
    for (let k = 0; k < S; k++) {
      if (side === 'north') out[k] = hs[0 * S + k];
      else if (side === 'south') out[k] = hs[(S - 1) * S + k];
      else if (side === 'west') out[k] = hs[k * S + 0];
      else out[k] = hs[k * S + (S - 1)];
    }
    return out;
  }

  return {
    positions: new Float32Array(pos),
    colors: new Float32Array(col),
    tris: pos.length / 9,
    // Water is its own surface so the kit can give it its own material, and so
    // it never lands in the terrain's palette measurement as if it were ground.
    waterPositions: new Float32Array(wpos),
    waterColors: new Float32Array(wcol),
    waterTris: wpos.length / 9,
    chunk: CHUNK, span, width: W, res, edges, seed, cx, cz,
    /* The tone a NEIGHBOUR should blend toward: the band covering ordinary
     * ground, which is the one a viewer reads as "what this kit's floor is". */
    groundColor: (bands.find((b) => b.upTo > 0) ?? bands[bands.length - 1]).color,
    /* What this kit paints at a point, BEFORE any edge blending. A neighbour
     * asks this to blend toward; handing back the blended colour instead would
     * make two neighbours each chase the other. */
    colorAt: (wx, wz) => {
      /* Takes ONLY a position, and works out the height and the slope itself. It
       * has to be a pure function of (x, z): a neighbour calls it while shading
       * its own faces, and if the answer depended on the height THAT block
       * happens to have there, the two sides would mix different values and the
       * seam would not close. */
      const hy = groundAt(wx, wz);
      const ny = Math.cos((slopeAt(wx, wz) * Math.PI) / 180);
      for (let k = features.length - 1; k >= 0; k--) {
        const c = features[k].paint?.(wx, wz, hy, ny, ctx);
        if (c) return c;
      }
      if (cliff && ny < cliffCos) return cliff;
      const lift = flatR > 0 ? preFlat(wx, wz) - rawHeight(wx, wz) : 0;   // see faceColor
      const v = byRelief ? hy - baseHeight(wx, wz, seed) + lift : hy;
      for (const b of bands) if (v <= b.upTo) return b.color;
      return bands[bands.length - 1].color;
    },
    pads,
    heightAt: groundAt,
    flatAreas,
    profile,
    slopeAt,
    scatter,
    seam,
  };
}
/* === END TERRAIN CORE === */

/* ------------------------------------------------------------------ palette */

/* Four lights on the same snowfall, not four winters. Every tone is from the kit
 * palette. The open snow is never pure white: lit facets clip to white anyway,
 * and a little blue in the base lets the shaded faces read as snow in shadow
 * instead of as grey plaster. */
const COLORWAYS = {
  'fresh-snowfall': { snow: '#F4F7FA', shade: '#AFC3D8', trodden: '#B8A795', ice: '#8FBFD9', ground: '#946E4B', rock: '#55636D' },
  'blue-dusk':      { snow: '#AFC3D8', shade: '#5E6B80', trodden: '#7B8A93', ice: '#5E8FB5', ground: '#4A3927', rock: '#3E4A52' },
  'crisp-morning':  { snow: '#FAF6F0', shade: '#8FBFD9', trodden: '#E9EDF0', ice: '#5E8FB5', ground: '#644024', rock: '#60513F' },
  'slushy-thaw':    { snow: '#DFE2E3', shade: '#9FA2A6', trodden: '#B8A795', ice: '#7B8A93', ground: '#946E4B', rock: '#72614D' },
};
export const presets = COLORWAYS;

const ZONES = ['snow', 'shade', 'trodden', 'ice', 'ground', 'rock'];

/* ------------------------------------------------------------------- params */

/* At 18 degrees a snowfield is one white smear: the drifts and the sledge runs
 * are low relief and only read when the camera sees some of the top of them. */
export const view = { heroEl: 28 };

/* RIG: nothing moves. DETACH: nothing lifts off. NIGHT: snow emits nothing; the
 * glow on it at dusk comes from the kit's lit parts, not from the ground. */
export const rig = {};
export const detach = [];
export const night = {};

export const params = {
  colorway: {
    type: 'choice', default: 'fresh-snowfall', label: 'Colorway',
    options: Object.keys(COLORWAYS),
    describe: 'Which light the snowfall is seen in. fresh-snowfall is cool white snow with pale blue shadows and blue-white ice, the default; blue-dusk drops everything into the blue hour of the signature street shot; crisp-morning warms the lit snow and deepens the shadows; slushy-thaw greys the snow and browns the trodden ground for the day after. The geometry is identical in all four.',
  },
  edges: {
    type: 'choice', default: 'island', label: 'Edges', affects: 'geometry',
    options: ['island', 'tile'],
    describe: 'island cuts the block to an irregular floating landmass along a smooth curved outline (at every size and detail), with straight sides capped by 35 cm of the snow cover in section, hung 2.5 m under the world field or 1.2 m under the ground wherever that is lower, which is how one piece of ground is presented on its own. tile keeps the full square and forces the outer 4 m to the shared world field, so this block joins any other kit\'s terrain edge to edge with no crack. Switch to tile when laying more than one block.',
  },
  res: {
    type: 'choice', default: 1, label: 'Detail', affects: 'geometry',
    options: [4, 2, 1, 0.5],
    describe: 'Metres per quad. 4 is coarse faceted ground that loses the drifts, 2 is a mid read, 1 resolves each drift lee, the brook banks and the sledge runs as crisp facets and is the default. Two blocks only join at the SAME setting, because differing vertex pitch along a shared edge cannot be closed by any height rule.',
  },
  span: {
    type: 'range', default: 2, min: 1, max: 4, step: 1, label: 'Size', affects: 'geometry',
    describe: 'How many 64 m chunks across the block is: 1 is 64 x 64 m, 2 is 128 x 128 m (the default), 4 is 256 x 256 m. Size and detail share one triangle budget, so past 2 the vertex pitch coarsens to hold it. Any size joins any other, because the outer edge still lands on chunk lines.',
  },
  relief: {
    type: 'range', default: 1, min: 0, max: 1.8, step: 0.05, label: 'Relief', affects: 'geometry',
    describe: 'Vertical exaggeration of everything this kit adds over the shared world field. 0 is the bare gently sloping field under snow, 1 has a 4.5 m sledging hill, fir knolls 2 m high, drifts under a metre and the brook cut 1.7 m below its banks, 1.8 nearly doubles all of it. Never moves the block edges.',
  },
  snow: {
    type: 'range', default: 0.6, min: 0, max: 1, step: 0.05, label: 'Snow', affects: 'geometry',
    describe: 'The kit-wide snow knob, applied to the ground. 0 is a light dusting: drifts about 0.3 m, the brook bed cut to its full depth and dead grass and needle litter showing through in broad patches on every rise and wide wells under the firs. 0.6 (default) is a foot of fresh snow with drifts about 0.8 m and only the windiest crests thin. 1 is deep fresh snow: drifts 1.2 m, the brook a third filled and nothing showing through at all.',
  },
  hills: {
    type: 'range', default: 1, min: 0, max: 1.6, step: 0.05, label: 'Sledging hills', affects: 'geometry',
    describe: 'Height of the sledging hills: rounded hills 20 to 28 m across with a short steep back and a run-out twice as long, 4.5 m tall at 1, with three packed sledge runs fanning down the run-out side. Placed one per 46 m cell where the hash allows and never in the brook, so they stand in open snow. 0 removes them and their runs.',
  },
  knolls: {
    type: 'range', default: 1, min: 0, max: 1.6, step: 0.05, label: 'Fir knolls', affects: 'geometry',
    describe: 'Height of the low rounded rises at the edge of the fir wood, about 27 m from one to the next and 2 m high at 1, gated so most of the block stays on the natural floor. Their tops carry the tree wells snow leaves under each fir: soft dimples in blue shadow, about 2.4 m across and 0.5 m deep at default snow (wider and shallower as the snow thins), which is where the kit\'s fir trees are meant to stand. 0 flattens them and removes the wells.',
  },
  drifts: {
    type: 'range', default: 1, min: 0, max: 1.6, step: 0.05, label: 'Wind drifts', affects: 'geometry',
    describe: 'Height of the wind-built drift ridges, 13 m apart with a gentle windward ramp and a short steep lee in blue shadow, all on one wind bearing. Covering roughly two fifths of the block in broad patches, with open level snow between. Their height also follows the snow knob (0.8 m at defaults). 0 removes them.',
  },
  brook: {
    type: 'range', default: 1, min: 0, max: 1.6, step: 0.05, label: 'Frozen brook', affects: 'geometry',
    describe: 'Depth of the meandering frozen brook: a dead-flat ice floor 4 to 6 m wide between shadowed snow banks, the whole cut about 13 m across and 1.7 m deep at 1 with default snow (deeper snow fills the bed by up to a third). It wanders across the block at about 80 degrees to the drifts and repeats every 110 m of world. 0 fills it in and removes the ice.',
  },
  terrace: {
    type: 'range', default: 0, min: 0, max: 1, step: 0.05, label: 'Module stepping', affects: 'geometry',
    describe: 'Snaps ALL relief on the block to the kit\'s 4 m grid module. 0 is natural snow-covered ground; 1 quantises every height to whole 4 m levels so lane tiles, the rink and module-built buildings sit on level shelves everywhere, at the cost of turning the sledging hills into stepped mounds.',
  },
  pad: {
    type: 'range', default: 5, min: 0, max: 8, step: 1, label: 'Village square', affects: 'geometry',
    describe: 'Levels a single square in the middle of the block, in whole 4 m modules of the kit grid, and paints it as trodden snow: 0 is none, 3 is 12 x 12 m (the workshop footprint), 5 is 20 x 20 m (default: the workshop with the village tree in front of it), 8 is 32 x 32 m for the whole North Pole square with its market stalls. Its level is the ground\'s own height there snapped to 25 cm and its edges land on module lines, so module-built parts sit flush. It is capped so it never reaches the 4 m skirt.',
  },
  flatten: {
    type: 'range', default: 0, min: 0, max: 1, step: 0.05, label: 'Level clearing', affects: 'geometry',
    describe: 'Clears a LEVEL AREA IN THE MIDDLE of the block, sized by the knob, for the whole village to stand on: 0 is none, 0.5 is a circle about a third of the block across, 1 is as large as it can go without touching the edges, with a soft rim the ground rises out of. It levels the world\'s own slope too, to any depth: the island\'s slab follows a shelf cut below the field instead of stopping it. Landforms levelled more than halfway lose their paint with their height, so the clearing is plain fresh snow with no ice, drift shadow or sledge runs printed on it, while the brook, drifts and hills outside it are untouched. The block edges are never touched, so a levelled block still joins exactly.',
  },
  erosion: {
    type: 'range', default: 0, min: 0, max: 1, step: 0.05, label: 'Settling', affects: 'geometry',
    describe: 'Lets the snowfall settle over a week: hollows soften and fill while crests stay sharp. At 1 it moves the ground by about 3 m either way and lowers the average by around a metre. Block edges are untouched at any setting.',
  },
  snowColor: {
    type: 'color', default: '#F4F7FA', label: 'Fresh snow',
    describe: 'Albedo of open fresh snow, the largest area in the model by far: the field, the hill, the drift ramps and the knolls. One flat matte tone; the apparent variation is facet lighting.',
  },
  shadeColor: {
    type: 'color', default: '#AFC3D8', label: 'Shadowed snow',
    describe: 'Albedo of snow out of the light: under the lip of every drift, down the brook banks and in any hollow more than a metre below the natural floor. Blue, because snow in shadow is lit by the sky.',
  },
  troddenColor: {
    type: 'color', default: '#B8A795', label: 'Trodden snow',
    describe: 'Albedo of snow that has been walked and sledged on: the packed sledge runs down each hill and the village square the pad levels. Packed snow with grit trodden into it, a warm grey-tan, so the runs and the square read against fresh snow from the hero camera; at a pale grey they disappeared.',
  },
  iceColor: {
    type: 'color', default: '#8FBFD9', label: 'Brook ice',
    describe: 'Albedo of the frozen brook floor, the flat ribbon between the banks.',
  },
  groundColor: {
    type: 'color', default: '#946E4B', label: 'Showing through',
    describe: 'Albedo of what shows through where the snow is thin: dead winter grass in wind-scoured patches on the rises, almost none at default snow and broad patches at a dusting. Also the underside of the island.',
  },
  rockColor: {
    type: 'color', default: '#55636D', label: 'Bare rock',
    describe: 'Albedo of any face steeper than 52 degrees, where snow cannot lie, and of the island skirt.',
  },
};

/* ------------------------------------------------------------------ helpers */

const STEP = 4;               // the kit's grid module, in metres

/* THE WIND. Every drift is on this one bearing (about 25 degrees off the chunk
 * grid). Written as literal cosine and sine rather than as Math.cos(0.436): two
 * constants say the same thing and cannot drift apart. `u` runs downwind; the
 * drift crests run across it. */
const WIND_COS = 0.90631;
const WIND_SIN = 0.42262;
const DRIFT_P = 13;           // metres between drift crests
const DRIFT_LEE = 0.22;       // share of each cycle that is the steep lee face

/* THE BROOK runs on a bearing of about 35 degrees from the chunk grid, so with
 * its meander it crosses the drift crests (115 degrees) at 70 to 90 degrees.
 * It is set out on a period, so its phase is ours to choose, and it is chosen
 * to put the brook about 20 m off the middle of the default block: inside the
 * island outline, clear of the village square. */
const BROOK_COS = 0.81915;
const BROOK_SIN = 0.57358;
const BROOK_PERIOD = 110;
const BROOK_OFFSET = -95.9;  // phase: puts the brook ~20 m off the middle of block (5,1)
const BROOK_FLOOR = 2.4;      // half width of the flat ice floor, metres
const BROOK_BANK = 6.6;       // half width of the whole cut, metres

const HILL_CELL = 46;         // one candidate sledging hill per 46 m cell
const HILL_SEED = 168;        // puts one hill ~26 m off the middle of block (5,1), its run-out heading away
const WELL_CELL = 4.5;        // tree-well lattice under the firs

/** The frozen brook: across-distance from its meandering centreline, the cut
 *  profile (1 on the flat floor, 0 beyond the banks) and whether this is ice. */
function brookAt(x, z, c) {
  const s = -x * BROOK_SIN + z * BROOK_COS;    // across the brook
  const t = x * BROOK_COS + z * BROOK_SIN;     // along it
  const meander = 16 * (c.fbm(t / 34, 3.7, c.seed + 811, 2) - 0.5);
  let d = (((s - meander - BROOK_OFFSET) % BROOK_PERIOD) + BROOK_PERIOD) % BROOK_PERIOD;
  if (d > BROOK_PERIOD / 2) d = BROOK_PERIOD - d;
  // A brook is not a canal: its width breathes along its length.
  const wid = 0.85 + 0.3 * c.fbm(t / 21, 9.1, c.seed + 812, 2);
  const floor = BROOK_FLOOR * wid, bank = BROOK_BANK * wid;
  const cut = c.smooth(c.clamp((bank - d) / (bank - floor), 0, 1));
  return { d, cut, ice: d < floor + 0.35 };
}

/** The sledging hills, PLACED rather than grown from noise: a hill has a top,
 *  a back and a run-out, and no octave sum produces a long even run-out. Each
 *  46 m cell gets at most one, at a hashed offset with a hashed radius and a
 *  hashed run direction; cells whose hill would land in the brook are left
 *  empty. Returns the bump and whether the point is on a sledge run. */
function hillAt(x, z, c) {
  const gx0 = Math.floor(x / HILL_CELL), gz0 = Math.floor(z / HILL_CELL);
  let h = 0, run = false;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const gx = gx0 + a, gz = gz0 + b;
      const s = c.seed + HILL_SEED;
      if (c.hash2(gx, gz, s) > 0.68) continue;       // a third of the cells stay open snow
      const px = (gx + 0.25 + 0.5 * c.hash2(gx, gz, s + 1)) * HILL_CELL;
      const pz = (gz + 0.25 + 0.5 * c.hash2(gx, gz, s + 2)) * HILL_CELL;
      const R = 10 + 4 * c.hash2(gx, gz, s + 3);
      const dx = x - px, dz = z - pz;
      if (dx * dx + dz * dz > (2.3 * R) * (2.3 * R)) continue;
      if (brookAt(px, pz, c).d < R + 8) continue;      // never in the brook
      const ang = 6.2832 * c.hash2(gx, gz, s + 4);
      const rx = Math.cos(ang), rz = Math.sin(ang);
      const al = dx * rx + dz * rz;                    // along the run-out
      const pe = -dx * rz + dz * rx;                   // across it
      const Ra = al > 0 ? R * 2.0 : R * 0.85;          // long run-out, short back
      const d = Math.sqrt((al / Ra) * (al / Ra) + (pe / R) * (pe / R));
      if (d >= 1) continue;
      h += c.smooth(c.clamp((1 - d) / 0.88, 0, 1));
      /* Three packed runs fanning down the run-out from just below the top,
       * each about 2 m wide: the line every sledge takes. At 1.4 m they were
       * one facet wide at the default pitch and vanished into the snow. */
      if (!run && al > R * 0.12 && d < 0.97) {
        for (const off of [-0.3, 0, 0.3]) {
          const tx = rx * Math.cos(off) - rz * Math.sin(off);
          const tz = rx * Math.sin(off) + rz * Math.cos(off);
          if (dx * tx + dz * tz > 0 && Math.abs(-dx * tz + dz * tx) < 1.0) { run = true; break; }
        }
      }
    }
  }
  return { h: Math.min(h, 1), run };
}

/** The fir knolls: gated, so the kit adds nothing over most of the block. */
function knollAt(x, z, c) {
  const n = c.fbm(x / 27, z / 27, c.seed + 523, 3);
  return c.smooth(c.clamp((n - 0.66) / 0.2, 0, 1));
}

/** The tree wells: on a jittered lattice, only where a knoll has risen, and
 *  wider as the snow thins. Returns 0..1, 1 at the bottom of a well.
 *
 *  First painted as bare needle litter, and that read wrong: with no tree
 *  standing in it yet, a brown 1 m dot is a hole in the snow with mud in it,
 *  and the knolls came out speckled with dirt. A real tree well is a soft
 *  hollow in the snow under the fir's skirt, in its shadow — so it is a
 *  dimple painted in shadowed snow, and it still reads as a dimple when the
 *  composer has not planted the fir yet. */
function wellAt(x, z, c, rw) {
  const gx0 = Math.floor(x / WELL_CELL), gz0 = Math.floor(z / WELL_CELL);
  let w = 0;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      const gx = gx0 + a, gz = gz0 + b;
      if (c.hash2(gx, gz, c.seed + 531) > 0.5) continue;
      const px = (gx + 0.2 + 0.6 * c.hash2(gx, gz, c.seed + 532)) * WELL_CELL;
      const pz = (gz + 0.2 + 0.6 * c.hash2(gx, gz, c.seed + 533)) * WELL_CELL;
      if (knollAt(px, pz, c) < 0.45) continue;
      const dx = x - px, dz = z - pz;
      const d = Math.sqrt(dx * dx + dz * dz) / rw;
      if (d < 1) w = Math.max(w, c.smooth(1 - d));
    }
  }
  return w;
}

/** The drifts: a sawtooth along the wind, gentle ramp then a short steep lee,
 *  warped so the crests wander, and gated on a broad mass so they come in
 *  fields with level snow between. Returns height 0..1 and whether this point
 *  is on a lee face. */
function driftAt(x, z, c) {
  const mass = c.smooth(c.clamp((c.fbm(x / 36, z / 36, c.seed + 619, 2) - 0.53) / 0.2, 0, 1));
  if (mass <= 0) return { h: 0, lee: false };
  const u = x * WIND_COS + z * WIND_SIN;
  const v = -x * WIND_SIN + z * WIND_COS;
  const warp = 7 * (c.fbm(x / 23, z / 23, c.seed + 620, 2) - 0.5);
  const ph = ((((u + warp) / DRIFT_P) % 1) + 1) % 1;
  const top = 1 - DRIFT_LEE;
  const prof = ph < top ? c.smooth(ph / top) : c.smooth((1 - ph) / DRIFT_LEE);
  const along = 0.55 + 0.45 * c.fbm(v / 17, 2.3, c.seed + 621, 2);   // crests vary in height
  const h = mass * prof * along;
  return { h, lee: ph >= top + 0.02 && h > 0.3 };
}

/* ------------------------------------------------------------- the outline */

/* THE ISLAND IS CUT ALONG A CURVE (kit judge, 2026-11-24).
 *
 * The core keeps or drops whole quads, so its outline is a staircase at the
 * vertex pitch. At span 3 that pitch is 2 m and the rim and the skirt under it
 * stepped in 2 m notches on every side and in both low views. So this module
 * cuts the island itself: the same irregular shape the core's islandMask draws,
 * taken as a polar outline R(bearing) about the block middle and clipped through
 * the triangles along that curve, so the rim is a smooth line at any span and
 * any detail, and the side drops straight from it.
 *
 * Drawn round the mask's zero line plus 0.3 of its ramp, which is about where
 * the old "any corner inside" staircase reached, so nothing the composer stood
 * near the old rim ends up over the edge. Bearings where the mask doubles back
 * on itself take the outermost crossing and are closed over 5 degrees, so the
 * outline is one loop with no slots in it.
 *
 * Knob-free (block place, size and seed), so it is cached. */
const _outlines = new Map();
function outlineOf(cx, cz, W, seed) {
  const key = [cx, cz, W, seed].join(',');
  let o = _outlines.get(key);
  if (o) return o;
  const NA = 720, H = CHUNK / 2;
  const f = (u, v) => 0.48 + fbm(u / 17, v / 17, (seed | 0) + 4241, 3) * 0.34
    - Math.sqrt((u - H) * (u - H) + (v - H) * (v - H)) / H + 0.3 * 0.09;
  const raw = new Float64Array(NA);
  for (let a = 0; a < NA; a++) {
    const th = (a / NA) * Math.PI * 2, ca = Math.cos(th), sa = Math.sin(th);
    const at = (r) => f(H + ca * r * H, H + sa * r * H);
    const rMax = 0.97 / Math.max(Math.abs(ca), Math.abs(sa));
    let r = rMax;
    while (r > 0.25 && at(r) < 0) r -= 0.01;
    let lo = r, hi = Math.min(rMax, r + 0.01);
    for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (at(m) >= 0) lo = m; else hi = m; }
    raw[a] = lo;
  }
  const ring = (src, half, op) => {
    const out = new Float64Array(NA);
    for (let a = 0; a < NA; a++) {
      let v = op === 'max' ? -Infinity : 0;
      for (let k = -half; k <= half; k++) {
        const s = src[(a + k + NA) % NA];
        v = op === 'max' ? Math.max(v, s) : v + s;
      }
      out[a] = op === 'max' ? v : v / (2 * half + 1);
    }
    return out;
  };
  const R = ring(ring(raw, 10, 'max'), 6, 'mean');
  /** Metres INSIDE the outline at a block-local point, along the bearing from
   *  the middle: positive on the island, negative off it. Unclamped, so a cut
   *  between two vertices lands where the curve actually crosses. */
  const inside = (lx, lz) => {
    const u = (lx * CHUNK) / W - H, v = (lz * CHUNK) / W - H;
    let q = (Math.atan2(v, u) / (Math.PI * 2)) * NA;
    if (q < 0) q += NA;
    const a0 = Math.floor(q) % NA, fr = q - Math.floor(q);
    const Rq = R[a0] + (R[(a0 + 1) % NA] - R[a0]) * fr;
    return (Rq - Math.sqrt(u * u + v * v) / H) * (W / 2);
  };
  o = { R, inside };
  _outlines.set(key, o);
  return o;
}

/* -------------------------------------------------------------- the factory */

export function createAsset(o = {}) {
  const p = {};
  for (const k of Object.keys(params)) p[k] = o[k] !== undefined ? o[k] : params[k].default;
  const cw = COLORWAYS[p.colorway] ?? COLORWAYS['fresh-snowfall'];
  for (const z of ZONES) if (o[z + 'Color'] === undefined) p[z + 'Color'] = cw[z];

  // Vertex colour is LINEAR; the hex above is sRGB. THREE.Color converts.
  const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const col = {};
  for (const z of ZONES) col[z] = rgb(p[z + 'Color']);

  /* A wide, nearly level field at about +15 m: the shared field falls only a
   * few metres across the whole 128 m block, which is what a village green and
   * the field at the end of a suburban road are, and it leaves the kit's own
   * landforms — the hill, the knolls, the drifts and the brook — as the only
   * relief in the picture. Nowhere near sea level, so no shore. */
  const cx = o.cx ?? 5, cz = o.cz ?? 1;
  const seed = o.seed ?? 1;
  const res = Number(p.res);
  const relief = Number(p.relief);
  const snow = clampNum(Number(p.snow), 0, 1);

  const kH = Number(p.hills), kK = Number(p.knolls), kD = Number(p.drifts);
  const kW = Number(p.brook), kT = Number(p.terrace);

  const HILL_H = 4.5 * relief * kH;
  const KNOLL_H = 2.0 * relief * kK;
  const DRIFT_H = 1.2 * relief * kD * (0.25 + 0.75 * snow);
  const BROOK_D = 2.0 * relief * kW * (1 - 0.35 * snow);
  /* Tree wells are wider where the snow is thin and deeper where it is deep. */
  const wellR = 0.9 + 0.8 * (1 - snow);
  const WELL_D = (0.25 + 0.4 * snow) * relief * Math.min(kK, 1);
  /* Squared, not linear: at 1.4 the default snow still left the knoll tops
   * blotched with bare ground the size of a car, which read as mud. Now a
   * foot of fresh snow shows almost nothing and the patches only open up as a
   * buyer drags the snow down towards a dusting. Even squared, 0.6 still left
   * a car-sized brown patch on every hilltop, so the cover is complete from
   * 0.7 up and only thins below that. */
  const thin = Math.max(0, 1 - snow / 0.7);
  const bareThr = 0.55 * thin * thin;

  const W = CHUNK * clampNum(Math.round(Number(p.span)), 1, 4);
  const padBlend = 3;
  const padMax = Math.max(0, Math.floor((W - 2 * (SKIRT + padBlend) - 2) / STEP)) * STEP;
  const padSize = Math.min(Math.round(Number(p.pad)) * STEP, padMax);
  const pcx = cx * CHUNK + W / 2, pcz = cz * CHUNK + W / 2;
  const ownPads = padSize > 0 ? [{ x: pcx, z: pcz, w: padSize, d: padSize }] : [];
  const onSquare = (x, z) => padSize > 0 && Math.abs(x - pcx) < padSize / 2 && Math.abs(z - pcz) < padSize / 2;
  /* The knolls are held back from the square. Levelled straight through one,
   * the square came out with a 2 m cut bank along one side, steep enough to
   * paint as bare rock: a quarry face beside the village tree. Ramping the knoll
   * down over the 8 m outside the pad's own blend leaves the square standing in
   * open snow, which is where a village would have put it. */
  const squareHold = (x, z) => {
    if (padSize <= 0) return 1;
    const d = Math.max(Math.abs(x - pcx), Math.abs(z - pcz)) - padSize / 2 - padBlend;
    return smoothNum(clampNum(d / 8, 0, 1));
  };

  /* Heights only: the core builds the surface from these, and this module paints
   * it (see THE PAINT), because what colour a face is depends on how much of its
   * landform the clearing and the pads left standing, which the core's
   * last-wins paint cannot know. */
  const features = [
    {
      name: 'fir-knoll',
      height: (x, z, c) => (KNOLL_H > 0
        ? (knollAt(x, z, c) * KNOLL_H - wellAt(x, z, c, wellR) * WELL_D) * (1 - brookAt(x, z, c).cut) * squareHold(x, z)
        : 0),
    },
    {
      name: 'snow-drift',
      height: (x, z, c) => (DRIFT_H > 0 ? driftAt(x, z, c).h * DRIFT_H * (1 - brookAt(x, z, c).cut) : 0),
    },
    {
      name: 'sledging-hill',
      height: (x, z, c) => (HILL_H > 0 ? hillAt(x, z, c).h * HILL_H : 0),
    },
    {
      name: 'frozen-brook',
      height: (x, z, c) => (BROOK_D > 0 ? -brookAt(x, z, c).cut * BROOK_D : 0),
    },
  ];

  /* Relief bands: open snow is everywhere the kit added nothing or raised
   * something, and only ground genuinely dug a metre below the floor is in
   * blue shadow. */
  const datum = baseHeight((cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK, seed);
  const bands = [
    { upTo: -1.0, color: col.shade },
    { upTo: Infinity, color: col.snow },
  ];

  const island = p.edges === 'island';
  /* THE CORE'S BASE PLATE IS SWITCHED OFF. In island mode it clamps the ground
   * to its slab floor plus 40 cm, which with this kit's 2.5 m slab was the field
   * minus 2.1 m: no clearing or pad could cut a level town shelf deeper than that,
   * and a shelf asked for below it came out as a sloping floor following the
   * world (kit judge, 2026-11-24). The core is handed a floor so deep it never
   * binds, and the slab under the island is hung below whichever is lower, the
   * field or the finished ground (see THE RIM). */
  const SLAB_D = 2.5;           // metres of slab under the shared field
  const SLAB_MIN = 1.2;         // and never thinner than this under the ground itself

  const t = buildChunk({
    pads: [...ownPads, ...(o.pads ?? [])],
    flats: o.flats ?? 0,
    flatSize: o.flatSize,
    flatSnap: o.flatSnap ?? STEP,
    cx, cz, seed, res,
    span: Number(p.span),
    edges: p.edges,
    flatten: Number(p.flatten),
    erosion: Number(p.erosion),
    features,
    /* Module stepping on the ACCUMULATED height, held off the ice so a stepped
     * brook does not become a flight of frozen ponds. */
    shape: kT > 0 ? (h, x, z, c) => {
      const hold = kW > 0.05 ? brookAt(x, z, c).cut : 0;
      return c.lerp(h, Math.round(h / STEP) * STEP, kT * (1 - hold));
    } : null,
    bands,
    bandBy: 'relief',
    cliff: col.rock,
    cliffAngle: 52,
    water: null,     // the water here is frozen, and ice is a floor, not a plane
    padBlend,
    skirtDepth: 1000,
  });

  const ox = cx * CHUNK, oz = cz * CHUNK;
  const ctx0 = { seed, hash2, vnoise, fbm, ridge, baseHeight, clamp: clampNum, smooth: smoothNum, lerp: (a, b, s) => a + (b - a) * s };

  /* ============================================================ THE PAINT
   *
   * `flatten` and the pads LEVEL the ground, and paint has to follow. The core
   * paints features last-wins from their own fields, so a brook levelled out of
   * existence still printed its ice ribbon flat across the clearing, with its
   * shadowed banks either side, and the drift lees and sledge runs did the same:
   * the only way to get a clean town site was to zero every landform knob (kit
   * judge, 2026-11-24). Here each landform's paint is gated on how much of its
   * height survived: the clearing's own weight (the core's arithmetic, repeated)
   * and every resolved pad's. Past half levelled, the ground is open snow. */
  const FEATHER = 0.22;
  const flatMax = Math.max(0, (W / 2 - SKIRT - 2) / (W / 2)) - FEATHER;
  const flatR = Math.min(clampNum(Number(p.flatten), 0, 1) * 0.95, flatMax);
  const fcx = ox + W / 2, fcz = oz + W / 2;
  const flatW = (x, z) => {
    if (flatR <= 0) return 0;
    const dx = (x - fcx) / (W / 2), dz = (z - fcz) / (W / 2);
    const m = smoothNum(clampNum((flatR + FEATHER - Math.sqrt(dx * dx + dz * dz)) / FEATHER, 0, 1));
    return island ? m : m * skirtWeight(x - ox, z - oz, W);
  };
  const allPads = t.pads ?? [];
  const keepAt = (x, z) => {
    let k = 1 - flatW(x, z);
    for (const pd of allPads) {
      const w = padWeight(x, z, pd, padBlend);
      if (w > 0) k *= 1 - w;
    }
    return k;
  };
  const cliffCos = Math.cos((52 * Math.PI) / 180);

  // Zones, as indices into one tone table so the rim can reuse them.
  const Z = { snow: 0, shade: 1, trodden: 2, ice: 3, ground: 4, rock: 5 };
  const tone = [col.snow, col.shade, col.trodden, col.ice, col.ground, col.rock];

  function zoneAt(x, z, h, ny) {
    // The village square over everything: levelled ground people walked on.
    if (onSquare(x, z)) return Z.trodden;
    const keep = keepAt(x, z);
    const standing = keep > 0.5;
    const rel = h - baseHeight(x, z, seed);
    if (standing) {
      // The brook last of the landforms: ice is flat and nothing lies on it.
      if (BROOK_D > 0.2) {
        const b = brookAt(x, z, ctx0);
        if (b.ice) return Z.ice;
        if (b.cut > 0.3) return Z.shade;
      }
      if (kH > 0.15 && HILL_H > 0 && hillAt(x, z, ctx0).run) return Z.trodden;
      if (DRIFT_H > 0.25 && brookAt(x, z, ctx0).cut < 0.2 && driftAt(x, z, ctx0).lee) return Z.shade;
      if (kK > 0.15 && KNOLL_H > 0 && wellAt(x, z, ctx0, wellR) > 0.25) return Z.shade;
    }
    /* Where the cover is thin: keyed to how far the ground stands ABOVE the
     * natural floor, because it is the exposed rises the wind scours. Minus a
     * margin, because fbm CLAMPS and a few percent of it sits at exactly 0. A
     * levelled shelf is not a rise, however high above the field it was set. */
    if (bareThr > 0.04) {
      const expo = clampNum((rel * keep) / 2.5, 0, 1);
      const n = fbm(x / 7, z / 7, seed + 707, 2);
      if (n < bareThr * (0.15 + 0.85 * expo) - 0.04) return Z.ground;
    }
    if (ny < cliffCos) return Z.rock;
    // A level shelf cut below the field is a town site, not a hollow in shadow.
    return standing && rel <= -1.0 ? Z.shade : Z.snow;
  }

  /* Neighbour blending, for a block laid against another kit's: the same
   * half-weight mix toward the neighbour's tone at the mirrored point that the
   * core does, done here because the core's pass never sees these faces. */
  const blend = o.blend ?? null, blendW = blend ? (blend.width ?? 14) : 0;
  function blended(c, wx, wz) {
    if (!blend || blendW <= 0) return c;
    const lx = wx - ox, lz = wz - oz;
    let out = c;
    for (const [side, d, mx, mz] of [
      ['west', lx, 2 * ox - wx, wz], ['east', W - lx, 2 * (ox + W) - wx, wz],
      ['north', lz, wx, 2 * oz - wz], ['south', W - lz, wx, 2 * (oz + W) - wz],
    ]) {
      const other = blend[side];
      if (!other || d >= blendW || d < 0) continue;
      const tc = typeof other === 'function' ? other(mx, mz) : other;
      if (!tc) continue;
      const w = 0.5 * smoothNum(1 - d / blendW);
      out = [out[0] + (tc[0] - out[0]) * w, out[1] + (tc[1] - out[1]) * w, out[2] + (tc[2] - out[2]) * w];
    }
    return out;
  }

  /* ============================================================== THE RIM
   *
   * The top is the core's own vertex grid, read back through heightAt (which is
   * the core's sampleHeight exactly, the plate being off), so a tile block's
   * boundary vertices are the shared field to the bit. On an island the grid is
   * clipped along the outline: a triangle wholly inside is kept, one wholly
   * outside is dropped, and one the curve crosses is cut where the curve crosses
   * its edges. Cut points are cached per edge so both triangles on an edge share
   * them, and pinned 5% clear of a corner so no face is a sliver. */
  const R = t.res, N = Math.round(W / R), S = N + 1;
  const VX = [], VY = [], VZ = [];
  const addV = (x, y, z) => { VX.push(x); VY.push(y); VZ.push(z); return VX.length - 1; };
  const gridV = new Int32Array(S * S).fill(-1);
  const gv = (q) => {
    let v = gridV[q];
    if (v < 0) {
      const i = q % S, j = (q - i) / S, x = ox + i * R, z = oz + j * R;
      v = addV(x, t.heightAt(x, z), z);
      gridV[q] = v;
    }
    return v;
  };
  const tris = [];
  const KEY = 4194304;
  const rimV = new Set();
  if (island) {
    const out = outlineOf(cx, cz, W, seed);
    const M = new Float64Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) M[j * S + i] = out.inside(i * R, j * R);
    const pin = (s) => (s < 0.05 ? 0.05 : s > 0.95 ? 0.95 : s);
    const cut = new Map();
    const rim = (qa, qb) => {
      const lo = Math.min(qa, qb), hi = Math.max(qa, qb), k = lo * KEY + hi;
      let v = cut.get(k);
      if (v === undefined) {
        const s = pin(M[lo] / (M[lo] - M[hi]));
        const a = gv(lo), b = gv(hi);
        v = addV(VX[a] + (VX[b] - VX[a]) * s, VY[a] + (VY[b] - VY[a]) * s, VZ[a] + (VZ[b] - VZ[a]) * s);
        cut.set(k, v);
        rimV.add(v);
      }
      return v;
    };
    const clip = (q0, q1, q2) => {
      const q = [q0, q1, q2], inn = q.map((g) => M[g] >= 0);
      const n = inn[0] + inn[1] + inn[2];
      if (n === 0) return;
      if (n === 3) { tris.push(gv(q0), gv(q1), gv(q2)); return; }
      const k = inn[1] === inn[2] ? 0 : inn[0] === inn[2] ? 1 : 2;   // the odd corner out
      const L = q[k], B = q[(k + 1) % 3], C = q[(k + 2) % 3];
      const P = rim(L, B), Q = rim(L, C);
      if (n === 1) tris.push(gv(L), P, Q);                       // only that corner is in
      else tris.push(P, gv(B), gv(C), P, gv(C), Q);              // only that corner is out
    };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * S + i, b = a + S, c = a + S + 1, d = a + 1;
        if (Math.max(M[a], M[b], M[c], M[d]) < 0) continue;
        clip(a, b, c);
        clip(a, c, d);
      }
    }
  } else {
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * S + i, b = a + S, c = a + S + 1, d = a + 1;
        tris.push(gv(a), gv(b), gv(c), gv(a), gv(c), gv(d));
      }
    }
  }

  // One flat zone per top face, from its own centroid and normal (the house look).
  const outT = [], outZ = [];
  const put = (a, b, c, zn) => { outT.push(a, b, c); outZ.push(zn); };
  for (let k = 0; k < tris.length; k += 3) {
    const a = tris[k], b = tris[k + 1], c = tris[k + 2];
    const ux = VX[b] - VX[a], uy = VY[b] - VY[a], uz = VZ[b] - VZ[a];
    const wx = VX[c] - VX[a], wy = VY[c] - VY[a], wz = VZ[c] - VZ[a];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    put(a, b, c, zoneAt((VX[a] + VX[b] + VX[c]) / 3, (VZ[a] + VZ[b] + VZ[c]) / 3, (VY[a] + VY[b] + VY[c]) / 3, ny / len));
  }
  const topF = outZ.length;

  const Z_SIDE = Z.rock, Z_UNDER = Z.ground;
  if (island) {
    /* The slab floor: SLAB_D under the shared field, or SLAB_MIN under the
     * ground itself where the ground has been cut lower than that, so a deep
     * clearing or pad takes the slab down with it instead of being stopped by
     * it. Per vertex, so wall feet and underside share every corner. */
    const floorY = (v) => Math.min(baseHeight(VX[v], VZ[v], seed) - SLAB_D, VY[v] - SLAB_MIN);
    const LIP = 0.35;             // the snow cover, seen in section at the top of the side
    const foot = new Map(), lip = new Map();
    const footV = (v) => {
      let w = foot.get(v);
      if (w === undefined) { w = addV(VX[v], floorY(v), VZ[v]); foot.set(v, w); }
      return w;
    };
    const lipV = (v) => {
      let w = lip.get(v);
      if (w === undefined) { w = addV(VX[v], VY[v] - LIP, VZ[v]); lip.set(v, w); }
      return w;
    };
    const has = new Set();
    for (let f = 0; f < topF; f++) for (let e = 0; e < 3; e++) has.add(outT[f * 3 + e] * KEY + outT[f * 3 + (e + 1) % 3]);
    /* The side drops STRAIGHT from the curved rim, so it reads as a clean slab
     * cut out of the world. Its top 35 cm is the ground's own cover in section
     * (fresh, shadowed or trodden snow, or the thin patch); bare rock is the
     * side colour all the way up, because it IS the side. */
    for (let f = 0; f < topF; f++) {
      const zf = outZ[f];
      const lipZ = zf === Z.rock ? Z_SIDE : zf === Z.ice ? Z.shade : zf;
      for (let e = 0; e < 3; e++) {
        const u = outT[f * 3 + e], v = outT[f * 3 + (e + 1) % 3];
        if (has.has(v * KEY + u)) continue;
        const uL = lipV(u), vL = lipV(v), uF = footV(u), vF = footV(v);
        put(u, uL, vL, lipZ); put(u, vL, v, lipZ);
        put(uL, uF, vF, Z_SIDE); put(uL, vF, vL, Z_SIDE);
      }
    }
    // The underside: the clipped top again, at the floor and facing down.
    for (let f = 0; f < topF; f++) {
      put(footV(outT[f * 3]), footV(outT[f * 3 + 2]), footV(outT[f * 3 + 1]), Z_UNDER);
    }
  }

  const pos = new Float32Array(outT.length * 3), colA = new Float32Array(outT.length * 3);
  for (let f = 0; f < outZ.length; f++) {
    const a = outT[f * 3], b = outT[f * 3 + 1], c = outT[f * 3 + 2];
    let rgbF = tone[outZ[f]];
    if (blend && f < topF) rgbF = blended(rgbF, (VX[a] + VX[b] + VX[c]) / 3, (VZ[a] + VZ[b] + VZ[c]) / 3);
    for (let q = 0; q < 3; q++) {
      const v = outT[f * 3 + q], at = (f * 3 + q) * 3;
      pos[at] = VX[v]; pos[at + 1] = VY[v]; pos[at + 2] = VZ[v];
      colA[at] = rgbF[0]; colA[at + 1] = rgbF[1]; colA[at + 2] = rgbF[2];
    }
  }

  /* What this kit paints at a point, for a neighbour to blend toward: the same
   * zones as the mesh, with the slope taken over one pitch either way. */
  const colorAt = (wx, wz) => {
    const h = t.heightAt;
    const hx = (h(wx + R, wz) - h(wx - R, wz)) / (2 * R), hz = (h(wx, wz + R) - h(wx, wz - R)) / (2 * R);
    return tone[zoneAt(wx, wz, h(wx, wz), 1 / Math.sqrt(1 + hx * hx + hz * hz))];
  };

  /* The core's scatter and flat-area queries filter by its own island mask; the
   * island is now this module's outline, so their answers are held to it too. */
  const insideW = island ? ((wx, wz) => outlineOf(cx, cz, W, seed).inside(wx - ox, wz - oz)) : () => Infinity;
  const scatter = (n, opt = {}) => t.scatter(n * 2, opt).filter((s) => insideW(s.x, s.z) > 1.5).slice(0, n);
  const flatAreas = (opt = {}) => {
    const want = opt.count ?? 12;
    return t.flatAreas({ ...opt, count: want * 2 }).filter((a) => insideW(a.x, a.z) > a.size * 0.71 + 1).slice(0, want);
  };

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0,
  }));
  mesh.name = 'christmas-village-ground';

  const g = new THREE.Group();
  g.name = 'christmas-village-terrain';
  g.add(mesh);

  if (island) {
    const mid = t.width / 2;
    g.position.set(-(cx * CHUNK + mid), -t.heightAt(cx * CHUNK + mid, cz * CHUNK + mid), -(cz * CHUNK + mid));
  }

  g.userData.terrain = {
    chunk: CHUNK, span: t.span, width: t.width, groundColor: col.snow, colorAt, res, cx, cz, seed, edges: p.edges, datum,
    params: { ...p },
    heightAt: t.heightAt, slopeAt: t.slopeAt, scatter, seam: t.seam, pads: t.pads,
    flatAreas, profile: t.profile,
    // Metres inside the island's outline at a world point (Infinity on a tile).
    insideAt: insideW,
  };
  return g;
}

/** The core keeps its own `clamp` private, and the pad cap needs one before
 *  buildChunk has handed a context back. */
function clampNum(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function smoothNum(t) { return t * t * (3 - 2 * t); }

export default createAsset;
