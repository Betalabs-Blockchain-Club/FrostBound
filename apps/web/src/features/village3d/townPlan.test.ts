import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy } from "./navigation.js";
import { PLAZA_RADIUS, ROADS, placeAuthored, type Point } from "./townPlan.js";
import { testTown } from "./testTown.js";

const town = testTown();
const { composition } = town;
const { bounds, obstacles } = town.nav;
const open = (x: number, z: number) =>
  canOccupy(new Vector3(x, 0, z), bounds, obstacles);

const distanceToRoad = ([x, z]: Point, points: readonly Point[]) =>
  Math.min(
    ...points.slice(1).map(([bx, bz], i) => {
      const [ax, az] = points[i]!;
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)),
      );
      return Math.hypot(x - ax - dx * t, z - az - dz * t);
    }),
  );

const samples = (points: readonly Point[]): Point[] =>
  points.slice(1).flatMap(([bx, bz], i) => {
    const [ax, az] = points[i]!;
    const count = Math.ceil(Math.hypot(bx - ax, bz - az) * 2);
    return Array.from({ length: count + 1 }, (_, step): Point => [
      ax + ((bx - ax) * step) / count,
      az + ((bz - az) * step) / count,
    ]);
  });

const onSquare = ([x, z]: Point) => Math.hypot(x, z) <= PLAZA_RADIUS;

describe("town layout", () => {
  it("places every authored object", () => {
    const missed = composition.children.filter((child) => {
      const [x, , z] = child.userData.authored as number[];
      return placeAuthored(child.name, x!, z!) === undefined;
    });
    expect(missed.map((c) => `${c.name} ${c.userData.authored}`)).toEqual([]);
  });

  it("keeps separate groups from overlapping", () => {
    const items = [composition, town.additions, town.props].flatMap((root) =>
      root.children.flatMap((child, i) => {
        if (!child.visible || child.name === "front-yard-fir-tree") return [];
        const box = new Box3().setFromObject(child);
        if (box.isEmpty() || box.max.y - box.min.y <= 0.55) return [];
        const authored = child.userData.authored as number[] | undefined;
        // Objects moved together keep their authored arrangement.
        const group = authored
          ? `${(child.position.x - authored[0]!).toFixed(1)},${(child.position.z - authored[2]!).toFixed(1)}`
          : `${root.name}-${i}`;
        return [
          {
            label: `${child.name}@${child.position.x.toFixed(1)},${child.position.z.toFixed(1)}`,
            box,
            group,
          },
        ];
      }),
    );
    const clashes = items.flatMap((a, i) =>
      items
        .slice(i + 1)
        .filter(
          (b) =>
            a.group !== b.group &&
            a.box.min.x < b.box.max.x - 0.05 &&
            a.box.max.x > b.box.min.x + 0.05 &&
            a.box.min.z < b.box.max.z - 0.05 &&
            a.box.max.z > b.box.min.z + 0.05,
        )
        .map((b) => `${a.label} / ${b.label}`),
    );
    expect(clashes).toEqual([]);
  });

  it("joins every road into one network without dead ends", () => {
    const loose = ROADS.flatMap(({ points }, i) =>
      [points[0]!, points.at(-1)!].filter(
        (end) =>
          !onSquare(end) &&
          !ROADS.some(
            (other, j) => j !== i && distanceToRoad(end, other.points) < 0.1,
          ) &&
          // A loop meets itself.
          !(
            end[0] === points[0]![0] &&
            points[0]![0] === points.at(-1)![0] &&
            points[0]![1] === points.at(-1)![1]
          ),
      ),
    );
    expect(loose).toEqual([]);

    const reached = new Set([0]);
    for (const i of reached)
      ROADS.forEach(({ points }, j) => {
        const mine = samples(ROADS[i]!.points);
        const theirs = samples(points);
        const touch =
          mine.some((p) => distanceToRoad(p, points) < 0.3) ||
          theirs.some((p) => distanceToRoad(p, ROADS[i]!.points) < 0.3) ||
          (mine.some(onSquare) && theirs.some(onSquare));
        if (touch) reached.add(j);
      });
    expect(reached.size).toBe(ROADS.length);
  });

  it("leaves the roads clear to walk", () => {
    const blocked = ROADS.flatMap(({ points }) =>
      samples(points).filter(
        ([x, z]) => Math.hypot(x, z) > PLAZA_RADIUS && !open(x, z),
      ),
    );
    expect(blocked).toEqual([]);
  });

  it("lets the player walk from the square to every hotspot", () => {
    const step = 0.5;
    const seen = new Set<string>(["3,9"]);
    const queue: Point[] = [[3, 9]];
    for (const [x, z] of queue)
      for (const [dx, dz] of [
        [step, 0],
        [-step, 0],
        [0, step],
        [0, -step],
      ]) {
        const next: Point = [x + dx!, z + dz!];
        const key = next.join(",");
        if (!seen.has(key) && open(...next)) {
          seen.add(key);
          queue.push(next);
        }
      }
    const unreachable = town.locations
      .filter(({ location, bounds: box }) =>
        queue.every(
          ([x, z]) =>
            Math.hypot(
              Math.max(box.min.x - x, 0, x - box.max.x),
              Math.max(box.min.z - z, 0, z - box.max.z),
            ) > location.interactionRadius,
        ),
      )
      .map(({ location }) => location.id);
    expect(unreachable).toEqual([]);
  });
});
