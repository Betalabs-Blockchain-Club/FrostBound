import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ROUTES } from "../app/routes.js";
import {
  ROOM_ENVIRONMENT_IDS,
  environmentForFeaturePath,
  environmentKey,
  featureSurfaceForPath,
} from "./environments.js";
import { FOCUSED_ENVIRONMENT_COMPOSITIONS } from "./environmentCompositions.js";
import { isFocusedLocation, locationAssetUrls } from "./focusedEnvironments.js";
import { VILLAGE_LOCATION_IDS } from "./locations.js";
import {
  ROOM_ASSETS,
  ROOM_COMPOSITIONS,
  SKY_URLS,
  roomAssetUrls,
} from "./roomCompositions.js";

const publicFile = (url: string) =>
  new URL(`../../../public/${url.replace(/^\//, "")}`, import.meta.url);

describe("route → 3D environment mapping", () => {
  it("gives each of the eight Phase 8 features its own room", () => {
    expect(
      Object.fromEntries(
        [
          "/inventory",
          "/diary",
          "/wishes",
          "/leaderboard",
          "/observatory",
          "/community",
          "/profile",
        ].map((path) => [path, environmentForFeaturePath(path)]),
      ),
    ).toEqual({
      "/inventory": { kind: "room", id: "inventory" },
      "/diary": { kind: "room", id: "diary" },
      "/wishes": { kind: "room", id: "wishing-well" },
      "/leaderboard": { kind: "room", id: "leaderboard" },
      "/observatory": { kind: "room", id: "observatory" },
      "/community": { kind: "room", id: "community" },
      "/profile": { kind: "room", id: "profile" },
    });
  });

  it("keeps physical village locations and reuses fitting rooms for other routes", () => {
    for (const shop of [
      "candy-shop",
      "ornament-shop",
      "lights-shop",
      "market-stall",
      "tree-lot",
    ])
      expect(environmentForFeaturePath(`/shops/${shop}`)).toEqual({
        kind: "village-location",
        id: shop,
      });
    expect(environmentForFeaturePath("/tree")).toEqual({
      kind: "village-location",
      id: "common-tree",
    });
    expect(environmentForFeaturePath("/activities")).toEqual({
      kind: "village-location",
      id: "ice-rink",
    });
    expect(environmentForFeaturePath("/cottage")).toEqual({
      kind: "village-location",
      id: "your-cottage",
    });
    expect(environmentForFeaturePath("/kitchen")).toEqual({
      kind: "village-location",
      id: "hot-cocoa-stand",
    });
    expect(environmentForFeaturePath("/post-office")).toEqual({
      kind: "village-location",
      id: "post-office",
    });
    expect(environmentForFeaturePath("/secret-santa")).toEqual({
      kind: "village-location",
      id: "santas-sack",
    });
    expect(environmentForFeaturePath("/visit-cottage")).toEqual({
      kind: "village-location",
      id: "neighbour-cottage",
    });
    for (const path of ["/admin", "/admin/moderation"])
      expect(environmentForFeaturePath(path)).toEqual({
        kind: "room",
        id: "community",
      });
  });

  it("keeps the open village for village paths and unknown paths", () => {
    for (const path of ["/", "/village", "/explore", "/nowhere"]) {
      expect(environmentForFeaturePath(path)).toBeNull();
      expect(featureSurfaceForPath(path)).toBeNull();
    }
    expect(environmentKey(null)).toBe("village");
    expect(environmentKey({ kind: "room", id: "diary" })).toBe("room:diary");
  });

  it("gives every feature route an environment and a themed surface", () => {
    for (const route of APP_ROUTES) {
      if (["/village", "/explore"].includes(route.path)) continue;
      expect(environmentForFeaturePath(route.path), route.path).not.toBeNull();
      const surface = featureSurfaceForPath(route.path);
      expect(surface?.title, route.path).toBeTruthy();
      expect(surface?.action, route.path).toBeTruthy();
    }
    expect(featureSurfaceForPath("/diary")?.theme).toBe("journal");
    expect(featureSurfaceForPath("/wishes")?.theme).toBe("frost");
  });
});

describe("room compositions", () => {
  it("defines every room with a hotspot and night skies where requested", () => {
    for (const id of ROOM_ENVIRONMENT_IDS) {
      const room = ROOM_COMPOSITIONS[id];
      expect(room.hotspots.length, id).toBeGreaterThan(0);
      // The dressing room is furnished by its own scene.
      if (id !== "profile")
        expect(room.placements.length, id).toBeGreaterThan(0);
    }
    for (const id of ["observatory", "wishing-well", "treasury"] as const)
      expect(ROOM_COMPOSITIONS[id].sky).toBe("night");
  });

  it("loads only downloaded GLB and sky files", () => {
    for (const id of ROOM_ENVIRONMENT_IDS) {
      const { models, textures } = roomAssetUrls(id);
      for (const url of models) {
        expect(existsSync(publicFile(url)), url).toBe(true);
        expect(readFileSync(publicFile(url)).toString("utf8", 0, 4)).toBe(
          "glTF",
        );
      }
      for (const url of textures) {
        expect(url).toBe(SKY_URLS[ROOM_COMPOSITIONS[id].sky]);
        expect(existsSync(publicFile(url)), url).toBe(true);
      }
    }
  });

  it("instances repeated wall and floor tiles instead of placing them one by one", () => {
    for (const id of ROOM_ENVIRONMENT_IDS) {
      const room = ROOM_COMPOSITIONS[id];
      const tileUrls = room.tiles.map(({ url }) => url);
      expect(new Set(tileUrls).size, id).toBe(tileUrls.length);
      for (const url of [ROOM_ASSETS.wall, ROOM_ASSETS.floor])
        expect(
          room.placements.some((placement) => placement.url === url),
          id,
        ).toBe(false);
      if (!room.outdoor) {
        const floor = room.tiles.find(({ url }) => url === ROOM_ASSETS.floor);
        const walls = room.tiles.find(({ url }) => url === ROOM_ASSETS.wall);
        expect(floor?.transforms.length, id).toBeGreaterThanOrEqual(48);
        expect(walls?.transforms.length, id).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it("keeps the orbit in front of the open wall", () => {
    for (const id of ROOM_ENVIRONMENT_IDS) {
      const { camera } = ROOM_COMPOSITIONS[id];
      expect(camera.offset[2], id).toBeGreaterThan(0);
      expect(camera.azimuthLimit, id).toBeLessThan(Math.PI / 2);
      expect(camera.maxPolar, id).toBeLessThan(Math.PI * 0.55);
    }
  });

  it("lists every focused-location file so Retry can clear them all", () => {
    for (const id of VILLAGE_LOCATION_IDS.filter(isFocusedLocation)) {
      const urls = locationAssetUrls(id);
      for (const placement of FOCUSED_ENVIRONMENT_COMPOSITIONS[id].placements)
        expect(urls.some((url) => url.endsWith(`/${placement.file}`))).toBe(
          true,
        );
    }
  });
});
