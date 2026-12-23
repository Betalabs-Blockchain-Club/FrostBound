import { ROADS, type Point } from "../townPlan.js";

/** A spot off the road, and where it joins the walking network. */
export interface Anchor {
  point: Point;
  /** Nearest point on the network, and the edge it lies on. */
  foot: Point;
  edge: number;
}

interface Edge {
  a: number;
  b: number;
  width: number;
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function project(p: Point, a: Point, b: Point): Point {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1),
    ),
  );
  return [a[0] + dx * t, a[1] + dz * t];
}

/** Walkers circle the square on this ring; avenues end on it. */
const SQUARE_RING: readonly Point[] = Array.from({ length: 17 }, (_, i) => {
  const angle = ((i % 16) / 16) * Math.PI * 2;
  return [Math.cos(angle) * 10, Math.sin(angle) * 10] as const;
});

/** Where two segments cross, if they do. */
function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [rx, rz, sx, sz] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / denom;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / denom;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return [a[0] + rx * t, a[1] + rz * t];
}

export interface Network {
  anchor: (point: Point) => Anchor | null;
  /** Waypoints from one anchor to another, keeping to the right-hand verge. */
  route: (from: Anchor, to: Anchor) => Point[];
}

export function createNetwork(
  open: (x: number, z: number) => boolean,
): Network {
  const segments = [
    ...ROADS.flatMap(({ points, width }) =>
      points.slice(1).map((b, i) => ({ a: points[i]!, b, width })),
    ),
    ...SQUARE_RING.slice(1).map((b, i) => ({
      a: SQUARE_RING[i]!,
      b,
      width: 2,
    })),
  ];
  // Road ends on the square join the nearest point of the ring.
  for (const { points } of ROADS)
    for (const end of [points[0]!, points.at(-1)!]) {
      if (Math.hypot(...end) > 11) continue;
      const nearest = [...SQUARE_RING].sort(
        (p, q) => distance(p, end) - distance(q, end),
      )[0]!;
      if (distance(nearest, end) > 0.05)
        segments.push({ a: end, b: nearest, width: 2 });
    }

  const nodes: Point[] = [];
  const nodeAt = (p: Point) => {
    const found = nodes.findIndex((n) => distance(n, p) < 0.15);
    return found >= 0 ? found : nodes.push(p) - 1;
  };
  const edges: Edge[] = [];
  for (const segment of segments) {
    const cuts: Point[] = [segment.a, segment.b];
    for (const other of segments) {
      if (other === segment) continue;
      const hit = crossing(segment.a, segment.b, other.a, other.b);
      if (hit) cuts.push(hit);
      for (const end of [other.a, other.b])
        if (distance(project(end, segment.a, segment.b), end) < 0.1)
          cuts.push(end);
    }
    cuts.sort((p, q) => distance(segment.a, p) - distance(segment.a, q));
    const ids = cuts.map(nodeAt);
    for (let i = 1; i < ids.length; i++)
      if (ids[i] !== ids[i - 1])
        edges.push({ a: ids[i - 1]!, b: ids[i]!, width: segment.width });
  }

  // All-pairs shortest paths: the network is small and never changes.
  const size = nodes.length;
  const cost = nodes.map(() => new Array<number>(size).fill(Infinity));
  const hop = nodes.map(() => new Array<number>(size).fill(-1));
  for (let i = 0; i < size; i++) cost[i]![i] = 0;
  for (const { a, b } of edges) {
    cost[a]![b] = cost[b]![a] = distance(nodes[a]!, nodes[b]!);
    hop[a]![b] = b;
    hop[b]![a] = a;
  }
  for (let k = 0; k < size; k++)
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++)
        if (cost[i]![k]! + cost[k]![j]! < cost[i]![j]!) {
          cost[i]![j] = cost[i]![k]! + cost[k]![j]!;
          hop[i]![j] = hop[i]![k]!;
        }

  const clear = (a: Point, b: Point) => {
    const steps = Math.max(1, Math.ceil(distance(a, b) / 0.15));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!open(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        return false;
    }
    return true;
  };

  const anchor = (point: Point): Anchor | null => {
    const feet = edges
      .map(({ a, b }, edge) => ({
        edge,
        foot: project(point, nodes[a]!, nodes[b]!),
      }))
      .sort((p, q) => distance(point, p.foot) - distance(point, q.foot));
    const joined = feet.slice(0, 6).find(({ foot }) => clear(point, foot));
    return joined ? { point, ...joined } : null;
  };

  /** Shift the on-road part sideways so opposing walkers pass each other. */
  const keepRight = (path: Point[], width: number): Point[] => {
    const offset = Math.max(0, width / 2 - 0.7);
    return path.map((p, i) => {
      const before = path[i - 1] ?? p;
      const after = path[i + 1] ?? p;
      const [dx, dz] = [after[0] - before[0], after[1] - before[1]];
      const length = Math.hypot(dx, dz);
      if (!length) return p;
      // The ring round the square is narrow, whatever road led to it.
      const here = Math.hypot(...p) < 11 ? Math.min(offset, 0.3) : offset;
      const side: Point = [
        p[0] - (dz / length) * here,
        p[1] + (dx / length) * here,
      ];
      return open(...side) ? side : p;
    });
  };

  const route = (from: Anchor, to: Anchor): Point[] => {
    const [start, goal] = [edges[from.edge]!, edges[to.edge]!];
    let road: Point[] = [from.foot, to.foot];
    if (from.edge !== to.edge) {
      let best = { cost: Infinity, a: start.a, b: goal.a };
      for (const a of [start.a, start.b])
        for (const b of [goal.a, goal.b]) {
          const total =
            distance(from.foot, nodes[a]!) +
            cost[a]![b]! +
            distance(nodes[b]!, to.foot);
          if (total < best.cost) best = { cost: total, a, b };
        }
      const ids = [best.a];
      while (ids.at(-1) !== best.b) ids.push(hop[ids.at(-1)!]![best.b]!);
      road = [from.foot, ...ids.map((id) => nodes[id]!), to.foot];
    }
    return [
      from.point,
      ...keepRight(road, Math.min(start.width, goal.width)),
      to.point,
    ];
  };

  return { anchor, route };
}
