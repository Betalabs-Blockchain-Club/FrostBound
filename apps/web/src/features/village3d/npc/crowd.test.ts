import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy } from "../navigation.js";
import { testTown } from "../testTown.js";
import {
  CROWD_CEILING,
  STAGE_CROWD,
  crowdFor,
  crowdTarget,
  progressOf,
  stageFraction,
  type CommunityProgress,
} from "./crowd.js";
import {
  LOOKS,
  createPopulation,
  type Agent,
  type Surroundings,
} from "./population.js";
import { allowsZone, type VillageStage } from "../stages/stages.js";

const town = testTown();
const open = (x: number, z: number) =>
  canOccupy(new Vector3(x, 0, z), town.nav.bounds, town.nav.obstacles);

const THRESHOLDS = [10, 15, 23, 33];
const at = (
  stage: VillageStage,
  communityLevel: number,
  manual = false,
): CommunityProgress => ({
  stage,
  manual,
  communityLevel,
  thresholds: THRESHOLDS,
});

describe("how many villagers a community has earned", () => {
  it("keeps each stage inside its own range, whatever the level", () => {
    for (const stage of [1, 2, 3, 4] as const)
      for (let level = THRESHOLDS[stage - 1]!; level < 80; level++) {
        const n = crowdFor(at(stage, level), false);
        expect(n).toBeGreaterThanOrEqual(STAGE_CROWD[stage][0]);
        expect(n).toBeLessThanOrEqual(STAGE_CROWD[stage][1]);
      }
  });

  it("hits the target ranges for the four stages", () => {
    expect(crowdFor(at(1, 10), false)).toBeGreaterThanOrEqual(8);
    expect(crowdFor(at(1, 14), false)).toBeLessThanOrEqual(12);
    expect(crowdFor(at(2, 15), false)).toBe(20);
    expect(crowdFor(at(2, 22), false)).toBeLessThanOrEqual(30);
    expect(crowdFor(at(3, 23), false)).toBe(45);
    expect(crowdFor(at(3, 32), false)).toBeLessThanOrEqual(60);
    expect(crowdFor(at(4, 33), false)).toBe(80);
    expect(crowdFor(at(4, 43), false)).toBe(100);
  });

  it("grows with every level, not only at the four thresholds", () => {
    let last = 0;
    const seen = new Set<number>();
    for (let level = 10; level <= 50; level++) {
      const stage = (THRESHOLDS.filter((t) => level >= t).length ||
        1) as VillageStage;
      const n = crowdFor(at(stage, level), false);
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
      seen.add(n);
    }
    // Far more than four distinct crowds.
    expect(seen.size).toBeGreaterThan(25);
  });

  it("gives an administrator's stage the middle of its range", () => {
    for (const stage of [1, 2, 3, 4] as const) {
      // The community level is ignored: the organisers chose the stage.
      expect(crowdFor(at(stage, 0, true), false)).toBe(
        crowdFor(at(stage, 999, true), false),
      );
      const [low, high] = STAGE_CROWD[stage];
      expect(crowdFor(at(stage, 0, true), false)).toBe(
        Math.round((low + high) / 2),
      );
    }
    expect(stageFraction(at(3, 0, true))).toBe(0.5);
  });

  it("draws fewer villagers on a phone, and never more than it can hold", () => {
    for (const stage of [1, 2, 3, 4] as const) {
      const phone = crowdTarget(stage, 1, true);
      expect(phone).toBeLessThan(crowdTarget(stage, 1, false));
      expect(phone).toBeLessThanOrEqual(CROWD_CEILING.mobile);
      expect(crowdTarget(stage, 1, false)).toBeLessThanOrEqual(
        CROWD_CEILING.desktop,
      );
    }
  });

  it("reads the server's community level", () => {
    const progress = progressOf({
      currentStage: 4,
      stageMode: "manual",
      communityLevel: 3,
      milestones: THRESHOLDS.map((thresholdPoints) => ({ thresholdPoints })),
    });
    expect(progress).toEqual({
      stage: 4,
      manual: true,
      communityLevel: 3,
      thresholds: THRESHOLDS,
    });
    expect(
      progressOf({ currentStage: 9, communityLevel: 1, milestones: [] }),
    ).toBeNull();
  });
});

const day = (hidden: boolean): Surroundings => ({
  hour: 14,
  snow: 0,
  player: [3, 9],
  hidden: () => hidden,
});

const village = (goal: number, stage: VillageStage, seed = 3) =>
  createPopulation({
    open,
    doors: town.doors,
    keepClear: town.doors,
    seed,
    maximum: CROWD_CEILING.desktop,
    goal,
    zones: (zone) => allowsZone(stage, zone),
  });

function run(
  population: ReturnType<typeof village>,
  seconds: number,
  around: Surroundings,
  each?: () => void,
) {
  for (let t = 0; t < seconds; t += 0.1) {
    population.step(0.1, around);
    each?.();
  }
}

const stood = (agents: readonly Agent[]) =>
  agents.filter((a) => a.alpha === 1 && !a.moving);

describe("the population follows its goal", () => {
  for (const [stage, goal] of [
    [1, 10],
    [2, 25],
    [3, 52],
    [4, 90],
  ] as const)
    it(`holds ${goal} villagers at stage ${stage}, each once, on open ground`, () => {
      const population = village(goal, stage);
      run(population, 90, day(true));
      const agents = population.agents;
      expect(agents.length).toBeGreaterThanOrEqual(goal - 2);
      expect(agents.length).toBeLessThanOrEqual(goal + 3);
      expect(new Set(agents.map((a) => a.id)).size).toBe(agents.length);
      // (Those in an activity stand where it puts them, on a bench or a rink.)
      for (const g of population.groups)
        if (!g.act)
          for (const a of g.members) expect(open(a.x, a.z)).toBe(true);
      // Only the zones this stage has opened are used.
      for (const g of population.groups)
        if (!g.leaving) expect(allowsZone(stage, g.zone.id)).toBe(true);
    });

  it("never overlaps, blocks an entrance or crowds one corner at the final stage", () => {
    const population = village(90, 4);
    let closest = Infinity;
    let atDoors = 0;
    let busiest = 0;
    run(population, 150, day(true), () => {
      // Standing about, not performing: a dancing pair is close on purpose.
      const own = new Map<Agent, number>();
      population.groups.forEach((g, i) =>
        g.members.forEach((m) => g.act || g.leaving || own.set(m, i)),
      );
      const standing = stood(population.agents).filter((a) => own.has(a));
      for (const a of standing) {
        let near = 0;
        for (const b of standing) {
          if (a === b) continue;
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (own.get(a) !== own.get(b)) closest = Math.min(closest, d);
          if (d < 6) near++;
        }
        busiest = Math.max(busiest, near + 1);
        if (
          population.entrances.some(
            (e) => Math.hypot(a.x - e.point[0], a.z - e.point[1]) < 1.2,
          )
        )
          atDoors++;
      }
    });
    // Standing neighbours keep apart (a dancing pair aside).
    expect(closest).toBeGreaterThan(0.3);
    expect(atDoors).toBe(0);
    // No more than a quarter of the village in any one six-metre circle.
    expect(busiest).toBeLessThan(0.25 * 90);
  });

  it("spreads the final crowd over most of the village", () => {
    const population = village(90, 4);
    run(population, 120, day(true));
    const zones = new Map<string, number>();
    for (const g of population.groups)
      zones.set(g.zone.id, (zones.get(g.zone.id) ?? 0) + g.members.length);
    expect(zones.size).toBeGreaterThanOrEqual(9);
    // The tree, the market, the cocoa stand and the paths all have people.
    for (const id of ["square", "market", "cocoa", "avenue", "ring"])
      expect(zones.get(id) ?? 0, id).toBeGreaterThan(0);
    expect(Math.max(...zones.values())).toBeLessThan(0.35 * 90);
  });

  it("opens already populated, whether or not the village is in view", () => {
    for (const hidden of [true, false]) {
      const population = village(60, 4);
      run(population, 0.2, day(hidden));
      expect(population.agents.length).toBeGreaterThanOrEqual(56);
    }
  });

  it("grows and shrinks with the goal without duplicating anyone", () => {
    // The stage changes with the goal, as it does in the village.
    let stage: VillageStage = 1;
    const population = createPopulation({
      open,
      doors: town.doors,
      keepClear: town.doors,
      seed: 3,
      maximum: CROWD_CEILING.desktop,
      goal: 10,
      zones: (zone) => allowsZone(stage, zone),
    });
    const around = day(false);
    run(population, 40, around);
    const first = new Set(population.agents.map((a) => a.id));
    expect(population.agents.length).toBeLessThanOrEqual(13);

    // A stage is reached: the crowd arrives over time, the old guests stay.
    stage = 4;
    population.setGoal(90);
    run(population, 5, around);
    const partway = population.agents.length;
    expect(partway).toBeGreaterThan(13);
    expect(partway).toBeLessThan(90);
    run(population, 120, around, () => {
      const ids = population.agents.map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
    expect(population.agents.length).toBeGreaterThanOrEqual(86);
    const stayers = population.agents.filter((a) => first.has(a.id)).length;
    expect(stayers).toBeGreaterThanOrEqual(first.size - 3);

    // An administrator sets an earlier stage: people drift home.
    stage = 2;
    population.setGoal(25);
    run(population, 150, around);
    expect(population.agents.length).toBeLessThanOrEqual(30);
    expect(population.agents.length).toBeGreaterThanOrEqual(22);
  });

  it("lets go of closed zones when the stage steps back", () => {
    let stage: VillageStage = 4;
    const population = createPopulation({
      open,
      doors: town.doors,
      seed: 8,
      maximum: CROWD_CEILING.desktop,
      goal: 80,
      zones: (zone) => allowsZone(stage, zone),
    });
    run(population, 60, day(true));
    expect(population.groups.some((g) => !allowsZone(2, g.zone.id))).toBe(true);
    stage = 2;
    population.setGoal(25);
    run(population, 200, day(true));
    for (const g of population.groups)
      if (!g.leaving) expect(allowsZone(2, g.zone.id)).toBe(true);
  });

  it("keeps everyone when the ground is rebuilt around them", () => {
    const population = village(40, 3);
    run(population, 60, day(true));
    const before = population.agents.map((a) => a.id);
    population.rebuild({ open, doors: town.doors });
    run(population, 1, day(true));
    const after = new Set(population.agents.map((a) => a.id));
    expect(after.size).toBe(population.agents.length);
    expect(before.filter((id) => after.has(id)).length).toBeGreaterThanOrEqual(
      before.length - 2,
    );
  });
});

describe("a village of different people", () => {
  it("gives the final crowd varied outfits, accessories, heights and ages", () => {
    const population = village(90, 4);
    run(population, 90, day(true));
    const agents = population.agents;
    const count = (pick: (a: Agent) => number | string) =>
      new Set(agents.map(pick)).size;
    expect(count((a) => a.look.tint)).toBeGreaterThanOrEqual(6);
    expect(count((a) => a.look.hat)).toBeGreaterThanOrEqual(3);
    expect(count((a) => a.look.scarf)).toBeGreaterThanOrEqual(4);
    expect(count((a) => a.role)).toBeGreaterThanOrEqual(3);
    expect(count((a) => Math.round(a.look.scale * 50))).toBeGreaterThanOrEqual(
      6,
    );
    expect(count((a) => Math.round(a.look.tempo * 20))).toBeGreaterThanOrEqual(
      6,
    );
    expect(agents.some((a) => a.role === "child")).toBe(true);
    for (const a of agents) {
      expect(a.look.tint).toBeLessThan(LOOKS.tints);
      expect(a.look.hat).toBeLessThan(LOOKS.hats);
      expect(a.look.scarf).toBeLessThan(LOOKS.scarves);
    }
    const outfit = (a: Agent) =>
      `${a.role}${a.look.tint}${a.look.hat}${a.look.scarf}`;
    expect(count(outfit)).toBeGreaterThan(agents.length * 0.6);
  });

  it("has villagers busy in different ways at once", () => {
    const population = village(90, 4);
    const poses = new Set<string>();
    const states = new Set<string>();
    run(population, 240, day(true), () => {
      for (const a of population.agents) {
        poses.add(a.pose);
        states.add(a.state);
      }
    });
    expect(states.has("walking")).toBe(true);
    expect(states.has("idle")).toBe(true);
    for (const pose of ["talk", "laugh", "photo"])
      expect([...poses], pose).toContain(pose);
    expect(poses.size).toBeGreaterThanOrEqual(8);
    // Some gather in groups, some walk, some visit a venue.
    expect(population.groups.some((g) => g.members.length >= 2)).toBe(true);
    expect(population.groups.some((g) => g.stroller)).toBe(true);
    expect(population.groups.some((g) => g.act !== null)).toBe(true);
  });
});
