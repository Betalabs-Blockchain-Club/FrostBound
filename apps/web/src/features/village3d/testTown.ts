import type { VillageStage } from "./stages/stages.js";
import { readFileSync } from "node:fs";
import {
  Box3,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Object3D,
} from "three";
import { PROP_MODEL_URLS, buildTown } from "./townScene.js";
import { VILLAGE_ADDITIONS } from "./villageAdditions.js";

/* Stand-ins with the real footprints, read from the GLB headers. */

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
}

function readGltf(url: string) {
  // The app loads compressed copies (`polyfork-opt`), whose bounds are in
  // quantised units. The layout is measured on the uncompressed originals.
  const source = url.replace("/assets/polyfork-opt/", "/assets/polyfork/");
  // The 38.7 MB raw scene is a test-only fixture, not a served asset.
  const bytes = readFileSync(
    source.endsWith("/kit-christmas-village-fbc27a/scene.glb")
      ? new URL("../../../test/fixtures/polyfork/scene.glb", import.meta.url)
      : new URL(`../../../public${source}`, import.meta.url),
  );
  const json = JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
  ) as {
    scene?: number;
    scenes: { nodes: number[] }[];
    nodes: GltfNode[];
    meshes: { primitives: { attributes: { POSITION: number } }[] }[];
    accessors: { min: number[]; max: number[] }[];
  };
  const bounds = (index: number, parent: Matrix4, out: Box3) => {
    const node = json.nodes[index]!;
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3().fromArray(node.translation ?? [0, 0, 0]),
          new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
          new Vector3().fromArray(node.scale ?? [1, 1, 1]),
        );
    const world = parent.clone().multiply(local);
    if (node.mesh !== undefined)
      for (const { attributes } of json.meshes[node.mesh]!.primitives) {
        const { min, max } = json.accessors[attributes.POSITION]!;
        out.union(
          new Box3(
            new Vector3().fromArray(min),
            new Vector3().fromArray(max),
          ).applyMatrix4(world),
        );
      }
    node.children?.forEach((child) => bounds(child, world, out));
    return out;
  };
  return { json, bounds };
}

function block(box: Box3, origin = new Vector3()): Object3D {
  const group = new Group();
  group.position.copy(origin);
  if (box.isEmpty()) return group;
  const size = box.getSize(new Vector3());
  const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z));
  mesh.position.copy(box.getCenter(new Vector3()).sub(origin));
  group.add(mesh);
  return group;
}

export function model(url: string): Object3D {
  const { json, bounds } = readGltf(url);
  const box = new Box3();
  json.scenes[json.scene ?? 0]!.nodes.forEach((node) =>
    bounds(node, new Matrix4(), box),
  );
  const root = new Group();
  root.add(block(box));
  return root;
}

export function authoredScene() {
  const { json, bounds } = readGltf(
    "/assets/polyfork/kit-christmas-village-fbc27a/scene.glb",
  );
  const composition = new Group();
  composition.name = "kit-composition";
  const root = json.nodes[json.scenes[json.scene ?? 0]!.nodes[0]!]!;
  for (const index of root.children!) {
    const node = json.nodes[index]!;
    const box = bounds(index, new Matrix4(), new Box3());
    const item = block(
      box,
      new Vector3().fromArray(node.translation ?? [0, 0, 0]),
    );
    item.name = node.name!;
    composition.add(item);
  }
  const scene = new Group();
  scene.add(composition);
  return { scene, composition };
}

/** The real town, built from the real footprints. */
export function testTown() {
  const authored = authoredScene();
  const additions = Object.values(VILLAGE_ADDITIONS).map(({ url }) =>
    model(url),
  );
  const props = Object.fromEntries(
    Object.entries(PROP_MODEL_URLS).map(([name, url]) => [name, model(url)]),
  );
  // The same cached scene again, as the screen does when a stage changes.
  const rebuild = (stage: VillageStage | null) =>
    buildTown(authored.scene, additions, props, stage);
  return { ...rebuild(null), composition: authored.composition, rebuild };
}
