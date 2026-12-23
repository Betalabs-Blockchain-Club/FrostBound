/**
 * The far crowd. Villagers away from the camera are not skinned characters
 * but instances of a few baked poses of the same model: one idle and two
 * strides, so a walker alternates between them. A hundred of them cost a
 * handful of draw calls and no skeleton updates.
 */
import {
  AnimationMixer,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SkinnedMesh,
  Vector3,
  type AnimationClip,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Role } from "./population.js";
import {
  HAT_KINDS,
  SCARF_COLOURS,
  TINTS,
  accessoryMaterial,
  accessoryScale,
  hatColour,
  hatGeometry,
  headY,
  neckY,
  scarfGeometry,
} from "./looks.js";

const POSES = ["idle", "strideA", "strideB"] as const;
type PoseName = (typeof POSES)[number];

/** One villager, as the crowd needs to know them. */
export interface Figure {
  id: number;
  role: Role;
  x: number;
  z: number;
  y: number;
  heading: number;
  alpha: number;
  moving: boolean;
  speed: number;
  pace: number;
  look: {
    tint: number;
    hat: number;
    scarf: number;
    scale: number;
    tempo: number;
  };
}

interface Baked {
  geometry: BufferGeometry;
  material: Material;
  height: number;
}

/** The model held in `time` seconds into `clip`, as a plain mesh. */
function bake(
  scene: Object3D,
  clip: AnimationClip | undefined,
  time: number,
): Baked | null {
  const object = clone(scene);
  let skinned: SkinnedMesh | undefined;
  object.traverse((child) => {
    if (!skinned && child instanceof SkinnedMesh) skinned = child;
  });
  if (!skinned) return null;
  if (clip) {
    const mixer = new AnimationMixer(object);
    mixer.clipAction(clip).play();
    mixer.setTime(time);
  }
  object.updateMatrixWorld(true);
  skinned.skeleton.update();
  const geometry = skinned.geometry.clone();
  const position = geometry.getAttribute("position");
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    skinned.getVertexPosition(i, point).applyMatrix4(skinned.matrixWorld);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return {
    geometry,
    material: (skinned.material as Material).clone(),
    height: geometry.boundingBox!.max.y,
  };
}

const UP = new Vector3(0, 1, 0);
const tmp = {
  base: new Matrix4(),
  local: new Matrix4(),
  out: new Matrix4(),
  q: new Quaternion(),
  p: new Vector3(),
  s: new Vector3(),
  c: new Color(),
};

export function createLightCrowd(
  templates: Record<Role, { scene: Object3D; clips: AnimationClip[] }>,
  capacity: number,
) {
  const group = new Group();
  group.name = "crowd";
  const roles = Object.keys(templates) as Role[];
  const meshes = new Map<string, InstancedMesh>();
  const heights = {} as Record<Role, number>;
  const owned: BufferGeometry[] = [];

  const make = (
    geometry: BufferGeometry,
    material: Material,
    withColour: boolean,
  ) => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (withColour) {
      mesh.instanceColor = null;
      mesh.setColorAt(0, tmp.c.set("#ffffff"));
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
    }
    mesh.count = 0;
    mesh.visible = false;
    // Instances are spread across the whole village; culled one by one.
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  };

  for (const role of roles) {
    const { scene, clips } = templates[role];
    const idle = clips.find((c) => c.name === "Idle");
    const walk = clips.find((c) => c.name === "Walk");
    const stride = walk?.duration ?? 1;
    const frames: Record<PoseName, [AnimationClip | undefined, number]> = {
      idle: [idle, 0],
      strideA: [walk ?? idle, 0],
      strideB: [walk ?? idle, stride / 2],
    };
    for (const pose of POSES) {
      const baked = bake(scene, ...frames[pose]);
      if (!baked) continue;
      owned.push(baked.geometry);
      if (pose === "idle") heights[role] = baked.height;
      meshes.set(`${role}.${pose}`, make(baked.geometry, baked.material, true));
    }
  }
  const hatMeshes = Array.from({ length: HAT_KINDS }, (_, kind) =>
    make(hatGeometry(kind), accessoryMaterial("#ffffff"), true),
  );
  const scarfMesh = make(scarfGeometry(), accessoryMaterial("#ffffff"), true);

  const used = new Map<InstancedMesh, number>();
  const put = (
    mesh: InstancedMesh,
    matrix: Matrix4,
    colour: string | Color,
  ) => {
    const i = used.get(mesh) ?? 0;
    if (i >= capacity) return;
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tmp.c.set(colour));
    used.set(mesh, i + 1);
  };

  /** Places every figure in `figures` and hides every instance left over. */
  function update(figures: readonly Figure[], now: number) {
    used.clear();
    for (const f of figures) {
      const height = heights[f.role] ?? 1.75;
      const walking = f.moving;
      // Two strides a second at a stroll; out of step with the neighbours.
      const phase =
        now * 2 * f.look.tempo * ((f.speed * f.pace) / 1.2) + f.id * 0.37;
      const pose: PoseName = walking
        ? Math.floor(phase) % 2
          ? "strideA"
          : "strideB"
        : "idle";
      // Arriving and leaving: grow in rather than fade.
      const grow = Math.min(1, f.alpha * 1.4) * f.look.scale;
      const bob = walking
        ? Math.abs(Math.sin(phase * Math.PI)) * 0.03
        : Math.sin(now * 1.3 * f.look.tempo + f.id) * 0.004;
      tmp.p.set(f.x, 0.04 + f.y + bob, f.z);
      tmp.q.setFromAxisAngle(UP, f.heading);
      tmp.s.setScalar(grow);
      tmp.base.compose(tmp.p, tmp.q, tmp.s);
      const body = meshes.get(`${f.role}.${pose}`);
      if (!body) continue;
      put(body, tmp.base, TINTS[f.look.tint] ?? "#ffffff");
      const rel = accessoryScale(height);
      if (f.look.hat >= 0) {
        const kind = f.look.hat % HAT_KINDS;
        tmp.local
          .makeTranslation(0, headY(height), 0)
          .scale(tmp.s.setScalar(rel));
        tmp.out.multiplyMatrices(tmp.base, tmp.local);
        put(hatMeshes[kind]!, tmp.out, hatColour(kind, f.id + f.look.hat));
      }
      if (f.look.scarf >= 0) {
        tmp.local
          .makeTranslation(0, neckY(height), 0)
          .scale(tmp.s.setScalar(rel));
        tmp.out.multiplyMatrices(tmp.base, tmp.local);
        put(
          scarfMesh,
          tmp.out,
          SCARF_COLOURS[f.look.scarf % SCARF_COLOURS.length]!,
        );
      }
    }
    for (const mesh of group.children as InstancedMesh[]) {
      const n = used.get(mesh) ?? 0;
      const before = mesh.count;
      mesh.count = n;
      mesh.visible = n > 0;
      if (n > 0 || before > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    return figures.length;
  }

  return {
    group,
    heights,
    update,
    /** Draw calls the crowd makes this frame. */
    get calls() {
      return group.children.filter((m) => m.visible).length;
    },
    dispose() {
      for (const mesh of group.children as InstancedMesh[]) mesh.dispose();
      for (const geometry of owned) geometry.dispose();
      for (const mesh of meshes.values()) (mesh.material as Material).dispose();
      group.removeFromParent();
    },
  };
}

export type LightCrowd = ReturnType<typeof createLightCrowd>;
