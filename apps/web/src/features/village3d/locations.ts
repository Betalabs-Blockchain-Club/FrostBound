import { Box3, Vector3, type Object3D } from "three";

export type VillageLocationPath =
  | "/activities"
  | "/cottage"
  | "/diary"
  | "/inventory"
  | "/leaderboard"
  | "/kitchen"
  | "/market"
  | "/observatory"
  | "/post-office"
  | "/tree"
  | "/wishes";

export const VILLAGE_GAMEPLAY_DESTINATIONS = [
  { label: "Market", path: "/market" },
  { label: "Inventory", path: "/inventory" },
  { label: "Diary", path: "/diary" },
  { label: "Wishing Well", path: "/wishes" },
  { label: "Activities & Quests", path: "/activities" },
  { label: "Leaderboard & Achievements", path: "/leaderboard" },
  { label: "Village Tree", path: "/tree" },
  { label: "Observatory", path: "/observatory" },
] as const satisfies readonly { label: string; path: VillageLocationPath }[];

export const VILLAGE_LOCATION_IDS = [
  "common-tree",
  "candy-shop",
  "ornament-shop",
  "lights-shop",
  "market-stall",
  "tree-lot",
  "ice-rink",
  "reindeer-stable",
  "post-office",
  "hot-cocoa-stand",
  "your-cottage",
] as const;

export type VillageLocationId = (typeof VILLAGE_LOCATION_IDS)[number];

export interface SceneObjectReference {
  name: string;
  position: readonly [number, number, number];
}

interface VillageLocationBase {
  id: VillageLocationId;
  label: string;
  title: string;
  description: string;
  featureLabel: string;
  path: VillageLocationPath;
}

export interface PhysicalVillageLocation extends VillageLocationBase {
  kind: "physical";
  sceneObjects: readonly SceneObjectReference[];
  interactionRadius: number;
}

export interface ContextualVillageLocation extends VillageLocationBase {
  kind: "contextual";
  sceneObjects: readonly [];
}

export type VillageLocation =
  PhysicalVillageLocation | ContextualVillageLocation;

const object = (
  name: string,
  position: readonly [number, number, number],
): SceneObjectReference => ({ name, position });

export const VILLAGE_LOCATIONS: readonly VillageLocation[] = [
  {
    id: "common-tree",
    kind: "physical",
    label: "Common Tree",
    title: "Common Christmas Tree",
    description: "See the shared tree's community milestones and offerings.",
    featureLabel: "Open tree",
    path: "/tree",
    interactionRadius: 3.5,
    sceneObjects: [object("village-christmas-tree", [0.6, 0, 9])],
  },
  {
    id: "candy-shop",
    kind: "physical",
    label: "Candy Shop",
    title: "Village Market",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Open market",
    path: "/market",
    interactionRadius: 2.5,
    sceneObjects: [object("candy-shop", [-13, 0, -7])],
  },
  {
    id: "ornament-shop",
    kind: "physical",
    label: "Ornament Shop",
    title: "Village Market",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Open market",
    path: "/market",
    interactionRadius: 2.5,
    sceneObjects: [object("ornament-shop", [-9, 0, -7])],
  },
  {
    id: "lights-shop",
    kind: "physical",
    label: "Lights Shop",
    title: "Village Market",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Open market",
    path: "/market",
    interactionRadius: 2.5,
    sceneObjects: [object("christmas-lights-shop", [9, 0, -7])],
  },
  {
    id: "market-stall",
    kind: "physical",
    label: "Market Stall",
    title: "Village Market",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Open market",
    path: "/market",
    interactionRadius: 2.5,
    sceneObjects: [object("christmas-market-stall", [-5.6, 0, 10.3])],
  },
  {
    id: "tree-lot",
    kind: "physical",
    label: "Tree Lot",
    title: "Village Market",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Open market",
    path: "/market",
    interactionRadius: 2.5,
    sceneObjects: [object("tree-lot-stand", [15, 0, -3.4])],
  },
  {
    id: "ice-rink",
    kind: "physical",
    label: "Ice Rink",
    title: "Ice Rink",
    description:
      "The original rink is a fixed rink-side stop; visit activities and quests here.",
    featureLabel: "Open activities",
    path: "/activities",
    interactionRadius: 3,
    sceneObjects: [
      object("ice-rink-tile", [-11.5, 0, 17.5]),
      object("ice-rink-tile", [-7.5, 0, 17.5]),
      object("rink-board-run", [-11.5, 0, 17.5]),
      object("rink-board-run", [-7.5, 0, 17.5]),
      object("rink-board-run", [-11.5, 0, 15.5]),
      object("rink-board-run", [-7.5, 0, 15.5]),
      object("pair-of-ice-skates", [-12.6, 0.08, 15.5]),
    ],
  },
  {
    id: "reindeer-stable",
    kind: "physical",
    label: "Reindeer Stable",
    title: "Reindeer Stable",
    description: "See available activities and quests around the village.",
    featureLabel: "Open activities",
    path: "/activities",
    interactionRadius: 3,
    sceneObjects: [object("reindeer-stable", [-13, 0, 5.5])],
  },
  {
    id: "post-office",
    kind: "physical",
    label: "Santa's Mailbox",
    title: "Village Post Office",
    description: "Open the event's private post-office feature.",
    featureLabel: "Open post office",
    path: "/post-office",
    interactionRadius: 2,
    sceneObjects: [object("letters-to-santa-mailbox", [-1.6, 0, -0.5])],
  },
  {
    id: "hot-cocoa-stand",
    kind: "physical",
    label: "Hot Cocoa Stand",
    title: "Hot Cocoa Stand",
    description: "Open the event's optional community kitchen feature.",
    featureLabel: "Open kitchen",
    path: "/kitchen",
    interactionRadius: 2.5,
    sceneObjects: [object("hot-cocoa-stand", [15.75, 0, 2.9])],
  },
  {
    id: "your-cottage",
    kind: "contextual",
    label: "Your Cottage",
    title: "Your Assigned Cottage",
    description:
      "The original Polyfork scene has no player cottage. Open your assigned cottage in its existing fixed-layout screen.",
    featureLabel: "Open your cottage",
    path: "/cottage",
    sceneObjects: [],
  },
];

export interface ResolvedVillageLocation {
  location: PhysicalVillageLocation;
  bounds: Box3;
  focusPoint: Vector3;
  labelPoint: Vector3;
}

const POSITION_TOLERANCE = 0.025;

function matchesLoadedNodeName(actual: string, authored: string): boolean {
  if (actual === authored) return true;
  const suffix = actual.startsWith(`${authored}_`)
    ? actual.slice(authored.length + 1)
    : "";
  return suffix.length > 0 && /^\d+$/.test(suffix);
}

export function resolveVillageLocations(
  composition: Object3D,
): ResolvedVillageLocation[] {
  composition.updateWorldMatrix(true, true);
  return VILLAGE_LOCATIONS.filter(
    (location): location is PhysicalVillageLocation =>
      location.kind === "physical",
  ).map((location) => {
    const bounds = new Box3();
    for (const reference of location.sceneObjects) {
      const expected = new Vector3(...reference.position);
      const node = composition.children.find((child) => {
        if (!matchesLoadedNodeName(child.name, reference.name)) return false;
        const actual = child.getWorldPosition(new Vector3());
        return actual.distanceTo(expected) <= POSITION_TOLERANCE;
      });
      if (!node) {
        throw new Error(
          `The original scene is missing ${reference.name} at ${reference.position.join(", ")} for ${location.id}.`,
        );
      }
      bounds.union(new Box3().setFromObject(node));
    }
    if (bounds.isEmpty()) {
      throw new Error(
        `The original scene has empty bounds for ${location.id}.`,
      );
    }
    const focusPoint = bounds.getCenter(new Vector3());
    const labelPoint = new Vector3(
      focusPoint.x,
      bounds.max.y + 0.8,
      focusPoint.z,
    );
    return { location, bounds, focusPoint, labelPoint };
  });
}

export function findNearbyVillageLocation(
  position: Vector3,
  locations: readonly ResolvedVillageLocation[],
): VillageLocationId | null {
  let nearest: { id: VillageLocationId; distance: number } | null = null;
  for (const resolved of locations) {
    const { bounds } = resolved;
    const dx = Math.max(
      bounds.min.x - position.x,
      0,
      position.x - bounds.max.x,
    );
    const dz = Math.max(
      bounds.min.z - position.z,
      0,
      position.z - bounds.max.z,
    );
    const distance = Math.hypot(dx, dz);
    if (
      distance <= resolved.location.interactionRadius &&
      (!nearest || distance < nearest.distance)
    ) {
      nearest = { id: resolved.location.id, distance };
    }
  }
  return nearest?.id ?? null;
}

export interface VillageLocationInteractionState {
  nearbyLocationId: VillageLocationId | null;
  selectedLocationId: VillageLocationId | null;
}

export type VillageLocationInteractionAction =
  | { type: "approach"; locationId: VillageLocationId | null }
  | { type: "select"; locationId: VillageLocationId }
  | { type: "dismiss" };

export const INITIAL_VILLAGE_LOCATION_INTERACTION_STATE: VillageLocationInteractionState =
  {
    nearbyLocationId: null,
    selectedLocationId: null,
  };

export function activateNearbyVillageLocation(
  locationId: VillageLocationId | null,
  select: (id: VillageLocationId) => void,
): boolean {
  if (!locationId) return false;
  select(locationId);
  return true;
}

export function villageLocationInteractionReducer(
  state: VillageLocationInteractionState,
  action: VillageLocationInteractionAction,
): VillageLocationInteractionState {
  switch (action.type) {
    case "approach":
      return { ...state, nearbyLocationId: action.locationId };
    case "select":
      return { ...state, selectedLocationId: action.locationId };
    case "dismiss":
      return { ...state, selectedLocationId: null };
  }
}

export function navigateToVillageLocation(
  locationId: VillageLocationId,
  navigate: (path: string) => void,
): void {
  const location = VILLAGE_LOCATIONS.find(({ id }) => id === locationId);
  if (!location) {
    throw new Error(`Unknown village location: ${locationId}`);
  }
  navigate(location.path);
}
