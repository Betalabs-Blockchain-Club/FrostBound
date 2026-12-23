import { describe, expect, it } from "vitest";
import { ensureMoveInputs } from "./moveInput.js";

describe("starting walking input", () => {
  it("sets all four directions to zero on a fresh canvas", () => {
    const input: DOMStringMap = {};
    ensureMoveInputs(input);
    expect(input).toEqual({
      moveForward: "0",
      moveBackward: "0",
      moveLeft: "0",
      moveRight: "0",
    });
  });

  it("keeps input that is already live when the scene mounts late", () => {
    const input: DOMStringMap = { moveRight: "0.88", moveForward: "1" };
    ensureMoveInputs(input);
    expect(input.moveRight).toBe("0.88");
    expect(input.moveForward).toBe("1");
    expect(input.moveLeft).toBe("0");
    expect(input.moveBackward).toBe("0");
  });
});
