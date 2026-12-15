import { Box3, Vector3, type Object3D } from "three";
import {
  VILLAGE_ADDITIONS,
  type VillageAdditionName,
} from "./villageAdditions.js";

export type VillageLocationPath =
  | "/activities"
  | "/reindeer-stable"
  | "/community"
  | "/profile"
  | "/secret-santa"
  | "/visit-cottage"
  | "/cottage"
  | "/diary"
  | "/inventory"
  | "/leaderboard"
  | "/kitchen"
  | "/market"
  | "/shops/candy-shop"
  | "/shops/ornament-shop"
  | "/shops/lights-shop"
  | "/shops/market-stall"
  | "/shops/tree-lot"
  | "/observatory"
  | "/post-office"
  | "/purchases"
  | "/tree"
  | "/wishes";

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
  "neighbour-cottage",
  "santas-sack",
  "inventory-shelf",
  "diary-post",
  "village-well",
  "trophy-stand",
  "lookout-telescope",
  "notice-board",
  "dress-up-snowman",
  "santas-workshop",
] as const;

export type VillageLocationId = (typeof VILLAGE_LOCATION_IDS)[number];

export interface SceneObjectReference {
  name: string;
  position: readonly [number, number, number];
}

export interface VillageLocation {
  id: VillageLocationId;
  label: string;
  title: string;
  description: string;
  featureLabel: string;
  path: VillageLocationPath;
  sceneObjects: readonly SceneObjectReference[];
  interactionRadius: number;
}

const object = (
  name: string,
  position: readonly [number, number, number],
): SceneObjectReference => ({ name, position });
const addition = (name: VillageAdditionName): SceneObjectReference => {
  const [x, z] = VILLAGE_ADDITIONS[name].position;
  return object(name, [x, 0, z]);
};

export const VILLAGE_LOCATIONS: readonly VillageLocation[] = [
  {
    id: "common-tree",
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
    label: "Candy Shop",
    title: "Candy Shop",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Visit the shop",
    path: "/shops/candy-shop",
    interactionRadius: 2.5,
    sceneObjects: [object("candy-shop", [-13, 0, -7])],
  },
  {
    id: "ornament-shop",
    label: "Ornament Shop",
    title: "Ornament Shop",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Visit the shop",
    path: "/shops/ornament-shop",
    interactionRadius: 2.5,
    sceneObjects: [object("ornament-shop", [-9, 0, -7])],
  },
  {
    id: "lights-shop",
    label: "Lights Shop",
    title: "Christmas Lights Shop",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Visit the shop",
    path: "/shops/lights-shop",
    interactionRadius: 2.5,
    sceneObjects: [object("christmas-lights-shop", [9, 0, -7])],
  },
  {
    id: "market-stall",
    label: "Market Stall",
    title: "Christmas Market Stall",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Visit the shop",
    path: "/shops/market-stall",
    interactionRadius: 2.5,
    sceneObjects: [object("christmas-market-stall", [-5.6, 0, 10.3])],
  },
  {
    id: "tree-lot",
    label: "Tree Lot",
    title: "Christmas Tree Lot",
    description: "Browse the existing seasonal catalogue.",
    featureLabel: "Visit the shop",
    path: "/shops/tree-lot",
    interactionRadius: 2.5,
    sceneObjects: [object("tree-lot-stand", [15, 0, -3.4])],
  },
  {
    id: "ice-rink",
    label: "Ice Rink",
    title: "Ice Rink",
    description:
      "Skate the old rink for fun, and see today's rink quests here.",
    featureLabel: "Start skating",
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
    label: "Reindeer Stable",
    title: "Reindeer Stable",
    description: "Care for the reindeer, and see today's stable quests here.",
    featureLabel: "Care for the reindeer",
    path: "/reindeer-stable",
    interactionRadius: 3,
    sceneObjects: [object("reindeer-stable", [-13, 0, 5.5])],
  },
  {
    id: "post-office",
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
    label: "Your Cottage",
    title: "Your Assigned Cottage",
    description: "Step up to your own cottage and decorate its fixed slots.",
    featureLabel: "Open your cottage",
    path: "/cottage",
    interactionRadius: 1.6,
    sceneObjects: [addition("added-porch-cottage")],
  },
  {
    id: "neighbour-cottage",
    label: "Neighbour's House",
    title: "Visit a cottage",
    description: "Knock on a neighbour's door to see a public cottage.",
    featureLabel: "Visit a cottage",
    path: "/visit-cottage",
    interactionRadius: 1.6,
    sceneObjects: [addition("added-neighbour-house")],
  },
  {
    id: "santas-sack",
    label: "Secret Santa Sack",
    title: "Secret Santa",
    description: "Join the opt-in gift exchange at Santa's sack.",
    featureLabel: "Open Secret Santa",
    path: "/secret-santa",
    interactionRadius: 1.2,
    sceneObjects: [object("sack-of-toys", [4.4, 0, -0.4])],
  },
  {
    id: "inventory-shelf",
    label: "Storage Shelf",
    title: "Inventory",
    description: "See everything stored on your shelves.",
    featureLabel: "Open inventory",
    path: "/inventory",
    interactionRadius: 1.8,
    sceneObjects: [object("toy-shelf", [-5.9, 0.07, -8.7])],
  },
  {
    id: "diary-post",
    label: "Diary Post",
    title: "Your Diary",
    description: "Write in your private village diary.",
    featureLabel: "Open diary",
    path: "/diary",
    interactionRadius: 1.4,
    sceneObjects: [addition("added-diary-post")],
  },
  {
    id: "village-well",
    label: "Wishing Well",
    title: "Wishing Well",
    description: "Make a public or private wish.",
    featureLabel: "Make a wish",
    path: "/wishes",
    interactionRadius: 1.5,
    sceneObjects: [addition("added-wishing-well")],
  },
  {
    id: "trophy-stand",
    label: "Hall of Fame",
    title: "Leaderboard & Achievements",
    description: "Read the rankings and your achievements.",
    featureLabel: "Open leaderboard",
    path: "/leaderboard",
    interactionRadius: 1.4,
    sceneObjects: [addition("added-trophy")],
  },
  {
    id: "lookout-telescope",
    label: "Observatory Telescope",
    title: "Transaction Observatory",
    description: "Look into the village's public transactions.",
    featureLabel: "Open observatory",
    path: "/observatory",
    interactionRadius: 1.4,
    sceneObjects: [addition("added-telescope")],
  },
  {
    id: "notice-board",
    label: "Notice Board",
    title: "Community wishes",
    description: "Read the wishes your neighbours have shared.",
    featureLabel: "Open community",
    path: "/community",
    interactionRadius: 1.4,
    sceneObjects: [addition("added-notice-board")],
  },
  {
    id: "dress-up-snowman",
    label: "Dress-up Snowman",
    title: "Your profile",
    description: "Change your name and avatar.",
    featureLabel: "Open profile",
    path: "/profile",
    interactionRadius: 1.6,
    sceneObjects: [object("snowman", [9.4, 0, 15.4])],
  },
  {
    id: "santas-workshop",
    label: "Santa's Treasury",
    title: "Purchase History",
    description: "Open the ledger at Santa's workshop.",
    featureLabel: "Open your receipts",
    path: "/purchases",
    interactionRadius: 1.8,
    sceneObjects: [object("santas-workshop", [-1, 0, -12.48])],
  },
];

export interface ResolvedVillageLocation {
  location: VillageLocation;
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
  additions?: Object3D,
): ResolvedVillageLocation[] {
  composition.updateWorldMatrix(true, true);
  additions?.updateWorldMatrix(true, true);
  return VILLAGE_LOCATIONS.map((location) => {
    const bounds = new Box3();
    for (const reference of location.sceneObjects) {
      const expected = new Vector3(...reference.position);
      const added =
        reference.name in VILLAGE_ADDITIONS
          ? additions?.getObjectByName(reference.name)
          : undefined;
      const node =
        added ??
        composition.children.find((child) => {
          if (!matchesLoadedNodeName(child.name, reference.name)) return false;
          // The town plan moves objects but remembers where they were authored.
          const actual = child.userData.authored
            ? new Vector3(
                ...(child.userData.authored as [number, number, number]),
              )
            : child.getWorldPosition(new Vector3());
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
