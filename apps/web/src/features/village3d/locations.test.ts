import { DESTINATIONS } from "./destinations.js";
import { readFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { FOCUSED_ENVIRONMENT_COMPOSITIONS } from "./environmentCompositions.js";
import {
  FOCUSED_ENVIRONMENT_ASSETS,
  isFocusedLocation,
} from "./focusedEnvironments.js";
import { VILLAGE_ADDITIONS } from "./villageAdditions.js";
import { environmentForFeaturePath } from "./environments.js";
import {
  VILLAGE_LOCATIONS,
  activateNearbyVillageLocation,
  findNearbyVillageLocation,
  navigateToVillageLocation,
  resolveVillageLocations,
  villageLocationInteractionReducer,
} from "./locations.js";

function readSceneDocument(): {
  nodes: Array<{
    name?: string;
    translation?: number[];
    children?: number[];
  }>;
  scenes: Array<{ nodes: number[] }>;
  scene?: number;
} {
  const bytes = readFileSync(
    new URL(
      "../../../public/assets/polyfork/kit-christmas-village-fbc27a/scene.glb",
      import.meta.url,
    ),
  );
  expect(bytes.toString("utf8", 0, 4)).toBe("glTF");
  let offset = 12;
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.toString("utf8", offset + 4, offset + 8);
    offset += 8;
    if (type === "JSON") {
      return JSON.parse(
        bytes.toString("utf8", offset, offset + length).replace(/\0+$/, ""),
      ) as ReturnType<typeof readSceneDocument>;
    }
    offset += length;
  }
  throw new Error("The authored GLB does not contain a JSON chunk.");
}

function fixtureComposition(): Group {
  const composition = new Group();
  composition.name = "kit-composition";
  const material = new MeshBasicMaterial();
  const duplicateCount = new Map<string, number>();
  for (const location of VILLAGE_LOCATIONS) {
    for (const reference of location.sceneObjects) {
      const count = duplicateCount.get(reference.name) ?? 0;
      duplicateCount.set(reference.name, count + 1);
      const placement = new Group();
      placement.name =
        count === 0 ? reference.name : `${reference.name}_${count}`;
      placement.position.fromArray([...reference.position]);
      placement.add(new Mesh(new BoxGeometry(1, 1, 1), material));
      composition.add(placement);
    }
  }
  return composition;
}

describe("3D village location manifest", () => {
  it("maps named placements to verified coordinates in the original GLB", () => {
    const document = readSceneDocument();
    const scene = document.scenes[document.scene ?? 0];
    if (!scene) throw new Error("The authored GLB has no active scene.");
    const composition = scene.nodes
      .map((index) => document.nodes[index])
      .find((node) => node?.name === "kit-composition");
    if (!composition) throw new Error("The authored GLB has no composition.");
    const placements = (composition.children ?? []).flatMap((index) => {
      const placement = document.nodes[index];
      return placement ? [placement] : [];
    });

    for (const location of VILLAGE_LOCATIONS) {
      for (const reference of location.sceneObjects) {
        if (reference.name in VILLAGE_ADDITIONS) continue;
        const placement = placements.find((node) => {
          const position = node.translation ?? [0, 0, 0];
          return (
            node.name === reference.name &&
            position.length === 3 &&
            position.every((coordinate, axis) => {
              const expected = reference.position[axis];
              return (
                expected !== undefined &&
                Math.abs(coordinate - expected) <= 0.001
              );
            })
          );
        });
        expect(placement, `${location.id} → ${reference.name}`).toBeDefined();
      }
    }
  });

  it("maps every clickable world target to real Polyfork GLB files", () => {
    for (const location of VILLAGE_LOCATIONS) {
      if (!isFocusedLocation(location.id)) continue;
      const filename = FOCUSED_ENVIRONMENT_ASSETS[location.id].file;
      const bytes = readFileSync(
        new URL(
          `../../../public/assets/polyfork/kit-christmas-village-fbc27a/${filename}`,
          import.meta.url,
        ),
      );
      expect(bytes.toString("utf8", 0, 4), filename).toBe("glTF");
    }
    for (const filename of ["rink-board-run.glb", "pair-of-ice-skates.glb"]) {
      const bytes = readFileSync(
        new URL(
          `../../../public/assets/polyfork/kit-christmas-village-fbc27a/${filename}`,
          import.meta.url,
        ),
      );
      expect(bytes.toString("utf8", 0, 4), filename).toBe("glTF");
    }
  });

  it("builds every focused environment only from available Polyfork GLBs", () => {
    for (const location of VILLAGE_LOCATIONS) {
      if (!isFocusedLocation(location.id)) continue;
      const filenames = [
        FOCUSED_ENVIRONMENT_ASSETS[location.id].file,
        ...FOCUSED_ENVIRONMENT_COMPOSITIONS[location.id].placements.map(
          ({ file }) => file,
        ),
      ];
      expect(filenames).toContain("terrain.glb");
      for (const filename of filenames) {
        const bytes = readFileSync(
          new URL(
            `../../../public/assets/polyfork/kit-christmas-village-fbc27a/${filename}`,
            import.meta.url,
          ),
        );
        expect(bytes.toString("utf8", 0, 4), filename).toBe("glTF");
      }
    }
  });

  it("gives every feature its own marker that opens its environment", () => {
    const paths = new Set(VILLAGE_LOCATIONS.map(({ path }) => path));
    for (const path of [
      "/shops/candy-shop",
      "/shops/ornament-shop",
      "/shops/lights-shop",
      "/shops/market-stall",
      "/shops/tree-lot",
      "/inventory",
      "/diary",
      "/wishes",
      "/activities",
      "/reindeer-stable",
      "/leaderboard",
      "/tree",
      "/observatory",
      "/community",
      "/profile",
      "/purchases",
      "/post-office",
      "/secret-santa",
      "/kitchen",
      "/visit-cottage",
      "/cottage",
    ] as const) {
      expect(paths, path).toContain(path);
      expect(environmentForFeaturePath(path), path).not.toBeNull();
    }
  });

  it("resolves hotspots from scene bounds and detects nearby approach targets", () => {
    const resolved = resolveVillageLocations(fixtureComposition());
    const tree = resolved.find(
      ({ location }) => location.id === "common-tree",
    )!;
    expect(tree.focusPoint.x).toBeCloseTo(0.6);
    expect(tree.focusPoint.y).toBeCloseTo(0);
    expect(tree.focusPoint.z).toBeCloseTo(9);
    expect(findNearbyVillageLocation(new Vector3(0.6, 0, 13), resolved)).toBe(
      "common-tree",
    );
    expect(findNearbyVillageLocation(new Vector3(20, 0, 20), resolved)).toBe(
      null,
    );
  });

  it("uses the same selection state for approach and hotspot activation", () => {
    const approached = villageLocationInteractionReducer(
      { nearbyLocationId: null, selectedLocationId: null },
      { type: "approach", locationId: "ice-rink" },
    );
    const select = vi.fn();
    expect(
      activateNearbyVillageLocation(approached.nearbyLocationId, select),
    ).toBe(true);
    expect(activateNearbyVillageLocation(null, select)).toBe(false);
    expect(select).toHaveBeenCalledOnce();
    expect(select).toHaveBeenCalledWith("ice-rink");

    const selected = villageLocationInteractionReducer(approached, {
      type: "select",
      locationId: "ice-rink",
    });
    expect(selected.selectedLocationId).toBe("ice-rink");
    expect(
      villageLocationInteractionReducer(selected, { type: "dismiss" })
        .selectedLocationId,
    ).toBeNull();
  });

  it("connects every physical hotspot and guide entry to an existing screen", () => {
    const navigate = vi.fn();
    const physicalLocations = VILLAGE_LOCATIONS;
    expect(physicalLocations).toHaveLength(21);
    for (const location of physicalLocations)
      navigateToVillageLocation(location.id, navigate);
    expect(navigate.mock.calls).toEqual(
      physicalLocations.map((location) => [location.path]),
    );

    for (const destination of DESTINATIONS.filter((d) => d.type === "place"))
      expect(
        environmentForFeaturePath(destination.path),
        destination.name,
      ).not.toBeNull();
  });

  it("only resolves physical locations that are present at their authored positions", () => {
    const composition = fixtureComposition();
    const tree = composition.children.find(
      (child) => child.name === "village-christmas-tree",
    )!;
    tree.position.x += 1;
    expect(() => resolveVillageLocations(composition)).toThrow(
      "missing village-christmas-tree",
    );
  });
});
