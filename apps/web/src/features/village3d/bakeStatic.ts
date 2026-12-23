import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Material,
  Mesh,
  Object3D,
  SkinnedMesh,
  Vector3,
  type AnimationClip,
} from "three";

/** Side of one culling cell. A merged mesh never spans more than one. */
const CELL = 20;

export interface Baked {
  /** One mesh per material and cell; add it to the scene. */
  group: Group;
  /** How many meshes were folded in, and how many replaced them. */
  merged: number;
  produced: number;
  /** Frees the merged geometry. The originals stay hidden until `unhideBaked`. */
  release: () => void;
}

/** Marks a mesh `bake` hid, so the next town build can show it again. */
export const BAKED_HIDDEN = "bakedHidden";

/** Nodes an animation clip moves; their meshes cannot be baked. */
export function animatedNodeNames(
  clips: readonly AnimationClip[],
): Set<string> {
  const names = new Set<string>();
  for (const clip of clips)
    for (const track of clip.tracks) {
      const node = track.name.split(".")[0];
      if (node) names.add(node);
    }
  return names;
}

/** Show again everything a previous bake hid. */
export function unhideBaked(root: Object3D): void {
  root.traverse((object) => {
    if (object.userData[BAKED_HIDDEN]) {
      object.visible = true;
      delete object.userData[BAKED_HIDDEN];
    }
  });
}

function bakeable(mesh: Mesh): mesh is Mesh & { material: Material } {
  if (mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh)
    return false;
  if (!mesh.visible || Array.isArray(mesh.material)) return false;
  const material = mesh.material as Material;
  // Transparent things need their own sort order.
  if (material.transparent || material.opacity < 1) return false;
  return mesh.geometry.getAttribute("position") !== undefined;
}

function blocked(mesh: Object3D, skip: (node: Object3D) => boolean): boolean {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (!node.visible || skip(node)) return true;
  }
  return false;
}

function signature(geometry: BufferGeometry): string {
  const names = Object.keys(geometry.attributes).sort().join(",");
  return `${names}|${geometry.index ? "i" : "n"}`;
}

/** The mesh's geometry in world space, still sharing nothing with the source. */
function worldGeometry(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry.clone();
  // Compressed models store positions and normals as normalised integers.
  // Merge and transform them as plain floats.
  for (const name of Object.keys(geometry.attributes)) {
    const source = geometry.getAttribute(name);
    if (
      source instanceof BufferAttribute &&
      source.array instanceof Float32Array &&
      !source.normalized
    )
      continue;
    const floats = new Float32Array(source.count * source.itemSize);
    for (let i = 0; i < source.count; i++) {
      floats[i * source.itemSize] = source.getX(i);
      if (source.itemSize > 1) floats[i * source.itemSize + 1] = source.getY(i);
      if (source.itemSize > 2) floats[i * source.itemSize + 2] = source.getZ(i);
      if (source.itemSize > 3) floats[i * source.itemSize + 3] = source.getW(i);
    }
    geometry.setAttribute(name, new BufferAttribute(floats, source.itemSize));
  }
  geometry.applyMatrix4(mesh.matrixWorld);
  // A mirrored transform turns triangles inside out; turn them back.
  if (mesh.matrixWorld.determinant() < 0) {
    const index = geometry.index;
    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, a);
      }
    } else {
      for (const attribute of Object.values(geometry.attributes)) {
        const { itemSize, array } = attribute as BufferAttribute;
        for (let i = 0; i < attribute.count; i += 3) {
          for (let k = 0; k < itemSize; k++) {
            const a = i * itemSize + itemSize + k;
            const b = i * itemSize + 2 * itemSize + k;
            const tmp = array[a]!;
            array[a] = array[b]!;
            array[b] = tmp;
          }
        }
      }
    }
  }
  return geometry;
}

function concatenate(geometries: BufferGeometry[]): BufferGeometry {
  const merged = new BufferGeometry();
  const first = geometries[0]!;
  for (const name of Object.keys(first.attributes)) {
    const source = first.getAttribute(name) as BufferAttribute;
    const total = geometries.reduce(
      (sum, geometry) => sum + geometry.getAttribute(name).count,
      0,
    );
    const Typed = source.array.constructor as new (n: number) => Float32Array;
    const array = new Typed(total * source.itemSize);
    let offset = 0;
    for (const geometry of geometries) {
      const part = geometry.getAttribute(name) as BufferAttribute;
      array.set(part.array as Float32Array, offset);
      offset += part.array.length;
    }
    merged.setAttribute(
      name,
      new BufferAttribute(array, source.itemSize, source.normalized),
    );
  }
  if (first.index) {
    let vertices = 0;
    const total = geometries.reduce((sum, g) => sum + g.index!.count, 0);
    const indices = new Uint32Array(total);
    let at = 0;
    for (const geometry of geometries) {
      const index = geometry.index!;
      for (let i = 0; i < index.count; i++)
        indices[at++] = index.getX(i) + vertices;
      vertices += geometry.getAttribute("position").count;
    }
    merged.setIndex(new BufferAttribute(indices, 1));
  }
  return merged;
}

/**
 * Folds every static, opaque mesh under `roots` that shares a material into one
 * mesh per grid cell. The originals are hidden, not removed, so navigation,
 * bounds and the next stage's rebuild keep working. This is only a draw-call
 * saving: nothing moves and nothing changes look.
 */
export function bakeStatic(
  roots: readonly Object3D[],
  skip: (node: Object3D) => boolean = () => false,
): Baked {
  const buckets = new Map<
    string,
    { material: Material; meshes: Mesh[]; geometries: BufferGeometry[] }
  >();
  const centre = new Vector3();
  let merged = 0;
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (!(object instanceof Mesh) || !bakeable(object)) return;
      if (blocked(object, skip)) return;
      const geometry = worldGeometry(object);
      geometry.computeBoundingBox();
      geometry.boundingBox!.getCenter(centre);
      const key = [
        object.material.uuid,
        Math.floor(centre.x / CELL),
        Math.floor(centre.z / CELL),
        object.castShadow ? 1 : 0,
        object.receiveShadow ? 1 : 0,
        signature(geometry),
      ].join("|");
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: object.material, meshes: [], geometries: [] };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(object);
      bucket.geometries.push(geometry);
    });
  }
  const group = new Group();
  group.name = "baked-static";
  let produced = 0;
  for (const { material, meshes, geometries } of buckets.values()) {
    // One mesh on its own gains nothing; leave it be.
    if (meshes.length < 2) {
      geometries.forEach((geometry) => geometry.dispose());
      continue;
    }
    const geometry = concatenate(geometries);
    geometries.forEach((part) => part.dispose());
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = meshes[0]!.castShadow;
    mesh.receiveShadow = meshes[0]!.receiveShadow;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    for (const source of meshes) {
      source.visible = false;
      source.userData[BAKED_HIDDEN] = true;
    }
    merged += meshes.length;
    produced += 1;
  }
  return {
    group,
    merged,
    produced,
    release: () => {
      for (const child of group.children)
        if (child instanceof Mesh) child.geometry.dispose();
      group.clear();
    },
  };
}
