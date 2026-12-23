import { describe, expect, it } from "vitest";
import {
  BEDSIDE,
  REST_SECONDS,
  WALK_SECONDS,
  bedFrame,
  sleepPose,
} from "./bed.js";

describe("going to bed", () => {
  it("walks over, lies down and only then counts as asleep", () => {
    expect(bedFrame("going", 0.5).action).toBe("walk");
    expect(bedFrame("going", WALK_SECONDS + 0.1)).toMatchObject({
      action: "sleep",
      phase: "going",
      x: BEDSIDE.x,
    });
    expect(bedFrame("going", WALK_SECONDS + REST_SECONDS).phase).toBe("asleep");
    expect(sleepPose("sleep", REST_SECONDS)).toMatchObject({
      lie: 1,
      asleep: true,
    });
  });

  it("gets up, walks back and ends standing", () => {
    expect(bedFrame("waking", 0.1).action).toBe("wake");
    expect(bedFrame("waking", REST_SECONDS + 0.5).action).toBe("walk");
    expect(bedFrame("waking", REST_SECONDS + WALK_SECONDS)).toMatchObject({
      action: "idle",
      phase: "up",
      x: 0,
      z: 0,
    });
  });
});
