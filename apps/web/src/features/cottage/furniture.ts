/*
 * Low-poly furnishings the licensed kits do not include, built from simple
 * solids in the same flat-shaded style. Each stands on y = 0, centred, facing
 * +z. Wall pieces are centred on their own middle.
 */
import {
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
  type BufferGeometry,
} from "three";

type At = [number, number, number];

function add(
  g: Group,
  geometry: BufferGeometry,
  colour: string,
  at: At = [0, 0, 0],
  turn: At = [0, 0, 0],
  glow = 0,
) {
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({
      color: colour,
      flatShading: true,
      roughness: 0.85,
      emissive: glow ? colour : "#000000",
      emissiveIntensity: glow,
    }),
  );
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.castShadow = !glow;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
const box = (g: Group, size: At, colour: string, at: At, turn?: At) =>
  add(g, new BoxGeometry(...size), colour, at, turn);
const rod = (
  g: Group,
  top: number,
  bottom: number,
  height: number,
  colour: string,
  at: At,
  sides = 10,
) => add(g, new CylinderGeometry(top, bottom, height, sides), colour, at);

const WOOD = "#8a5a36";
const DARK = "#5a3a24";
const BRASS = "#d9ab52";

function frame(g: Group, w: number, h: number, art: string) {
  box(g, [w, h, 0.05], BRASS, [0, 0, 0]);
  box(g, [w - 0.12, h - 0.12, 0.02], art, [0, 0, 0.03]);
}

function quilt(main: string, stripe: string) {
  return (g: Group) => {
    box(g, [1.7, 0.1, 1.5], main, [0, 0.05, 0]);
    for (const z of [-0.45, 0, 0.45])
      box(g, [1.72, 0.11, 0.12], stripe, [0, 0.05, z]);
    box(g, [1.72, 0.14, 0.22], "#f4f1ea", [0, 0.07, -0.72]);
  };
}

function rug(w: number, d: number, field: string, border: string) {
  return (g: Group) => {
    box(g, [w, 0.02, d], border, [0, 0.01, 0]);
    box(g, [w - 0.22, 0.025, d - 0.22], field, [0, 0.013, 0]);
    box(g, [w * 0.45, 0.03, d * 0.45], border, [0, 0.015, 0]);
    box(g, [w * 0.35, 0.032, d * 0.35], field, [0, 0.016, 0]);
  };
}

export const FURNITURE: Record<string, (g: Group) => void> = {
  "rug-red": rug(1.5, 1, "#b23a3a", "#f1e3c4"),
  "rug-green": rug(1.5, 1, "#2f7a4d", "#f1e3c4"),
  "carpet-plaid": (g) => {
    box(g, [3.2, 0.02, 2.2], "#7d2f34", [0, 0.01, 0]);
    for (const x of [-1, -0.2, 0.6, 1.2])
      box(g, [0.14, 0.024, 2.2], "#2f5f46", [x, 0.012, 0]);
    for (const z of [-0.6, 0.2, 0.8])
      box(g, [3.2, 0.026, 0.12], "#e8c56a", [0, 0.013, z]);
  },
  "painting-winter": (g) => {
    frame(g, 1.1, 0.8, "#2f4a6b");
    box(g, [0.96, 0.2, 0.02], "#eef3f8", [0, -0.23, 0.045]);
    for (const [x, s] of [
      [-0.25, 1],
      [0.05, 0.7],
      [0.28, 0.85],
    ] as const)
      add(g, new ConeGeometry(0.12 * s, 0.36 * s, 6), "#2f7a4d", [
        x,
        -0.02,
        0.06,
      ]);
    add(g, new CircleGeometry(0.08, 10), "#f4e9b0", [0.3, 0.2, 0.05]);
  },
  "painting-forest": (g) => {
    frame(g, 0.8, 1, "#e8b07a");
    for (const [x, s] of [
      [-0.18, 0.9],
      [0.12, 1.2],
    ] as const)
      add(g, new ConeGeometry(0.16 * s, 0.55 * s, 6), "#27543a", [
        x,
        -0.12,
        0.06,
      ]);
    box(g, [0.66, 0.16, 0.02], "#5a3a24", [0, -0.36, 0.045]);
  },
  "wall-clock": (g) => {
    add(
      g,
      new CylinderGeometry(0.32, 0.32, 0.08, 18),
      DARK,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    add(g, new CircleGeometry(0.26, 18), "#f6f0dd", [0, 0, 0.05]);
    box(g, [0.03, 0.18, 0.01], "#222430", [0, 0.08, 0.06]);
    box(g, [0.13, 0.03, 0.01], "#222430", [0.055, 0, 0.065]);
    add(g, new TorusGeometry(0.3, 0.03, 6, 18), BRASS, [0, 0, 0.04]);
  },
  "book-stack": (g) => {
    const books: [string, number, number][] = [
      ["#8d3b3b", 0.34, 0],
      ["#2f6fb0", 0.3, 0.07],
      ["#2f7a4d", 0.32, 0.14],
    ];
    for (const [colour, w, y] of books) {
      box(g, [w, 0.065, 0.24], colour, [0, y + 0.033, 0]);
      box(g, [w - 0.03, 0.045, 0.02], "#f4f1ea", [0, y + 0.033, 0.115]);
    }
    box(g, [0.06, 0.26, 0.2], "#7d6aa8", [0.23, 0.13, 0]);
  },
  "gold-trophy": (g) => {
    box(g, [0.2, 0.08, 0.2], DARK, [0, 0.04, 0]);
    rod(g, 0.03, 0.05, 0.14, BRASS, [0, 0.15, 0]);
    rod(g, 0.14, 0.06, 0.2, BRASS, [0, 0.32, 0]);
    for (const x of [-0.15, 0.15])
      add(g, new TorusGeometry(0.06, 0.015, 6, 12), BRASS, [x, 0.33, 0]);
  },
  "snow-globe": (g) => {
    rod(g, 0.13, 0.17, 0.1, "#8d3b3b", [0, 0.05, 0]);
    const glass = add(
      g,
      new IcosahedronGeometry(0.17, 1),
      "#cfe8ff",
      [0, 0.25, 0],
    );
    const material = glass.material as MeshStandardMaterial;
    material.transparent = true;
    material.opacity = 0.4;
    add(g, new ConeGeometry(0.06, 0.16, 6), "#2f7a4d", [0, 0.2, 0]);
    add(g, new IcosahedronGeometry(0.02, 0), "#f4e9b0", [0, 0.3, 0]);
  },
  teddy: (g) => {
    const fur = "#b07a45";
    add(g, new IcosahedronGeometry(0.15, 1), fur, [0, 0.16, 0]);
    add(g, new IcosahedronGeometry(0.11, 1), fur, [0, 0.36, 0]);
    for (const x of [-0.08, 0.08]) {
      add(g, new IcosahedronGeometry(0.045, 0), fur, [x, 0.46, 0]);
      add(g, new IcosahedronGeometry(0.06, 0), fur, [x * 1.3, 0.04, 0.1]);
      add(g, new IcosahedronGeometry(0.05, 0), fur, [x * 2, 0.2, 0.06]);
    }
    add(g, new IcosahedronGeometry(0.045, 0), "#e8cfa8", [0, 0.34, 0.1]);
    box(g, [0.18, 0.04, 0.16], "#c8393f", [0, 0.27, 0.01]);
  },
  "coffee-table": (g) => {
    box(g, [1.2, 0.08, 0.65], WOOD, [0, 0.45, 0]);
    box(g, [1, 0.04, 0.5], DARK, [0, 0.18, 0]);
    for (const x of [-0.52, 0.52])
      for (const z of [-0.25, 0.25])
        box(g, [0.08, 0.42, 0.08], DARK, [x, 0.21, z]);
  },
  "floor-lamp": (g) => {
    rod(g, 0.22, 0.24, 0.05, DARK, [0, 0.025, 0]);
    rod(g, 0.025, 0.025, 1.45, BRASS, [0, 0.75, 0]);
    add(
      g,
      new ConeGeometry(0.32, 0.36, 10, 1, true),
      "#f2d9a0",
      [0, 1.6, 0],
      [0, 0, 0],
      0.55,
    );
  },
  "star-ceiling-light": (g) => {
    rod(g, 0.01, 0.01, 0.35, DARK, [0, 0.42, 0]);
    add(
      g,
      new IcosahedronGeometry(0.16, 0),
      "#ffd870",
      [0, 0.15, 0],
      [0, 0, 0],
      1,
    );
    for (const [x, y, rz] of [
      [0, 0.4, 0],
      [0, -0.1, Math.PI],
      [-0.25, 0.15, Math.PI / 2],
      [0.25, 0.15, -Math.PI / 2],
    ] as const)
      add(
        g,
        new ConeGeometry(0.07, 0.2, 4),
        "#ffd870",
        [x, y, 0],
        [0, 0, rz],
        1,
      );
  },
  "quilt-red": quilt("#b23a3a", "#2f7a4d"),
  "quilt-blue": quilt("#3b5f8f", "#e8eef6"),
  "standing-mirror": (g) => {
    box(g, [0.75, 1.75, 0.07], WOOD, [0, 1, 0]);
    const glass = box(g, [0.6, 1.58, 0.02], "#cfe3ee", [0, 1, 0.045]);
    const material = glass.material as MeshStandardMaterial;
    material.metalness = 0.4;
    material.roughness = 0.1;
    box(g, [0.05, 1.2, 0.01], "#ffffff", [-0.1, 1.15, 0.062], [0, 0, 0.45]);
    for (const x of [-0.4, 0.4]) box(g, [0.08, 0.1, 0.5], DARK, [x, 0.05, 0]);
  },
  "hat-stand": (g) => {
    rod(g, 0.25, 0.28, 0.06, DARK, [0, 0.03, 0]);
    rod(g, 0.035, 0.035, 1.55, WOOD, [0, 0.8, 0]);
    for (const [x, z] of [
      [0.14, 0],
      [-0.14, 0],
      [0, 0.14],
    ] as const)
      box(g, [0.05, 0.05, 0.05], BRASS, [x, 1.35, z]);
    add(
      g,
      new ConeGeometry(0.17, 0.3, 8),
      "#c8393f",
      [0.02, 1.72, 0],
      [0, 0, -0.2],
    );
    rod(g, 0.18, 0.18, 0.07, "#f4f1ea", [0, 1.58, 0]);
    box(g, [0.1, 0.55, 0.04], "#2f7a4d", [0.17, 1.05, 0.02]);
  },
  "sofa-red": (g) => sofa(g, "#a83a3a"),
  "sofa-green": (g) => sofa(g, "#2f6f4a"),
};

function sofa(g: Group, cloth: string) {
  box(g, [2.1, 0.3, 0.85], cloth, [0, 0.3, 0]);
  box(g, [2.1, 0.65, 0.22], cloth, [0, 0.7, -0.35]);
  for (const x of [-1.03, 1.03])
    box(g, [0.22, 0.55, 0.85], cloth, [x, 0.48, 0]);
  for (const x of [-0.46, 0.46])
    box(g, [0.88, 0.13, 0.62], "#f1e3c4", [x, 0.5, 0.08]);
  box(g, [0.38, 0.34, 0.12], "#e8c56a", [-0.65, 0.73, -0.18], [-0.2, 0, 0.1]);
  for (const x of [-0.95, 0.95])
    for (const z of [-0.32, 0.32])
      box(g, [0.1, 0.15, 0.1], DARK, [x, 0.075, z]);
}

export function buildFurniture(name: string): Group {
  const group = new Group();
  FURNITURE[name]?.(group);
  return group;
}
