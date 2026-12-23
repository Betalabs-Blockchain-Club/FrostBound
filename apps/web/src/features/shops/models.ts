/*
 * Product models. Kit models are used where they exist. The rest are built here
 * from simple shapes, because the kit has no baubles, sweets or woollens.
 */
import {
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  Box3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { buildFurniture } from "../cottage/furniture.js";

const GOLD = "#e8b84a";

function part(
  group: Group,
  geometry: BufferGeometry,
  colour: string,
  at: [number, number, number] = [0, 0, 0],
  turn: [number, number, number] = [0, 0, 0],
  glow = 0,
) {
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({
      color: colour,
      flatShading: true,
      emissive: glow ? colour : "#000000",
      emissiveIntensity: glow,
    }),
  );
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.userData.glows = glow > 0;
  group.add(mesh);
  return mesh;
}

const ball = (r: number, detail = 1) => new IcosahedronGeometry(r, detail);
const tube = (points: [number, number, number][], r: number) =>
  new TubeGeometry(
    new CatmullRomCurve3(points.map((p) => new Vector3(...p))),
    40,
    r,
    8,
  );

function starGeometry(outer: number, inner: number, points: number) {
  const shape = new Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? inner : outer;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 1,
  }).translate(0, 0, -0.05);
}

function jar(g: Group, sweet: (i: number) => [BufferGeometry, string]) {
  const glass = part(
    g,
    new CylinderGeometry(0.34, 0.34, 0.72, 16),
    "#d7eef8",
    [0, 0.36, 0],
  );
  const material = glass.material as MeshStandardMaterial;
  material.transparent = true;
  material.opacity = 0.32;
  part(g, new CylinderGeometry(0.37, 0.37, 0.1, 16), "#c8393f", [0, 0.77, 0]);
  for (let i = 0; i < 24; i++) {
    const [geometry, colour] = sweet(i);
    const a = i * 2.4;
    part(
      g,
      geometry,
      colour,
      [Math.cos(a) * 0.2, 0.1 + i * 0.022, Math.sin(a) * 0.2],
      [a, i, 0],
    );
  }
}

const SHAPES: Record<string, (g: Group) => void> = {
  lantern: (g) => {
    part(g, new BoxGeometry(0.5, 0.08, 0.5), "#8a6a2f", [0, 0.04, 0]);
    part(
      g,
      new BoxGeometry(0.34, 0.5, 0.34),
      "#ffd27a",
      [0, 0.33, 0],
      [0, 0, 0],
      0.9,
    );
    for (const x of [-0.2, 0.2])
      for (const z of [-0.2, 0.2])
        part(g, new BoxGeometry(0.05, 0.56, 0.05), "#8a6a2f", [x, 0.34, z]);
    part(
      g,
      new ConeGeometry(0.38, 0.22, 4),
      "#8a6a2f",
      [0, 0.72, 0],
      [0, Math.PI / 4, 0],
    );
    part(g, new TorusGeometry(0.1, 0.025, 8, 16), "#8a6a2f", [0, 0.9, 0]);
  },
  strand: (g) => {
    const wire: [number, number, number][] = [
      [-0.75, 0.75, 0],
      [-0.35, 0.3, 0.1],
      [0.05, 0.6, -0.1],
      [0.45, 0.25, 0.1],
      [0.75, 0.7, 0],
    ];
    part(g, tube(wire, 0.015), "#1f4a2c");
    const curve = new CatmullRomCurve3(wire.map((p) => new Vector3(...p)));
    for (let i = 0; i < 11; i++) {
      const p = curve.getPoint(i / 10);
      part(
        g,
        ball(0.07),
        ["#ff5a4f", "#ffd23f", "#46d17f", "#4aa8ff"][i % 4]!,
        [p.x, p.y - 0.08, p.z],
        [0, 0, 0],
        0.9,
      );
    }
  },
  bauble: (g) => {
    part(g, ball(0.42, 3), "#c8393f", [0, 0.42, 0]);
    part(
      g,
      new TorusGeometry(0.42, 0.035, 8, 40),
      GOLD,
      [0, 0.42, 0],
      [Math.PI / 2, 0, 0],
    );
    part(g, new CylinderGeometry(0.11, 0.13, 0.12, 12), GOLD, [0, 0.88, 0]);
    part(g, new TorusGeometry(0.07, 0.018, 8, 16), GOLD, [0, 1.0, 0]);
  },
  snowflake: (g) => {
    for (let i = 0; i < 3; i++) {
      const turn = (i * Math.PI) / 3;
      part(
        g,
        new BoxGeometry(0.07, 1, 0.07),
        "#cfeaff",
        [0, 0.55, 0],
        [0, 0, turn],
        0.25,
      );
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      part(
        g,
        ball(0.085, 0),
        "#ffffff",
        [-Math.sin(a) * 0.5, 0.55 + Math.cos(a) * 0.5, 0],
        [0, 0, 0],
        0.3,
      );
    }
    part(g, new TorusGeometry(0.06, 0.015, 8, 16), GOLD, [0, 1.15, 0]);
  },
  star: (g) => {
    part(g, starGeometry(0.55, 0.24, 5), GOLD, [0, 0.55, 0], [0, 0, 0], 0.35);
  },
  bell: (g) => {
    part(g, new CylinderGeometry(0.16, 0.36, 0.5, 20), "#c9d4dd", [0, 0.42, 0]);
    part(g, ball(0.16, 2), "#c9d4dd", [0, 0.66, 0]);
    part(
      g,
      new TorusGeometry(0.36, 0.05, 8, 24),
      "#aebbc7",
      [0, 0.17, 0],
      [Math.PI / 2, 0, 0],
    );
    part(g, ball(0.09), GOLD, [0, 0.09, 0]);
    part(g, new TorusGeometry(0.08, 0.025, 8, 16), "#c8393f", [0, 0.88, 0]);
  },
  ribbon: (g) => {
    for (const side of [-1, 1]) {
      part(
        g,
        new TorusGeometry(0.24, 0.09, 6, 20),
        "#a8202e",
        [side * 0.25, 0.68, 0],
        [0, 0, side * 0.4],
      );
      part(
        g,
        new BoxGeometry(0.17, 0.6, 0.05),
        "#a8202e",
        [side * 0.17, 0.33, 0],
        [0, 0, side * 0.35],
      );
    }
    part(g, ball(0.13), "#8a1622", [0, 0.66, 0]);
  },
  topper: (g) => {
    part(g, new ConeGeometry(0.22, 0.45, 8), GOLD, [0, 0.22, 0]);
    part(
      g,
      starGeometry(0.45, 0.18, 8),
      "#fff0b8",
      [0, 0.8, 0],
      [0, 0, 0],
      0.55,
    );
    part(g, ball(0.11), "#c8393f", [0, 0.8, 0.1]);
  },
  canes: (g) => {
    for (const [i, lean] of [-0.3, 0, 0.3].entries()) {
      const x = lean * 0.6;
      part(
        g,
        tube(
          [
            [x, 0, 0],
            [x + lean * 0.2, 0.7, 0],
            [x + lean * 0.3 + 0.08, 0.92, 0],
            [x + lean * 0.3 + 0.24, 0.76, 0],
          ],
          0.055,
        ),
        i === 1 ? "#ffffff" : "#d63a3a",
      );
    }
    part(
      g,
      new TorusGeometry(0.14, 0.045, 8, 20),
      "#2f8f4e",
      [0, 0.3, 0],
      [Math.PI / 2, 0, 0],
    );
  },
  lollipop: (g) => {
    part(
      g,
      new CylinderGeometry(0.035, 0.035, 0.65, 8),
      "#f4ead2",
      [0, 0.32, 0],
    );
    part(
      g,
      new CylinderGeometry(0.34, 0.34, 0.1, 24),
      "#ff6f91",
      [0, 0.92, 0],
      [Math.PI / 2, 0, 0],
    );
    for (const [r, colour] of [
      [0.24, "#ffffff"],
      [0.12, "#7ad0c0"],
    ] as const)
      part(g, new TorusGeometry(r, 0.04, 8, 32), colour, [0, 0.92, 0.05]);
  },
  chocolates: (g) => {
    part(g, new BoxGeometry(0.95, 0.16, 0.7), "#6d2e3a", [0, 0.08, 0]);
    for (let i = 0; i < 12; i++)
      part(
        g,
        i % 3 ? ball(0.09) : new BoxGeometry(0.15, 0.1, 0.15),
        ["#4a2618", "#8a5130", "#ead9b5"][i % 3]!,
        [-0.33 + (i % 4) * 0.22, 0.21, -0.22 + Math.floor(i / 4) * 0.22],
      );
    part(g, new BoxGeometry(0.97, 0.03, 0.06), GOLD, [0, 0.165, 0.36]);
  },
  peppermints: (g) =>
    jar(g, (i) => [
      new CylinderGeometry(0.09, 0.09, 0.05, 12),
      i % 2 ? "#ffffff" : "#e8424f",
    ]),
  gumdrops: (g) =>
    jar(g, (i) => [
      new SphereGeometry(0.085, 8, 6, 0, Math.PI * 2, 0, Math.PI / 1.6),
      ["#e8424f", "#46b96b", "#ffb52e", "#8d6bd6"][i % 4]!,
    ]),
  scarf: (g) => {
    part(
      g,
      new TorusGeometry(0.3, 0.11, 8, 24),
      "#c8393f",
      [0, 0.82, 0],
      [Math.PI / 2.4, 0, 0],
    );
    for (const x of [-0.14, 0.18]) {
      part(g, new BoxGeometry(0.2, 0.68, 0.08), "#c8393f", [x, 0.42, 0.3]);
      for (const y of [0.2, 0.36])
        part(g, new BoxGeometry(0.205, 0.06, 0.085), "#f4ead2", [x, y, 0.3]);
    }
  },
  mittens: (g) => {
    for (const side of [-1, 1]) {
      part(g, new SphereGeometry(0.2, 12, 8), "#2f6fb0", [
        side * 0.27,
        0.5,
        0,
      ]).scale.set(1, 1.35, 0.65);
      part(g, ball(0.09), "#2f6fb0", [side * 0.07, 0.42, 0]);
      part(g, new CylinderGeometry(0.15, 0.15, 0.2, 14), "#f4ead2", [
        side * 0.27,
        0.2,
        0,
      ]);
    }
  },
};

export function buildShape(name: string): Group {
  const group = new Group();
  // Furniture is built by the cottage, which the shop sells it for.
  if (!SHAPES[name]) return buildFurniture(name);
  SHAPES[name](group);
  return group;
}

/** Centres a model on the floor at the origin, `size` units at its largest. */
export function fitModel(model: Object3D, size: number): Group {
  const box = new Box3().setFromObject(model);
  const extent = box.getSize(new Vector3());
  const scale = size / Math.max(extent.x, extent.y, extent.z, 0.001);
  const centre = box.getCenter(new Vector3());
  model.position.sub(new Vector3(centre.x, box.min.y, centre.z));
  const inner = new Group();
  inner.add(model);
  inner.scale.setScalar(scale);
  const outer = new Group();
  outer.add(inner);
  return outer;
}
