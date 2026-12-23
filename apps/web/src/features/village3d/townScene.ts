import { unhideBaked } from "./bakeStatic.js";
import {
  Box3,
  CircleGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  BoxGeometry,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  RingGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BRIDGE,
  BROOK,
  GROUND_RADIUS,
  PLAZA_RADIUS,
  POND,
  PROPS,
  ROADS,
  WALK_LIMIT,
  placeAuthored,
  placeFir,
  type Point,
  type Road,
} from "./townPlan.js";
import { resolveVillageLocations } from "./locations.js";
import { ROOM_ASSETS } from "./roomCompositions.js";
import { VILLAGE_ADDITIONS } from "./villageAdditions.js";
import { CAST } from "./npc/cast.js";
import {
  BENCHES,
  LAMPS,
  groupOf,
  hasGroup,
  hotspotState,
  type VillageStage,
} from "./stages/stages.js";
import {
  bunting,
  buntingSpans,
  closedBoards,
  darken,
  disposeBuilt,
  dressTree,
  siteMarker,
} from "./stages/stageScene.js";

/** The compressed village scene the app loads (never the raw original). */
export const SCENE_URL = `${import.meta.env.BASE_URL}assets/polyfork-opt/kit-christmas-village-fbc27a/scene.glb`;

/** Models the props use that the authored scene does not contain. */
export const PROP_MODEL_URLS = {
  bench: ROOM_ASSETS.bench,
  campfire: ROOM_ASSETS.campfire,
  cabin: ROOM_ASSETS.logCabin,
  chalet: ROOM_ASSETS.chalet,
  spruce: ROOM_ASSETS.spruce,
} as const;
/** The props in the order the village asks for them. */
export const PROP_URLS = Object.values(PROP_MODEL_URLS);

/** The kit's own suffixes for repeated nodes, e.g. `reindeer_3`. */
const baseName = (name: string) => name.replace(/_\d+$/, "");

/**
 * Moves the authored objects to their town positions. The authored position is
 * kept on each object, so this is safe to run twice on a cached scene.
 */
export function applyTownPlan(composition: Object3D): void {
  for (const child of composition.children) {
    const authored = (child.userData.authored ??= child.position.toArray()) as [
      number,
      number,
      number,
    ];
    const [x, y, z] = authored;
    const name = baseName(child.name);
    const placed = placeAuthored(name, x, z);
    if (placed === "hidden") child.visible = false;
    else if (placed) {
      const [nx, nz] = placed === "forest" ? placeFir(x, z) : placed;
      // Authored heights follow the old hills; the town is level.
      child.position.set(nx, placed === "forest" ? 0 : y, nz);
    }
  }
  composition.updateMatrixWorld(true);
}

/** Street furniture and extra homes, cloned from the kit and loaded models. */
export function createProps(
  composition: Object3D,
  models: Readonly<Record<string, Object3D>>,
): Group {
  const group = new Group();
  group.name = "town-props";
  for (const { model, position, rotation = 0, scale = 1 } of PROPS) {
    const source =
      models[model] ??
      composition.children.find((child) => baseName(child.name) === model);
    if (!source) throw new Error(`The town plan has no model for ${model}.`);
    const copy = source.clone(true);
    copy.visible = true;
    const y = models[model] ? 0 : copy.position.y;
    copy.position.set(0, Math.max(0, y), 0);
    // Kit objects keep their authored turn; the plan adds to it.
    copy.rotation.y += rotation;
    copy.scale.multiplyScalar(scale);
    const anchor = new Group();
    anchor.name = model;
    anchor.position.set(position[0], 0, position[1]);
    anchor.add(copy);
    group.add(anchor);
  }
  group.updateMatrixWorld(true);
  return group;
}

/**
 * The kit's standing figures that walk about once the village is running.
 * Each is marked so that it leaves no solid box behind where it first stood.
 */
function findCast(composition: Object3D): Object3D[] {
  return CAST.map(({ key, node, home }) => {
    const found = composition.children.find(
      (child) =>
        baseName(child.name) === node &&
        Math.hypot(child.position.x - home[0], child.position.z - home[1]) <
          0.3,
    );
    if (!found) throw new Error(`The kit scene has no figure for ${key}.`);
    found.userData.cast = key;
    found.userData.home ??= {
      position: found.position.clone(),
      quaternion: found.quaternion.clone(),
      order: found.rotation.order,
    };
    return found;
  });
}

/** Shows what this stage has; `applyTownPlan` has already hidden the old bits. */
function applyStage(
  composition: Object3D,
  props: Object3D,
  stage: VillageStage | null,
): void {
  for (const child of composition.children) {
    if (!child.visible) continue;
    const name = baseName(child.name);
    const { x, z } = child.position;
    const cast = child.userData.cast as string | undefined;
    const group = cast
      ? cast.startsWith("rink")
        ? "figures.kids"
        : "figures.carolers"
      : name === "caroler"
        ? "figures.standing"
        : name === "puffy-coat-kid"
          ? "figures.kids"
          : groupOf(name, x, z);
    if (group && !hasGroup(stage, group)) child.visible = false;
  }
  if (stage === null) {
    for (const anchor of props.children) anchor.visible = true;
    return;
  }
  // Nearest the square first, so that they spread outwards.
  const rank = (model: string, limit: number) =>
    props.children
      .filter((anchor) => anchor.name === model)
      .sort(
        (a, b) =>
          Math.hypot(a.position.x, a.position.z) -
          Math.hypot(b.position.x, b.position.z),
      )
      .forEach((anchor, i) => (anchor.visible = i < limit));
  rank("garland-lamp-post", LAMPS[stage]);
  rank("bench", BENCHES[stage]);
  for (const anchor of props.children) {
    const group = groupOf(anchor.name, anchor.position.x, anchor.position.z);
    if (group) anchor.visible = hasGroup(stage, group);
  }
}

const solid = (box: Box3) => !box.isEmpty() && box.max.y - box.min.y > 0.55;

/** Boxes the player cannot walk into. */
export function townObstacles(...roots: readonly Object3D[]): Box3[] {
  return roots.flatMap((root) =>
    root.children.flatMap((child) => {
      if (!child.visible || child.userData.cast) return [];
      const box = new Box3().setFromObject(child);
      if (!solid(box)) return [];
      if (baseName(child.name) !== "candy-cane-arch") return [box];
      // Only the two posts block: the road runs through the arch.
      const left = box.clone();
      const right = box.clone();
      left.max.x = box.min.x + 0.8;
      right.min.x = box.max.x - 0.8;
      return [left, right];
    }),
  );
}

/** A building's true footprint: turned with the building, not its bounding box. */
export interface Footprint {
  x: number;
  z: number;
  /** Half the width along the building's own x, and along its own z. */
  hx: number;
  hz: number;
  yaw: number;
  top: number;
}

/**
 * The oriented footprint of every solid child, measured from its vertices in
 * world space along the child's own axes. A building turned 30° has a world
 * bounding box far larger than its walls; this has the walls.
 */
export function townFootprints(...roots: readonly Object3D[]): Footprint[] {
  const corner = new Vector3();
  return roots.flatMap((root) =>
    root.children.flatMap((child) => {
      if (!child.visible || child.userData.cast) return [];
      const box = new Box3().setFromObject(child);
      if (!solid(box)) return [];
      child.updateWorldMatrix(true, true);
      const turn = new Quaternion();
      child.getWorldQuaternion(turn);
      const front = new Vector3(0, 0, 1).applyQuaternion(turn);
      const yaw = Math.atan2(front.x, front.z);
      const [ax, az, bx, bz] = [
        Math.cos(yaw),
        -Math.sin(yaw),
        Math.sin(yaw),
        Math.cos(yaw),
      ];
      let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
      child.traverse((node) => {
        const mesh = node as Mesh;
        const position = mesh.isMesh
          ? mesh.geometry.getAttribute("position")
          : null;
        if (!position) return;
        mesh.updateWorldMatrix(true, false);
        for (let i = 0; i < position.count; i++) {
          corner
            .fromBufferAttribute(position, i)
            .applyMatrix4(mesh.matrixWorld);
          const u = corner.x * ax + corner.z * az;
          const v = corner.x * bx + corner.z * bz;
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          v0 = Math.min(v0, v);
          v1 = Math.max(v1, v);
        }
      });
      if (!Number.isFinite(u0)) return [];
      const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2];
      return [
        {
          x: cu * ax + cv * bx,
          z: cu * az + cv * bz,
          hx: (u1 - u0) / 2,
          hz: (v1 - v0) / 2,
          yaw,
          top: box.max.y,
        },
      ];
    }),
  );
}

const flat = (geometry: BufferGeometry, x: number, y: number, z: number) =>
  geometry.rotateX(-Math.PI / 2).translate(x, y, z);

/** One mesh for every road of a layer: a quad per leg, a disc per corner. */
function ribbon(
  roads: readonly Road[],
  y: number,
  extra: number,
): BufferGeometry[] {
  return roads.flatMap(({ points, width }) => {
    const half = (width + extra) / 2;
    const parts = points.map(([x, z]) =>
      flat(new CircleGeometry(half, 16), x, y, z),
    );
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1]!;
      const [bx, bz] = points[i]!;
      const leg = new PlaneGeometry(Math.hypot(bx - ax, bz - az), half * 2)
        .rotateX(-Math.PI / 2)
        .rotateY(-Math.atan2(bz - az, bx - ax))
        .translate((ax + bx) / 2, y, (az + bz) / 2);
      parts.push(leg);
    }
    return parts;
  });
}

function surface(name: string, parts: BufferGeometry[], color: string): Mesh {
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  // Flat layers sit millimetres apart: bias depth by height so that they do
  // not flicker through each other when seen from far away.
  geometry.computeBoundingBox();
  const bias = -Math.round(geometry.boundingBox!.min.y * 1000);
  const material = new MeshLambertMaterial({
    color,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: bias,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

export interface Doorstep {
  /** Nearest point of a building to walk to. */
  to: Point;
  from: Point;
}

/** A short path from the nearest road to each building that stands off it. */
export function doorsteps(footprints: readonly Box3[]): Doorstep[] {
  return footprints.flatMap((box) => {
    const centre = box.getCenter(new Vector3());
    let best: { point: Point; distance: number; half: number } | null = null;
    for (const { points, width } of ROADS)
      for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1]!;
        const [bx, bz] = points[i]!;
        const [dx, dz] = [bx - ax, bz - az];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((centre.x - ax) * dx + (centre.z - az) * dz) / (dx * dx + dz * dz),
          ),
        );
        const point: Point = [ax + dx * t, az + dz * t];
        const distance = Math.hypot(centre.x - point[0], centre.z - point[1]);
        if (!best || distance < best.distance)
          best = { point, distance, half: width / 2 };
      }
    if (!best) return [];
    const [x, z] = best.point;
    const to: Point = [
      Math.max(box.min.x, Math.min(box.max.x, x)),
      Math.max(box.min.z, Math.min(box.max.z, z)),
    ];
    return Math.hypot(to[0] - x, to[1] - z) > best.half
      ? [{ from: best.point, to }]
      : [];
  });
}

/**
 * Snow, roads, the town square, the brook and its bridge. The returned ground
 * is what the player walks on.
 */
export function createGround(paths: readonly Doorstep[]): {
  group: Group;
  ground: Mesh;
  bounds: Box3;
  rails: Box3[];
} {
  const group = new Group();
  group.name = "town-ground";

  const snow = new Mesh(
    new CircleGeometry(GROUND_RADIUS, 192).rotateX(-Math.PI / 2),
    new MeshLambertMaterial(),
  );
  // The kit's own snow colour, in linear space.
  snow.material.color.setRGB(0.79, 0.87, 0.96);
  snow.name = "christmas-village-ground";
  snow.receiveShadow = true;

  const [px, pz] = POND.center;
  group.add(
    snow,
    surface(
      "brook",
      [
        ...ribbon([BROOK], 0.012, 0),
        flat(new CircleGeometry(POND.radius, 24), px, 0.012, pz),
      ],
      "#8fc4ea",
    ),
    surface(
      "road-edges",
      [
        ...ribbon(ROADS, 0.02, 0.8),
        flat(new CircleGeometry(PLAZA_RADIUS + 0.5, 64), 0, 0.02, 0),
      ],
      "#e9f1fb",
    ),
    surface(
      "doorsteps",
      paths.flatMap(({ from, to }) =>
        ribbon([{ points: [from, to], width: 1.4 }], 0.026, 0),
      ),
      "#b9a991",
    ),
    surface("roads", ribbon(ROADS, 0.032, 0), "#8d99b3"),
    surface(
      "square",
      [flat(new CircleGeometry(PLAZA_RADIUS, 64), 0, 0.04, 0)],
      "#c3b7a6",
    ),
    surface(
      "square-rings",
      [
        flat(new RingGeometry(4, 4.8, 64), 0, 0.046, 0),
        flat(
          new RingGeometry(PLAZA_RADIUS - 1, PLAZA_RADIUS - 0.4, 64),
          0,
          0.046,
          0,
        ),
      ],
      "#a8564e",
    ),
    surface(
      "crossings",
      // Candy-striped crossings where the avenues leave the square.
      [-1, 1].flatMap((side) =>
        [-2, -1, 0, 1, 2].flatMap((i) => [
          flat(new PlaneGeometry(0.5, 1.8), i * 0.9, 0.047, side * 14.5),
          flat(new PlaneGeometry(1.8, 0.5), side * 14.5, 0.047, i * 0.9),
        ]),
      ),
      "#f6f1e4",
    ),
  );

  const [bx, bz] = BRIDGE.center;
  const rails: Box3[] = [];
  const timber: BufferGeometry[] = [
    new BoxGeometry(BRIDGE.length, 0.06, BRIDGE.width).translate(bx, 0.05, bz),
  ];
  for (const side of [-1, 1]) {
    const z = bz + (side * BRIDGE.width) / 2;
    timber.push(
      new BoxGeometry(BRIDGE.length, 0.14, 0.14).translate(bx, 0.85, z),
      ...[-1, 0, 1].map((i) =>
        new BoxGeometry(0.18, 0.95, 0.18).translate(
          bx + (i * BRIDGE.length) / 2,
          0.47,
          z,
        ),
      ),
    );
    rails.push(
      new Box3(
        new Vector3(bx - BRIDGE.length / 2, 0, z - 0.08),
        new Vector3(bx + BRIDGE.length / 2, 0.95, z + 0.08),
      ),
    );
  }
  const deck = surface("bridge", timber, "#8a5a3b");
  // The deck must win over the road running across it.
  (deck.material as MeshLambertMaterial).polygonOffsetUnits = -80;
  group.add(deck);
  group.updateMatrixWorld(true);

  return {
    group,
    ground: snow,
    bounds: new Box3(
      new Vector3(-WALK_LIMIT, -0.5, -WALK_LIMIT),
      new Vector3(WALK_LIMIT, 20, WALK_LIMIT),
    ),
    rails,
  };
}

/** Places the added feature props; models are in `VILLAGE_ADDITIONS` order. */
function createAdditions(models: readonly Object3D[]): Group {
  const group = new Group();
  Object.entries(VILLAGE_ADDITIONS).forEach(([name, addition], index) => {
    const model = models[index]!.clone(true);
    model.traverse((object) => {
      // Poly Pizza exports are metallic and read black without an env map.
      if (!(object instanceof Mesh) || !addition.url.includes("poly-pizza"))
        return;
      const material = (object.material as MeshStandardMaterial).clone();
      material.metalness = 0;
      material.roughness = 0.85;
      object.material = material;
    });
    const [x, z] = addition.position;
    model.scale.setScalar(addition.scale);
    model.position.set(x, 0, z);
    const anchor = new Group();
    anchor.name = name;
    anchor.add(model);
    group.add(anchor);
  });
  group.updateMatrixWorld(true);
  return group;
}

/** The whole walkable town from the authored scene and the extra models. */
export function buildTown(
  scene: Object3D,
  additionModels: readonly Object3D[],
  propModels: Readonly<Record<string, Object3D>>,
  stage: VillageStage | null = null,
) {
  const composition = scene.getObjectByName("kit-composition");
  if (!composition) {
    throw new Error("The original scene composition root is missing.");
  }
  // The scene is cached and shared: put back what the last stage changed.
  unhideBaked(scene);
  (composition.userData.restore as (() => void) | undefined)?.();
  for (const child of composition.children) {
    child.visible = true;
    // A figure that walked off goes back to where `findCast` looks for it.
    const home = child.userData.home as
      | {
          position: Vector3;
          quaternion: Quaternion;
          order: Object3D["rotation"]["order"];
        }
      | undefined;
    if (!home) continue;
    child.position.copy(home.position);
    child.rotation.order = home.order;
    child.quaternion.copy(home.quaternion);
  }
  applyTownPlan(composition);
  const cast = findCast(composition);
  const additions = createAdditions(additionModels);
  const props = createProps(composition, propModels);
  const locations = resolveVillageLocations(composition, additions);
  const homes = props.children
    .filter(({ name }) => name === "cabin" || name === "chalet")
    .map((home) => new Box3().setFromObject(home));
  const paths = doorsteps([
    ...locations.map((location) => location.bounds),
    ...homes,
  ]);
  const { group, ground, bounds, rails } = createGround(paths);
  const doorways = paths.map(({ from, to }): Point => {
    const length = Math.hypot(from[0] - to[0], from[1] - to[1]);
    const t = Math.min(1, 0.6 / length);
    return [to[0] + (from[0] - to[0]) * t, to[1] + (from[1] - to[1]) * t];
  });

  applyStage(composition, props, stage);
  const extras = new Group();
  extras.name = "stage-extras";
  const restores: (() => void)[] = [];
  locations.forEach((location, i) => {
    const state = hotspotState(stage, location.location.id);
    if (state === "site") extras.add(siteMarker(location.bounds, doorways[i]!));
    if (state !== "closed") return;
    extras.add(closedBoards(location.bounds, doorways[i]!));
    for (const root of [...composition.children, ...additions.children]) {
      const centre = new Box3().setFromObject(root).getCenter(new Vector3());
      if (root.visible && location.bounds.containsPoint(centre))
        restores.push(darken(root));
    }
  });
  if (stage === 3 || stage === 4) extras.add(bunting(buntingSpans(stage)));
  const common = composition.children.find(
    (child) => baseName(child.name) === "village-christmas-tree",
  );
  if (common) {
    const trimmings = dressTree(common, stage);
    trimmings.position.set(common.position.x, 0, common.position.z);
    extras.add(trimmings);
  }
  composition.userData.restore = () => {
    restores.forEach((restore) => restore());
    disposeBuilt(extras);
  };
  return {
    ground: group,
    additions,
    props,
    cast,
    locations,
    extras,
    footprints: townFootprints(composition, additions, props),
    // Just outside each entrance, on its path; nobody uses an empty plot's.
    doors: doorways.filter((_, i) => {
      const state = hotspotState(stage, locations[i]!.location.id);
      return state === "open" || state === "modest";
    }),
    nav: {
      terrain: ground as Object3D,
      bounds,
      obstacles: [
        ...townObstacles(composition, additions, props),
        // A plot is fenced off.
        ...locations
          .filter((l) => hotspotState(stage, l.location.id) === "site")
          .map(({ bounds: plot }) => plot.clone()),
        ...rails,
      ],
      raycaster: new Raycaster(),
    },
  };
}
