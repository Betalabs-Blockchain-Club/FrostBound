/* Geometry for what the stages add, and the one place visibility is decided. */
import {
  BoxGeometry,
  BufferGeometry,
  DataTexture,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Sprite,
  SpriteMaterial,
  AdditiveBlending,
  type Box3,
  type Material,
  type Object3D,
  Vector3,
} from "three";
import { findPart } from "../npc/poses.js";
import type { Point } from "../townPlan.js";
import type { VillageStage } from "./stages.js";

const solidMaterial = (color: string) => new MeshStandardMaterial({ color });

function box(
  size: [number, number, number],
  material: Material,
  position: [number, number, number],
): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  return mesh;
}

/** A painted board; plain where there is no canvas (tests). */
function sign(text: string): Mesh {
  let map: CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#6b3f22";
      context.fillRect(0, 0, 256, 96);
      context.strokeStyle = "#f3d58a";
      context.lineWidth = 8;
      context.strokeRect(6, 6, 244, 84);
      context.fillStyle = "#fff6dc";
      context.font = "bold 34px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, 128, 50, 230);
      map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
    }
  }
  return new Mesh(
    new BoxGeometry(2.2, 0.82, 0.08),
    new MeshBasicMaterial(map ? { map } : { color: "#6b3f22" }),
  );
}

/** Turns towards the path, standing on the face of the footprint. */
function facing(bounds: Box3, door: Point, out: number) {
  const centre = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const [dx, dz] = [door[0] - centre.x, door[1] - centre.z];
  const alongX = Math.abs(dx) / size.x > Math.abs(dz) / size.z;
  const angle = alongX
    ? dx > 0
      ? Math.PI / 2
      : -Math.PI / 2
    : dz > 0
      ? 0
      : Math.PI;
  const half = (alongX ? size.x : size.z) / 2 + out;
  return {
    position: new Vector3(
      centre.x + Math.sin(angle) * half,
      0,
      centre.z + Math.cos(angle) * half,
    ),
    angle,
    width: alongX ? size.z : size.x,
  };
}

/** An empty plot: trodden snow, stakes and rope, timber and a sign. */
export function siteMarker(bounds: Box3, door: Point): Group {
  const group = new Group();
  group.name = "site";
  const centre = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const [w, d] = [Math.max(2.4, size.x), Math.max(2.4, size.z)];
  const wood = solidMaterial("#8a5a34");
  const rope = solidMaterial("#c8453c");
  group.add(
    box([w, 0.08, d], solidMaterial("#c3cbd8"), [centre.x, 0.05, centre.z]),
  );
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      group.add(
        box([0.16, 0.9, 0.16], wood, [
          centre.x + (sx * w) / 2,
          0.45,
          centre.z + (sz * d) / 2,
        ]),
      );
  for (const s of [-1, 1]) {
    group.add(
      box([w, 0.05, 0.05], rope, [centre.x, 0.75, centre.z + (s * d) / 2]),
      box([0.05, 0.05, d], rope, [centre.x + (s * w) / 2, 0.75, centre.z]),
    );
  }
  for (let i = 0; i < 5; i++)
    group.add(
      box([w * 0.5, 0.14, 0.22], wood, [
        centre.x - w * 0.1,
        0.16 + Math.floor(i / 3) * 0.15,
        centre.z - d * 0.15 + (i % 3) * 0.26,
      ]),
    );
  const front = facing(bounds, door, 0.15);
  const board = sign("COMING SOON");
  board.position.set(front.position.x, 1.25, front.position.z);
  board.rotation.y = front.angle;
  group.add(
    board,
    box([0.12, 1.2, 0.12], wood, [front.position.x, 0.6, front.position.z]),
  );
  return group;
}

/** Planks nailed across the front, and a board saying so. */
export function closedBoards(bounds: Box3, door: Point): Group {
  const group = new Group();
  group.name = "closed";
  const front = facing(bounds, door, 0.12);
  const wood = solidMaterial("#5d3a22");
  const width = Math.min(3.2, Math.max(1.6, front.width * 0.7));
  const holder = new Group();
  holder.position.copy(front.position);
  holder.rotation.y = front.angle;
  for (const tilt of [-0.45, 0.45]) {
    const plank = box([width, 0.2, 0.08], wood, [0, 1.1, 0]);
    plank.rotation.z = tilt;
    holder.add(plank);
  }
  const board = sign("CLOSED");
  board.position.set(0, 1.9, 0.1);
  holder.add(board);
  group.add(holder);
  return group;
}

/**
 * Unlit and dimmed. A clone carries none of the night glow, so a shuttered
 * building stays dark. Returns what puts the lit materials back.
 */
export function darken(object: Object3D): () => void {
  const undo: (() => void)[] = [];
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const lit = child.material as Material;
    if (Array.isArray(child.material) || !("color" in lit)) return;
    const dim = lit.clone() as MeshStandardMaterial;
    dim.color.multiplyScalar(0.5);
    dim.userData = { unlit: true };
    child.material = dim;
    undo.push(() => {
      child.material = lit;
      dim.dispose();
    });
  });
  return () => undo.forEach((restore) => restore());
}

const FLAGS = ["#d63a3a", "#2f8f4e", "#f2c14e", "#f4f4f4"];

/** Sagging strings of pennants with a bright bulb between each pair. */
export function bunting(spans: readonly (readonly [Point, Point])[]): Group {
  const group = new Group();
  group.name = "bunting";
  const positions: number[][] = FLAGS.map(() => []);
  const bulbs: number[] = [];
  let n = 0;
  for (const [a, b] of spans) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(4, Math.round(length / 0.8));
    const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[1] + (b[1] - a[1]) * t;
      const y = 5.4 - Math.sin(Math.PI * t) * 0.6;
      positions[n++ % FLAGS.length]!.push(
        ...[x - ux * 0.2, y, z - uz * 0.2],
        ...[x + ux * 0.2, y, z + uz * 0.2],
        ...[x, y - 0.42, z],
      );
      bulbs.push(x + ux * 0.4, y, z + uz * 0.4);
    }
  }
  positions.forEach((points, i) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    group.add(
      new Mesh(
        geometry,
        new MeshBasicMaterial({ color: FLAGS[i]!, side: DoubleSide }),
      ),
    );
  });
  const bulb = new IcosahedronGeometry(0.09, 0);
  const glow = new MeshBasicMaterial({ color: "#ffd97a" });
  for (let i = 0; i < bulbs.length; i += 3) {
    const mesh = new Mesh(bulb, glow);
    mesh.position.set(bulbs[i]!, bulbs[i + 1]!, bulbs[i + 2]!);
    group.add(mesh);
  }
  return group;
}

/** Around the square, then across the streets that leave it. */
export function buntingSpans(stage: 3 | 4): [Point, Point][] {
  const ring = Array.from({ length: 8 }, (_, i): Point => {
    const angle = ((i + 0.5) / 8) * Math.PI * 2;
    return [Math.cos(angle) * 10.6, Math.sin(angle) * 10.6];
  });
  const spans = ring.map((p, i): [Point, Point] => [p, ring[(i + 1) % 8]!]);
  if (stage === 3) return spans.filter((_, i) => i % 2 === 0);
  return [
    ...spans,
    [
      [-3.2, -16],
      [3.2, -16],
    ],
    [
      [-3.2, -23],
      [3.2, -23],
    ],
    [
      [-3.6, 20],
      [3.6, 20],
    ],
    [
      [16, -3.2],
      [16, 3.2],
    ],
    [
      [23, -3.2],
      [23, 3.2],
    ],
    [
      [-16, -3.2],
      [-16, 3.2],
    ],
    [
      [-23, -3.2],
      [-23, 3.2],
    ],
  ];
}

/** Foliage, snow and trunk; every other colour on the body is an ornament. */
const FOLIAGE = ["#f1feff", "#516833", "#445121", "#60513f", "#644024"].map(
  (hex) => new Color(hex),
);
const stripped = new WeakMap<BufferGeometry, BufferGeometry>();
const originals = new WeakMap<Mesh, BufferGeometry>();

/** A copy of the tree without its moulded ornaments; the model is not edited. */
function bareGeometry(geometry: BufferGeometry): BufferGeometry {
  let bare = stripped.get(geometry);
  if (bare) return bare;
  const colors = geometry.getAttribute("color");
  const index = geometry.getIndex();
  if (!colors || !index) return geometry;
  const color = new Color();
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    color.fromBufferAttribute(colors, index.getX(i));
    const foliage = FOLIAGE.some(
      (f) =>
        Math.abs(f.r - color.r) +
          Math.abs(f.g - color.g) +
          Math.abs(f.b - color.b) <
        0.03,
    );
    if (foliage) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  bare = geometry.clone();
  bare.setIndex(keep);
  stripped.set(geometry, bare);
  return bare;
}

/**
 * The common tree at one stage: bare, first lights, fully dressed, then crowned.
 * Uses the tree's own parts and returns the pieces the kit does not have.
 */
export function dressTree(tree: Object3D, stage: VillageStage | null): Group {
  const extras = new Group();
  extras.name = "tree-extras";
  const body = findPart(tree, "village-christmas-tree-body");
  if (body instanceof Mesh) {
    const full = originals.get(body) ?? (body.geometry as BufferGeometry);
    originals.set(body, full);
    body.geometry = stage === 1 || stage === 2 ? bareGeometry(full) : full;
  }
  const show = (name: string, on: boolean) => {
    const part = findPart(tree, name);
    if (part) part.visible = on;
  };
  const baubles = stage === null ? 4 : [0, 2, 4, 4][stage - 1]!;
  for (let i = 0; i < 4; i++) show(`bauble-hang-${i}`, i < baubles);
  show("star", stage === null || stage === 4);
  if (stage === null || stage < 2) return extras;

  // Initial decorations: a spiral of lamps, which needs no night to be seen.
  const lamp = new IcosahedronGeometry(0.13, 0);
  const warm = new MeshBasicMaterial({ color: "#ffd25e" });
  for (let i = 0; i < 40; i++) {
    const y = 2 + (i / 40) * 5.2;
    const radius = 3.15 - (y - 2) * 0.47;
    const bulb = new Mesh(lamp, warm);
    bulb.position.set(
      Math.cos(i * 1.9) * radius,
      y,
      Math.sin(i * 1.9) * radius,
    );
    extras.add(bulb);
  }
  if (stage < 3) return extras;

  const garland = solidMaterial("#e8b84a");
  const bell = solidMaterial("#f0c75e");
  const tiers: [number, number][] = [
    [2.8, 2.3],
    [2.15, 3.9],
    [1.5, 5.4],
  ];
  for (const [radius, y] of tiers) {
    const ring = new Mesh(new TorusGeometry(radius, 0.08, 6, 48), garland);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    extras.add(ring);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + y;
      const shape = new Mesh(new CylinderGeometry(0.08, 0.2, 0.3, 8), bell);
      shape.position.set(
        Math.cos(angle) * radius,
        y - 0.22,
        Math.sin(angle) * radius,
      );
      extras.add(shape);
    }
  }
  if (stage === 4) extras.add(treeStarGlow());
  return extras;
}

/** A soft radial falloff: bright at the centre, nothing at the rim. */
function glowTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - (size - 1) / 2, y - (size - 1) / 2) / (size / 2);
      // Hot core, a long warm shoulder, nothing at the rim.
      const a = Math.max(0, 1 - d);
      const alpha = Math.min(1, a ** 2.2 * 1.35);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 200 + Math.round(36 * a);
      data[i + 2] = 130 + Math.round(60 * a);
      data[i + 3] = Math.round(alpha * 255);
    }
  const texture = new DataTexture(data, size, size);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Grand Celebration's star on the Common Tree: a warm golden glow and a wider,
 * fainter bloom, breathing slowly. Two camera-facing sprites sharing one
 * texture; nothing hard-edged, and it never blocks a click.
 */
function treeStarGlow(): Group {
  const map = glowTexture();
  const group = new Group();
  const layer = (scale: number, opacity: number, color: string) => {
    const sprite = new Sprite(
      new SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    );
    sprite.scale.set(scale, scale, 1);
    sprite.position.y = 10.1;
    sprite.raycast = () => {};
    sprite.userData = { base: opacity, size: scale };
    return sprite;
  };
  const glow = layer(4.6, 1, "#ffe0a0");
  const bloom = layer(11, 0.55, "#ffb85a");
  // A slow breath, out of step between the two; time read as the frame draws.
  glow.onBeforeRender = () => pulse(glow, 0);
  bloom.onBeforeRender = () => pulse(bloom, 1.3);
  group.add(bloom, glow);
  return group;
}

function pulse(sprite: Sprite, phase: number) {
  const wave = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * 1.9 + phase);
  const { base, size } = sprite.userData as { base: number; size: number };
  sprite.material.opacity = base * (0.78 + 0.22 * wave);
  const s = size * (0.94 + 0.08 * wave);
  sprite.scale.set(s, s, 1);
}

/** Releases what was built here; the kit's own meshes are left alone. */
export function disposeBuilt(root: Object3D): void {
  root.traverse((object) => {
    if (object instanceof Sprite) {
      object.material.map?.dispose();
      object.material.dispose();
      return;
    }
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    const material = object.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
  });
  root.removeFromParent();
}
