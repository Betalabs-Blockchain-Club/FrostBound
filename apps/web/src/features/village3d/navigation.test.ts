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
