import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy, movementDirection } from "./navigation.js";

describe("3D village navigation", () => {
  it("moves relative to camera orientation and normalizes diagonal input", () => {
    const direction = movementDirection(new Vector3(0, 0, -1), {
      forward: 1,
      strafe: 1,
    });

    expect(direction.x).toBeCloseTo(Math.SQRT1_2);
    expect(direction.z).toBeCloseTo(-Math.SQRT1_2);
    expect(direction.y).toBe(0);
  });

  it("blocks movement outside the terrain bounds and through solid obstacles", () => {
    const bounds = new Box3(new Vector3(-5, -2, -5), new Vector3(5, 5, 5));
    const wall = new Box3(new Vector3(1, 0, -1), new Vector3(2, 4, 1));

    expect(canOccupy(new Vector3(0, 0, 0), bounds, [wall])).toBe(true);
    expect(canOccupy(new Vector3(0.8, 0, 0), bounds, [wall])).toBe(false);
    expect(canOccupy(new Vector3(5, 0, 0), bounds, [])).toBe(false);
  });
});

describe("canOccupy with many obstacles", () => {
  // The straightforward version, kept here as the reference answer.
  const reference = (
    position: Vector3,
    bounds: Box3,
    obstacles: readonly Box3[],
    radius = 0.38,
    height = 1.65,
  ) => {
    if (
      position.x - radius < bounds.min.x ||
      position.x + radius > bounds.max.x ||
      position.z - radius < bounds.min.z ||
      position.z + radius > bounds.max.z
    )
      return false;
    const feet = position.y + 0.12;
    const head = position.y + height;
    return !obstacles.some(
      (box) =>
        box.max.y > feet &&
        box.min.y < head &&
        box.max.x > position.x - radius &&
        box.min.x < position.x + radius &&
        box.max.z > position.z - radius &&
        box.min.z < position.z + radius,
    );
  };
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  it("answers exactly as a plain scan does, including after the list grows", () => {
    const bounds = new Box3(new Vector3(-80, -5, -80), new Vector3(80, 20, 80));
    const obstacles: Box3[] = [];
    const add = (count: number) => {
      for (let i = 0; i < count; i += 1) {
        const x = (random() - 0.5) * 150;
        const z = (random() - 0.5) * 150;
        const w = random() < 0.05 ? 120 : 0.3 + random() * 5;
        const y = random() * 3;
        obstacles.push(
          new Box3(
            new Vector3(x, y, z),
            new Vector3(x + w, y + 0.5 + random() * 4, z + 0.3 + random() * 5),
          ),
        );
      }
    };
    add(800);
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 3000; i += 1) {
        const at = new Vector3(
          (random() - 0.5) * 170,
          random() * 2,
          (random() - 0.5) * 170,
        );
        const radius = random() < 0.2 ? 1.5 : 0.38;
        expect(canOccupy(at, bounds, obstacles, radius)).toBe(
          reference(at, bounds, obstacles, radius),
        );
      }
      add(50); // an obstacle added later (Frosty's) must be seen
    }
  });
});
