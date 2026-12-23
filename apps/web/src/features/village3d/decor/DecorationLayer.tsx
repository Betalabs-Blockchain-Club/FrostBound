import { useEffect, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AdditiveBlending,
  BoxGeometry,
  ExtrudeGeometry,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  Box3,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { glowLevel } from "../atmosphere/glow.js";
import { polyforkAssetUrl } from "../focusedEnvironments.js";
import type { Layout, ModelKind, ModelSpot, Placed } from "./layout.js";

const MODEL_FILES: Record<ModelKind, string> = {
  tree: "front-yard-fir-tree.glb",
  snowman: "snowman.glb",
  candy: "candy-cane-path-markers.glb",
  arch: "candy-cane-arch.glb",
  stall: "christmas-market-stall.glb",
  ornament: "giant-lawn-ornament-ball.glb",
  reindeer: "light-up-wireframe-reindeer.glb",
  inflatable: "christmas-yard-inflatable.glb",
  gingerbread: "gingerbread-house.glb",
  bigPresent: "big-wrapped-present.glb",
};
const KINDS = Object.keys(MODEL_FILES) as ModelKind[];
/** Every decoration model, in the order the layer asks for them. */
export const DECOR_URLS = KINDS.map((kind) =>
  polyforkAssetUrl(MODEL_FILES[kind]),
);

/** The four colour groups of string lights, each twinkling on its own beat. */
const BULB_COLOURS = ["#ffe9a8", "#ffc24a", "#ff6a55", "#7be39a"] as const;
const GIFT_COLOURS = [
  "#c8393f",
  "#2f6f4e",
  "#3b5fae",
  "#e9b949",
  "#8a4fb0",
  "#f4efe6",
] as const;
const RIBBON_COLOURS = ["#f2c14e", "#f4efe6", "#c8393f", "#2f6f4e"] as const;
const BAUBLE_COLOURS = [
  "#d6403f",
  "#f2c14e",
  "#4d7fd0",
  "#e6e9ef",
  "#3fa06a",
] as const;

const up = new Vector3(0, 1, 0);
const right = new Vector3(1, 0, 0);
const m = {
  base: new Matrix4(),
  local: new Matrix4(),
  out: new Matrix4(),
  q: new Quaternion(),
  p: new Vector3(),
  s: new Vector3(),
  v: new Vector3(),
  c: new Color(),
};

/** `T * R(yaw) * S`, the placement every decoration shares. */
function place(
  out: Matrix4,
  x: number,
  y: number,
  z: number,
  yaw: number,
  sx: number,
  sy = sx,
  sz = sx,
) {
  return out.compose(
    m.p.set(x, y, z),
    m.q.setFromAxisAngle(up, yaw),
    m.s.set(sx, sy, sz),
  );
}

/**
 * A soft light on a quad: a billboard round an instance's centre, or a disc
 * lying on the ground. Additive, no texture, no real light.
 */
function glowMaterial(color: string, size: number, flat = false) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
    uniforms: {
      uColor: { value: new Color(color) },
      uStrength: { value: 0 },
      uSize: { value: size },
    },
    vertexShader: flat
      ? `
        uniform float uSize;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position * uSize * length(instanceMatrix[0].xyz);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }`
      : `
        uniform float uSize;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          centre.xy += position.xy * uSize * length(instanceMatrix[0].xyz);
          gl_Position = projectionMatrix * centre;
        }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - d), 2.4) * uStrength;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

/** A five-pointed star with depth, crossed with itself to read from any side. */
function starGeometry(radius: number) {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.45;
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const front = new ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: false,
  });
  front.translate(0, 0, -0.035);
  const side = front.clone().rotateY(Math.PI / 2);
  return mergeGeometries([front, side])!;
}

interface Built {
  group: Group;
  /** Sets how much of everything is standing. */
  show: (progress: number) => void;
  /** Every instance standing now, by category. */
  counts: () => Record<string, number>;
  twinkle: (time: number, night: number) => void;
  dispose: () => void;
}

/** An instanced mesh of `items`, ascending in rank, filled by `fill`. */
function instanced<T extends Placed>(
  geometry: BufferGeometry,
  material: Material,
  items: readonly T[],
  fill: (item: T, matrix: Matrix4, colour: Color) => void,
  coloured = false,
) {
  const sorted = [...items].sort((a, b) => a.rank - b.rank);
  const mesh = new InstancedMesh(
    geometry,
    material,
    Math.max(1, sorted.length),
  );
  sorted.forEach((item, i) => {
    fill(item, m.out, m.c);
    mesh.setMatrixAt(i, m.out);
    if (coloured) mesh.setColorAt(i, m.c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  // A scatter across the whole village is never worth culling piecemeal.
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.raycast = () => {};
  mesh.count = 0;
  return { mesh, ranks: sorted.map((s) => s.rank) };
}

/** How many of an ascending list are at or below `progress`. */
function upTo(ranks: readonly number[], progress: number) {
  let lo = 0;
  let hi = ranks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranks[mid]! <= progress) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function bowGeometry() {
  const loop = (side: number) =>
    new ConeGeometry(0.09, 0.2, 5)
      .rotateZ((side * Math.PI) / 2)
      .translate(side * 0.1, 0, 0);
  return mergeGeometries([loop(-1), loop(1), new SphereGeometry(0.05, 6, 4)])!;
}

function ribbonGeometry() {
  return mergeGeometries([
    new BoxGeometry(1.04, 1.04, 0.16),
    new BoxGeometry(0.16, 1.04, 1.04),
    new BoxGeometry(1.04, 0.16, 1.04),
  ])!;
}

/** A GLB as instances: one InstancedMesh per mesh the model is made of. */
function instancedModel(
  model: Object3D,
  spots: readonly ModelSpot[],
  into: Group,
  made: InstancedMesh[],
  ranks: number[][],
) {
  const sorted = [...spots].sort((a, b) => a.rank - b.rank);
  if (!sorted.length) return;
  model.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  // Stands on its own base, centred, one metre of model per `height`.
  const normal = new Matrix4().makeTranslation(
    -centre.x,
    -box.min.y,
    -centre.z,
  );
  const inverse = new Matrix4().copy(model.matrixWorld).invert();
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const mesh = new InstancedMesh(
      child.geometry,
      child.material,
      sorted.length,
    );
    // The mesh where it sits in the model, then the model on its own base.
    const whole = new Matrix4()
      .copy(normal)
      .multiply(inverse)
      .multiply(child.matrixWorld);
    sorted.forEach((spot, i) => {
      const k = spot.height / (size.y || 1);
      place(m.out, spot.x, spot.y, spot.z, spot.yaw, k);
      m.out.multiply(whole);
      mesh.setMatrixAt(i, m.out);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.count = 0;
    into.add(mesh);
    made.push(mesh);
    ranks.push(sorted.map((s) => s.rank));
  });
}

function build(
  layout: Layout,
  models: Partial<Record<ModelKind, Object3D>>,
): Built {
  const group = new Group();
  group.name = "decorations";
  const small = new Group();
  small.name = "decoration-details";
  group.add(small);
  const owned: BufferGeometry[] = [];
  const materials: Material[] = [];
  const track = <T extends BufferGeometry>(g: T) => (owned.push(g), g);
  const material = <T extends Material>(x: T) => (materials.push(x), x);
  const lists: { mesh: InstancedMesh; ranks: number[]; name: string }[] = [];
  const add = (
    name: string,
    built: { mesh: InstancedMesh; ranks: number[] },
    into: Group = group,
  ) => {
    into.add(built.mesh);
    lists.push({ ...built, name });
  };

  // String lights: a bulb per colour group, and the cable under them.
  const bulbShape = track(new IcosahedronGeometry(0.1, 0));
  const bulbMaterials = BULB_COLOURS.map((c) =>
    material(new MeshBasicMaterial({ color: c })),
  );
  BULB_COLOURS.forEach((_, g) =>
    add(
      `bulbs${g}`,
      instanced(
        bulbShape,
        bulbMaterials[g]!,
        layout.bulbs.filter((b) => b.group === g),
        (b, out) => place(out, b.x, b.y, b.z, 0, b.size),
      ),
      small,
    ),
  );
  // Each bulb's soft glow, so a strand reads as light rather than as beads.
  const quad = track(new PlaneGeometry(1, 1));
  const bulbHalos = BULB_COLOURS.map((c) => material(glowMaterial(c, 0.95)));
  BULB_COLOURS.forEach((_, g) =>
    add(
      `glowBulbs${g}`,
      instanced(
        quad,
        bulbHalos[g]!,
        layout.bulbs.filter((b) => b.group === g),
        (b, out) => place(out, b.x, b.y, b.z, 0, b.size),
      ),
      small,
    ),
  );
  // The cable under each strand: a thin box from bulb to bulb.
  add(
    "cables",
    instanced(
      track(new BoxGeometry(1, 0.05, 0.05)),
      material(new MeshBasicMaterial({ color: "#2c4634" })),
      layout.cables.map((c) => ({
        ...c,
        x: c.from[0],
        y: c.from[1],
        z: c.from[2],
      })),
      (c, out) => {
        const [dx, dy, dz] = [
          c.to[0] - c.from[0],
          c.to[1] - c.from[1],
          c.to[2] - c.from[2],
        ];
        const length = Math.hypot(dx, dy, dz) || 1;
        m.q.setFromUnitVectors(
          right,
          m.p.set(dx / length, dy / length, dz / length),
        );
        out.compose(
          m.v.set(c.from[0] + dx / 2, c.from[1] + dy / 2, c.from[2] + dz / 2),
          m.q,
          m.s.set(length, 1, 1),
        );
      },
    ),
    small,
  );

  // Presents: a box and its ribbon, one colour each, in heaps.
  const boxShape = track(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const giftMaterial = material(
    new MeshStandardMaterial({ roughness: 0.7, flatShading: true }),
  );
  const ribbonShape = track(ribbonGeometry().translate(0, 0.5, 0));
  const ribbonMaterial = material(
    new MeshStandardMaterial({ roughness: 0.5, flatShading: true }),
  );
  const giftPlace = (g: (typeof layout.gifts)[number], out: Matrix4) =>
    place(out, g.x, g.y, g.z, g.yaw, g.w, g.h, g.d);
  add(
    "gifts",
    instanced(
      boxShape,
      giftMaterial,
      layout.gifts,
      (g, out, c) => {
        giftPlace(g, out);
        c.set(GIFT_COLOURS[g.colour % GIFT_COLOURS.length]!);
      },
      true,
    ),
  );
  add(
    "ribbons",
    instanced(
      ribbonShape,
      ribbonMaterial,
      layout.gifts,
      (g, out, c) => {
        giftPlace(g, out);
        c.set(RIBBON_COLOURS[g.ribbon % RIBBON_COLOURS.length]!);
      },
      true,
    ),
  );

  // Ornaments, tree stars, bells.
  add(
    "baubles",
    instanced(
      track(new IcosahedronGeometry(1, 1)),
      material(
        new MeshStandardMaterial({
          roughness: 0.3,
          metalness: 0.3,
          flatShading: true,
        }),
      ),
      layout.baubles,
      (b, out, c) => {
        place(out, b.x, b.y, b.z, 0, b.size);
        c.set(BAUBLE_COLOURS[b.colour % BAUBLE_COLOURS.length]!);
      },
      true,
    ),
    small,
  );
  const starMaterial = material(new MeshBasicMaterial({ color: "#ffd88a" }));
  const starHalo = material(glowMaterial("#ffc866", 2.4));
  add(
    "stars",
    instanced(track(starGeometry(0.38)), starMaterial, layout.stars, (s, out) =>
      place(out, s.x, s.y + 0.1, s.z, 0, 1),
    ),
  );
  add(
    "glowStars",
    instanced(quad, starHalo, layout.stars, (s, out) =>
      place(out, s.x, s.y + 0.1, s.z, 0, 1),
    ),
    small,
  );
  add(
    "bells",
    instanced(
      track(new ConeGeometry(0.11, 0.2, 8).translate(0, -0.1, 0)),
      material(
        new MeshStandardMaterial({
          color: "#f0c75e",
          metalness: 0.4,
          roughness: 0.35,
        }),
      ),
      layout.bells,
      (b, out) => place(out, b.x, b.y, b.z, 0, 2.2),
    ),
    small,
  );

  // Wreaths with bows, and garlands swung between them.
  const wreathMaterial = material(
    new MeshStandardMaterial({
      color: "#2f6f4e",
      roughness: 0.9,
      flatShading: true,
    }),
  );
  add(
    "wreaths",
    instanced(
      track(new TorusGeometry(0.36, 0.11, 6, 14)),
      wreathMaterial,
      layout.wreaths,
      (w, out) => place(out, w.x, w.y, w.z, w.yaw, w.scale),
    ),
    small,
  );
  add(
    "bows",
    instanced(
      track(bowGeometry()),
      material(
        new MeshStandardMaterial({
          color: "#c8393f",
          roughness: 0.6,
          flatShading: true,
        }),
      ),
      layout.wreaths,
      (w, out) => {
        place(out, w.x, w.y, w.z, w.yaw, w.scale);
        out.multiply(m.local.makeTranslation(0, -0.34, 0.1));
      },
    ),
    small,
  );
  add(
    "swags",
    instanced(
      track(new TorusGeometry(0.5, 0.1, 5, 12, Math.PI).rotateZ(Math.PI)),
      wreathMaterial,
      layout.swags,
      (s, out) =>
        place(out, s.x, s.y + 0.1, s.z, s.yaw, s.scale * 0.95, 0.5, 1),
    ),
    small,
  );

  // Lantern posts: a slim pole, a small glowing lantern, a red cap, a halo
  // and a pool of warm light on the snow beneath.
  const poleShape = track(
    new CylinderGeometry(0.07, 0.12, 1, 6).translate(0, 0.5, 0),
  );
  add(
    "poles",
    instanced(
      poleShape,
      material(new MeshStandardMaterial({ color: "#2a2f36", roughness: 0.6 })),
      layout.posts,
      (p, out) => place(out, p.x, p.y, p.z, 0, 1, p.height, 1),
    ),
  );
  const lanternMaterial = material(new MeshBasicMaterial({ color: "#ffcf86" }));
  add(
    "lanterns",
    instanced(
      track(new CylinderGeometry(0.22, 0.16, 0.5, 6)),
      lanternMaterial,
      layout.posts,
      (p, out) => place(out, p.x, p.y + p.height + 0.28, p.z, 0, 1),
    ),
  );
  add(
    "caps",
    instanced(
      track(new ConeGeometry(0.32, 0.3, 6)),
      material(
        new MeshStandardMaterial({
          color: "#a3302f",
          roughness: 0.7,
          flatShading: true,
        }),
      ),
      layout.posts,
      (p, out) => place(out, p.x, p.y + p.height + 0.68, p.z, 0, 1),
    ),
  );
  const lanternHalo = material(glowMaterial("#ffb25a", 3.4));
  add(
    "glowLanterns",
    instanced(quad, lanternHalo, layout.posts, (p, out) =>
      place(out, p.x, p.y + p.height + 0.3, p.z, 0, 1),
    ),
    small,
  );
  const pool = material(glowMaterial("#e8912f", 6.5, true));
  add(
    "glowPools",
    instanced(
      track(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      pool,
      layout.posts,
      (p, out) => place(out, p.x, p.y + 0.09, p.z, 0, 1),
    ),
    small,
  );

  // Models from the village's own kit.
  const modelMeshes: InstancedMesh[] = [];
  const modelRanks: number[][] = [];
  for (const kind of KINDS) {
    const model = models[kind];
    if (!model) continue;
    instancedModel(
      model,
      layout.models.filter((s) => s.kind === kind),
      group,
      modelMeshes,
      modelRanks,
    );
  }
  modelMeshes.forEach((mesh, i) =>
    lists.push({ mesh, ranks: modelRanks[i]!, name: "models" }),
  );

  const counts = () => {
    const total: Record<string, number> = {};
    for (const { mesh, name } of lists) {
      // Halos belong to the things they light: never counted twice.
      if (name.startsWith("glow")) continue;
      const key = name.replace(/\d+$/, "");
      // A model is several meshes sharing one set of spots: count the spots.
      const n = name === "models" ? 0 : mesh.count;
      total[key] = (total[key] ?? 0) + n;
    }
    total.models = modelMeshes.length
      ? Math.max(...modelMeshes.map((x) => x.count))
      : 0;
    return total;
  };

  return {
    group,
    show(progress) {
      for (const { mesh, ranks } of lists) mesh.count = upTo(ranks, progress);
      // A model's meshes each hold the same spots; their sum is not the count.
    },
    counts,
    twinkle(time, night) {
      // Each colour breathes on its own beat; brighter once it is dark.
      bulbMaterials.forEach((material, g) => {
        const wave = 0.72 + 0.28 * Math.sin(time * (2.1 + g * 0.7) + g * 1.9);
        const level = wave * (0.85 + 0.35 * night);
        material.color.set(BULB_COLOURS[g]!).multiplyScalar(level);
        // The halo follows: a hint by day, a bloom in the dark.
        bulbHalos[g]!.uniforms.uStrength!.value = wave * (0.1 + 0.62 * night);
      });
      const steady = 0.92 + 0.08 * Math.sin(time * 3);
      lanternMaterial.color
        .set("#ffcf86")
        .multiplyScalar(0.8 + 0.35 * night + 0.05 * Math.sin(time * 3));
      lanternHalo.uniforms.uStrength!.value = steady * (0.06 + 0.5 * night);
      pool.uniforms.uStrength!.value = steady * (0.02 + 0.42 * night);
      starHalo.uniforms.uStrength!.value = steady * (0.15 + 0.6 * night);
    },
    dispose() {
      group.removeFromParent();
      owned.forEach((g) => g.dispose());
      materials.forEach((x) => x.dispose());
      for (const { mesh } of lists) mesh.dispose();
    },
  };
}

export function DecorationLayer({
  layout,
  progress,
  visible,
}: {
  layout: Layout;
  progress: number;
  visible: boolean;
}) {
  const gltfs = useGLTF(DECOR_URLS);
  // Built in an effect, so that a development remount frees it and builds
  // it again instead of leaving a disposed group behind.
  const [built, setBuilt] = useState<Built | null>(null);
  useEffect(() => {
    const models: Partial<Record<ModelKind, Object3D>> = {};
    KINDS.forEach((kind, i) => (models[kind] = gltfs[i]!.scene));
    const next = build(layout, models);
    setBuilt(next);
    return () => {
      next.dispose();
      setBuilt(null);
    };
  }, [layout, gltfs]);
  // Only the count of what is drawn changes with progress.
  useEffect(() => {
    built?.show(progress);
  }, [built, progress]);
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => {
    if (!import.meta.env.DEV || !built) return;
    (window as { __decor?: unknown }).__decor = { layout, built };
  }, [layout, built]);
  useFrame((state) => {
    if (!visible || !built) return;
    built.twinkle(state.clock.elapsedTime, glowLevel.value);
    // Small details are not worth drawing from high above the village.
    const far = state.camera.position.length() > 170;
    const details = built.group.getObjectByName("decoration-details");
    if (details) details.visible = !far;
    if (import.meta.env.DEV) {
      const counts = built.counts();
      canvas.dataset.decorProgress = progress.toFixed(2);
      canvas.dataset.decorCounts = JSON.stringify(counts);
      canvas.dataset.decor = String(
        Object.entries(counts)
          .filter(([k]) => k !== "cables")
          .reduce((a, [, v]) => a + v, 0),
      );
    }
  });
  return built ? (
    <primitive object={built.group} visible={visible} dispose={null} />
  ) : null;
}
