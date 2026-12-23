import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy } from "../navigation.js";
import { testTown } from "../testTown.js";
import { CAST, boardsDistance, createCast, overBoards } from "./cast.js";

const town = testTown();

/**
 * The rink tile is solid to the player, but skaters belong on it, and step on
 * and off through the open side.
 */
const onIce = (x: number, z: number) =>
  (x > -34 && x < -26 && z > 30.4 && z < 34.8) ||
  // Climbing in and out, over the southern boards.
  (Math.abs(x + 30) < 0.5 && z >= 34.8 && z < 35.2);
const open = (x: number, z: number) =>
  onIce(x, z) ||
  canOccupy(new Vector3(x, 0, z), town.nav.bounds, town.nav.obstacles);

describe("the kit's own figures", () => {
  it("are the eight in the scene, and leave nothing solid where they stood", () => {
    expect(town.cast.map((figure) => figure.userData.cast)).toEqual(
      CAST.map(({ key }) => key),
    );
    expect(new Set(town.cast).size).toBe(8);
    for (const { home } of CAST) expect(open(...home), home.join()).toBe(true);
  });

  it("skates well inside the boards, and climbs over to get in and out", () => {
    const cast = createCast();
    let crossings = 0;
    for (let t = 0; t < 600; t += 0.1) {
      cast.step(0.1);
      for (const agent of cast.agents) {
        if (agent.pose === "skate")
          expect(boardsDistance(agent.x, agent.z)).toBeGreaterThan(0.6);
        // Never at floor level where the wall stands.
        if (boardsDistance(agent.x, agent.z) < 0.1) {
          crossings += 1;
          expect(overBoards(agent.x, agent.z)).toBeGreaterThan(1.1);
          expect(Math.abs(agent.x + 30), agent.key).toBeLessThan(0.5);
        }
      }
    }
    expect(crossings).toBeGreaterThan(20);
  });

  it("each keep walking, acting and walking again, on clear ground", () => {
    const cast = createCast();
    const lives = cast.agents.map(() => ({
      walks: 0,
      moving: false,
      still: 0,
      longest: 0,
      tasks: new Set<string>(),
      at: "",
    }));
    const blocked = new Set<string>();
    let jump = 0;
    let before = cast.agents.map((a) => [a.x, a.z] as const);
    for (let t = 0; t < 600; t += 0.1) {
      cast.step(0.1);
      cast.agents.forEach((agent, i) => {
        const life = lives[i]!;
        if (!open(agent.x, agent.z))
          blocked.add(
            `${agent.key} ${agent.task} ${agent.x.toFixed(1)},${agent.z.toFixed(1)}`,
          );
        jump = Math.max(
          jump,
          Math.hypot(agent.x - before[i]![0], agent.z - before[i]![1]),
        );
        if (agent.moving && !life.moving) life.walks += 1;
        if (!agent.moving) life.tasks.add(agent.task);
        const at = `${agent.x.toFixed(2)},${agent.z.toFixed(2)}`;
        life.still = at === life.at ? life.still + 0.1 : 0;
        life.longest = Math.max(life.longest, life.still);
        life.moving = agent.moving;
        life.at = at;
      });
      before = cast.agents.map((a) => [a.x, a.z] as const);
    }
    expect([...blocked].slice(0, 12)).toEqual([]);
    // No teleporting: never more than a step at a time.
    expect(jump).toBeLessThan(0.3);
    lives.forEach((life, i) => {
      const { key, model } = cast.agents[i]!;
      expect(life.walks, key).toBeGreaterThanOrEqual(10);
      expect(life.longest, key).toBeLessThan(45);
      for (const task of model === "kid"
        ? ["skate", "watch", "sit", "chat"]
        : ["gift", "pose", "photo", "decorate", "chat"])
        expect(life.tasks, `${key} ${task}`).toContain(task);
    });
  });
});
