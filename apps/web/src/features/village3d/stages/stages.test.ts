import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Vector3, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { VILLAGE_LOCATIONS } from "../locations.js";
import { canOccupy } from "../navigation.js";
import { findPart } from "../npc/poses.js";
import { dressTree } from "./stageScene.js";
import { testTown } from "../testTown.js";
import {
  CROWD,
  HOTSPOT_STAGES,
  allowsActivity,
  hotspotState,
  isLocationLocked,
  type VillageStage,
} from "./stages.js";

const STAGES: VillageStage[] = [1, 2, 3, 4];

describe("village stages", () => {
  it("decides every hotspot at every stage and opens them all in the end", () => {
    expect(Object.keys(HOTSPOT_STAGES).sort()).toEqual(
      VILLAGE_LOCATIONS.map(({ id }) => id as string).sort(),
    );
    for (const { id } of VILLAGE_LOCATIONS)
      expect(hotspotState(4, id), id).toBe("open");
  });

  it("grows the crowd and only ever adds activities", () => {
    expect(STAGES.map((s) => CROWD[s].desktop)).toEqual([3, 7, 13, 18]);
    for (const venue of ["firewood", "cocoa", "carols", "dance"]) {
      const on = STAGES.map((s) => allowsActivity(s, venue));
      expect(on, venue).toEqual([...on].sort((a, b) => Number(a) - Number(b)));
    }
  });

  it("keeps a way in from the spawn at every stage", () => {
    const { nav, doors } = testTown();
    expect(canOccupy(new Vector3(3, 0, 9), nav.bounds, nav.obstacles)).toBe(
      true,
    );
    expect(doors.length).toBeGreaterThan(8);
  });

  it("rebuilds the same scene in both directions without piling up", () => {
    const town = testTown();
    const count = () => {
      let n = 0;
      town.composition.traverse(() => n++);
      return n;
    };
    const shown = () =>
      town.composition.children.filter((child) => child.visible).length;
    const before = [count(), shown()];
    const seen: Record<number, number[]> = {};
    for (const stage of [1, 2, 3, 4, 1, 4, 3, 2, 1] as const) {
      const built = town.rebuild(stage);
      const now = [shown(), built.extras.children.length, built.doors.length];
      expect(now, `stage ${stage}`).toEqual((seen[stage] ??= now));
      // A figure that walked away must still be found next time.
      for (const figure of built.cast) figure.position.x += 6;
    }
    expect(seen[1]![0]).toBeLessThan(seen[2]![0]!);
    expect(seen[2]![0]).toBeLessThan(seen[3]![0]!);
    expect(seen[3]![0]).toBeLessThan(seen[4]![0]!);
    town.rebuild(null);
    expect([count(), shown()]).toEqual(before);
  });

  it("dresses the common tree from the one stage, leaving the model whole", async () => {
    const bytes = readFileSync(
      new URL(
        "../../../../public/assets/polyfork/kit-christmas-village-fbc27a/village-christmas-tree.glb",
        import.meta.url,
      ),
    );
    const { scene: tree } = await new GLTFLoader().parseAsync(
      new Uint8Array(bytes).buffer,
      "",
    );
    const body = findPart(tree, "village-christmas-tree-body") as Mesh;
    const full = body.geometry;
    const triangles = () => body.geometry.getIndex()!.count / 3;
    const whole = triangles();
    const look = (stage: VillageStage | null) => {
      const extras = dressTree(tree, stage);
      return {
        bare: triangles() < whole,
        baubles: [0, 1, 2, 3].filter(
          (i) => findPart(tree, `bauble-hang-${i}`)!.visible,
        ).length,
        star: findPart(tree, "star")!.visible,
        added: extras.children.length,
      };
    };
    const [one, two, three, four] = STAGES.map(look);
    expect(one).toEqual({ bare: true, baubles: 0, star: false, added: 0 });
    expect(two).toMatchObject({ bare: true, baubles: 2, star: false });
    expect(three).toMatchObject({ bare: false, baubles: 4, star: false });
    expect(four).toMatchObject({ bare: false, baubles: 4, star: true });
    expect(two!.added).toBeGreaterThan(0);
    expect(three!.added).toBeGreaterThan(two!.added);
    expect(four!.added).toBeGreaterThan(three!.added);
    // Back to today's tree, with the loaded model untouched.
    expect(look(null)).toEqual({
      bare: false,
      baubles: 4,
      star: true,
      added: 0,
    });
    expect(body.geometry).toBe(full);
    expect(full.getIndex()!.count / 3).toBe(whole);
  });
});

describe("locked places", () => {
  it("cannot be entered while a building is a site or shuttered", () => {
    for (const id of [
      "candy-shop",
      "ornament-shop",
      "tree-lot",
      "lights-shop",
      "hot-cocoa-stand",
      "reindeer-stable",
      "santas-workshop",
      "santas-sack",
    ]) {
      expect(isLocationLocked(1, id), id).toBe(true);
    }
  });

  it("open as the village grows, and nothing is locked without a stage", () => {
    expect(isLocationLocked(2, "candy-shop")).toBe(false);
    expect(isLocationLocked(2, "lights-shop")).toBe(true);
    expect(isLocationLocked(3, "lights-shop")).toBe(false);
    expect(isLocationLocked(4, "reindeer-stable")).toBe(false);
    expect(isLocationLocked(1, "your-cottage")).toBe(false);
    for (const { id } of VILLAGE_LOCATIONS) {
      expect(isLocationLocked(null, id), id).toBe(false);
    }
  });
});
