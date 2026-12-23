import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { canOccupy } from "../navigation.js";
import { testTown } from "../testTown.js";
import {
  POPULATION_CONFIG,
  ZONES,
  createPopulation,
  type CrowdLevel,
  type Surroundings,
} from "./population.js";
import { VENUES } from "./activities.js";

const town = testTown();
const open = (x: number, z: number) =>
  canOccupy(new Vector3(x, 0, z), town.nav.bounds, town.nav.obstacles);

const MAXIMUM = POPULATION_CONFIG.maximum.desktop;
const make = (seed: number, crowd?: CrowdLevel) =>
  createPopulation({
    open,
    doors: town.doors,
    seed,
    maximum: MAXIMUM,
    crowd,
  });

const noon: Surroundings = {
  hour: 18,
  snow: 0.25,
  player: [3, 9],
  hidden: () => false,
};

function run(
  population: ReturnType<typeof make>,
  seconds: number,
  each?: () => void,
  around = noon,
) {
  for (let t = 0; t < seconds; t += 0.1) {
    population.step(0.1, around);
    each?.();
  }
}

describe("village population", () => {
  it("has somewhere to stand in every zone, and doors to come from", () => {
    const population = make(1);
    for (const zone of ZONES)
      expect(
        population.spotsIn(zone.id).length,
        zone.id,
      ).toBeGreaterThanOrEqual(zone.cap);
    expect(population.entrances.length).toBeGreaterThan(8);
  });

  it("walks between any two places without passing through anything", () => {
    const population = make(2);
    const anchors = [
      ...population.entrances,
      ...ZONES.map((zone) => population.spotsIn(zone.id)[0]!),
    ];
    const blocked: string[] = [];
    for (const from of anchors)
      for (const to of anchors) {
        const path = population.network.route(from, to);
        for (let i = 1; i < path.length; i++) {
          const [a, b] = [path[i - 1]!, path[i]!];
          const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 3);
          for (let s = 0; s <= steps; s++) {
            const x = a[0] + ((b[0] - a[0]) * s) / (steps || 1);
            const z = a[1] + ((b[1] - a[1]) * s) / (steps || 1);
            if (!open(x, z)) blocked.push(`${x.toFixed(1)},${z.toFixed(1)}`);
          }
        }
      }
    expect([...new Set(blocked)].slice(0, 12)).toEqual([]);
  });

  it("is nearly empty when quiet and lively when festive", () => {
    const average = (crowd: CrowdLevel) => {
      const population = make(3, crowd);
      let total = 0;
      let samples = 0;
      run(population, 200, () => {
        total += population.agents.length;
        samples++;
      });
      return total / samples;
    };
    const [quiet, normal, festive] = [
      average("quiet"),
      average("normal"),
      average("festive"),
    ];
    expect(quiet).toBeLessThanOrEqual(4);
    expect(normal).toBeGreaterThan(quiet + 2);
    expect(festive).toBeGreaterThan(normal + 4);
  });

  it("never exceeds its limits, overcrowds a zone or stacks people", () => {
    const population = make(4, "festive");
    run(population, 400, () => {
      expect(population.agents.length).toBeLessThanOrEqual(MAXIMUM);
      for (const zone of ZONES)
        expect(
          population.groups
            .filter((g) => !g.leaving && g.zone.id === zone.id)
            .reduce((n, g) => n + g.members.length, 0),
        ).toBeLessThanOrEqual(zone.cap);
      const standing = population.agents.filter((a) => !a.moving && a.alpha);
      for (const agent of population.agents)
        // Activities may step onto a bench or the ice.
        if (agent.state === "idle")
          expect(open(agent.x, agent.z), `${agent.x},${agent.z}`).toBe(true);
      expect(new Set(standing.map((a) => `${a.x},${a.z}`)).size).toBe(
        standing.length,
      );
    });
  }, 90_000);

  it("varies over time by itself and forms different groups", () => {
    const population = make(5);
    const levels = new Set<CrowdLevel>();
    const kinds = new Set<string>();
    run(population, 4000, () => {
      levels.add(population.level);
      population.groups.forEach((g) => kinds.add(g.kind));
    });
    expect([...levels].sort()).toEqual(["festive", "normal", "quiet"]);
    expect(kinds).toContain("family");
    expect(kinds).toContain("children");
    expect(kinds).toContain("choir");
  }, 90_000);

  it("never appears suddenly in view or beside the player", () => {
    const population = make(6, "festive");
    population.step(0.1, noon);
    const seen = new Set(population.agents.map((a) => a.id));
    run(population, 120, () => {
      for (const agent of population.agents) {
        if (seen.has(agent.id)) continue;
        seen.add(agent.id);
        expect(agent.alpha).toBeLessThan(0.2);
        expect(Math.hypot(agent.x - 3, agent.z - 9)).toBeGreaterThan(10);
      }
    });
  });

  it("replays exactly from the same seed and differs from another", () => {
    const snapshot = (seed: number) => {
      const population = make(seed);
      run(population, 90);
      return JSON.stringify(population.agents);
    };
    expect(snapshot(7)).toBe(snapshot(7));
    expect(snapshot(7)).not.toBe(snapshot(8));
  });
});

describe("villager movement", () => {
  for (const [device, maximum] of Object.entries(POPULATION_CONFIG.maximum))
    it(`keeps every ${device} villager walking, stopping and walking again`, () => {
      const population = createPopulation({
        open,
        doors: town.doors,
        seed: 5,
        maximum,
        crowd: "festive",
      });
      const lives = new Map<
        number,
        {
          at: string;
          age: number;
          moving: boolean;
          walks: number;
          activities: number;
          busy: boolean;
          still: number;
          longest: number;
          changes: number;
        }
      >();
      let most = 0;
      run(population, 420, () => {
        most = Math.max(most, population.agents.length);
        const acting = new Set(
          population.groups.flatMap((g) =>
            g.act && g.act.time > 0 ? g.members : [],
          ),
        );
        for (const agent of population.agents) {
          const at = `${agent.x.toFixed(2)},${agent.z.toFixed(2)}`;
          const life = lives.get(agent.id) ?? {
            at,
            age: 0,
            moving: false,
            walks: 0,
            activities: 0,
            busy: false,
            still: 0,
            longest: 0,
            changes: 0,
          };
          lives.set(agent.id, life);
          life.age += 0.1;
          life.still = at === life.at ? life.still + 0.1 : 0;
          life.longest = Math.max(life.longest, life.still);
          if (agent.moving !== life.moving) {
            life.changes += 1;
            if (agent.moving) life.walks += 1;
          }
          if (acting.has(agent) && !life.busy) life.activities += 1;
          life.busy = acting.has(agent);
          life.moving = agent.moving;
          life.at = at;
        }
      });
      expect(most).toBe(maximum);
      const seasoned = [...lives.values()].filter((life) => life.age > 240);
      expect(seasoned.length).toBeGreaterThanOrEqual(maximum - 2);
      for (const life of seasoned) {
        expect(life.walks).toBeGreaterThanOrEqual(3);
        expect(life.activities).toBeGreaterThanOrEqual(1);
        // Nobody stands longer than one performance.
        expect(life.longest).toBeLessThan(100);
        // Stop-and-go every few frames would leave their legs behind.
        expect((life.changes / life.age) * 60).toBeLessThan(20);
      }
    }, 90_000);
});

describe("village activities", () => {
  it("has ground to reach every station, and keeps vendors off the road", () => {
    for (const venue of VENUES)
      for (let i = 0; i < 2; i++) {
        const { x, z } = venue.play(0, i, 3);
        // Skaters are on the ice, inside the rink boards.
        if (venue.id !== "skating")
          expect(open(x, z), `${venue.id} ${i} at ${x},${z}`).toBe(true);
      }
  });

  it("performs every activity, with a start and an end", () => {
    const started = new Set<string>();
    const ended = new Set<string>();
    const poses = new Set<string>();
    const states = new Set<string>();
    for (const seed of [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]) {
      const population = make(seed, "festive");
      let running = new Set<string>();
      run(population, 900, () => {
        const now = new Set(
          population.groups.flatMap((g) =>
            g.act && g.act.time > 0 ? [g.act.venue.id] : [],
          ),
        );
        now.forEach((id) => started.add(id));
        running.forEach((id) => now.has(id) || ended.add(id));
        running = now;
        for (const agent of population.agents) {
          poses.add(agent.pose);
          states.add(agent.state);
        }
        // One performance per place.
        const ids = population.groups.flatMap((g) =>
          g.act ? [g.act.venue.id] : [],
        );
        expect(new Set(ids).size).toBe(ids.length);
      });
    }
    const all = VENUES.map((v) => v.id);
    expect(all.filter((id) => !started.has(id))).toEqual([]);
    expect(all.filter((id) => !ended.has(id))).toEqual([]);
    expect([...states].sort()).toEqual([
      "idle",
      "interacting",
      "resting",
      "walking",
      "working",
    ]);
    for (const pose of ["sing", "skate", "throw", "angel", "sit", "offer"])
      expect(poses).toContain(pose);
  }, 180_000);
});
