import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from "three";
import type { Prop } from "./activities.js";

/** Small low-poly things for villagers' hands, built once and shared. */
const materials = new Map<string, MeshLambertMaterial>();
const paint = (color: string) => {
  let material = materials.get(color);
  if (!material) {
    material = new MeshLambertMaterial({ color, flatShading: true });
    materials.set(color, material);
  }
  return material;
};

const piece = (geometry: BufferGeometry, color: string, y = 0, z = 0) => {
  const mesh = new Mesh(geometry, paint(color));
  mesh.position.set(0, y, z);
  mesh.raycast = () => {};
  return mesh;
};

const RECIPES: Record<Prop, () => Mesh[]> = {
  gift: () => [
    piece(new BoxGeometry(0.26, 0.22, 0.26), "#b8323a"),
    piece(new BoxGeometry(0.27, 0.23, 0.05), "#f4d27a"),
    piece(new BoxGeometry(0.05, 0.23, 0.27), "#f4d27a"),
  ],
  ornament: () => [
    piece(new SphereGeometry(0.11, 8, 6), "#d8343f"),
    piece(new CylinderGeometry(0.03, 0.03, 0.05, 6), "#f4d27a", 0.12),
  ],
  bag: () => [
    piece(new BoxGeometry(0.28, 0.3, 0.16), "#2f6b4f", -0.2),
    piece(new TorusGeometry(0.08, 0.014, 4, 10, Math.PI), "#f4e7c5", -0.05),
  ],
  cup: () => [
    piece(new CylinderGeometry(0.07, 0.055, 0.13, 8), "#c23a36"),
    piece(new CylinderGeometry(0.062, 0.062, 0.02, 8), "#5a3320", 0.07),
  ],
  jug: () => [
    piece(new CylinderGeometry(0.1, 0.12, 0.26, 8), "#c9d3df"),
    piece(new TorusGeometry(0.07, 0.018, 4, 10), "#c9d3df", 0, -0.12),
  ],
  camera: () => [
    piece(new BoxGeometry(0.24, 0.16, 0.1), "#23262f"),
    piece(
      new CylinderGeometry(0.05, 0.05, 0.08, 8).rotateX(Math.PI / 2),
      "#8fc4ea",
      0,
      0.08,
    ),
  ],
  log: () => [
    piece(
      new CylinderGeometry(0.09, 0.09, 0.6, 7).rotateZ(Math.PI / 2),
      "#8a5a3b",
    ),
    piece(
      new CylinderGeometry(0.07, 0.07, 0.56, 7).rotateZ(Math.PI / 2),
      "#a2714c",
      0.15,
    ),
  ],
  hay: () => [
    piece(new BoxGeometry(0.34, 0.16, 0.2), "#d9b54a"),
    piece(new BoxGeometry(0.36, 0.03, 0.22), "#8a5a3b"),
  ],
  brush: () => [
    piece(new BoxGeometry(0.18, 0.05, 0.08), "#8a5a3b"),
    piece(new BoxGeometry(0.16, 0.05, 0.07), "#efe6d2", -0.05),
  ],
  snowball: () => [piece(new SphereGeometry(0.13, 8, 6), "#eef4fb")],
  songbook: () => [
    piece(new BoxGeometry(0.34, 0.24, 0.03), "#8c1f27"),
    piece(new BoxGeometry(0.3, 0.2, 0.04), "#f6f1e4"),
  ],
  cookie: () => [
    piece(new CylinderGeometry(0.09, 0.09, 0.035, 9), "#c68642"),
    piece(new SphereGeometry(0.025, 5, 4), "#5a3320", 0.025),
  ],
  wreath: () => [
    piece(new TorusGeometry(0.2, 0.06, 6, 12), "#2f6b4f"),
    piece(new SphereGeometry(0.06, 6, 5), "#d8343f", -0.2, 0.04),
  ],
};

export function createProp(prop: Prop): Group {
  const group = new Group();
  group.name = prop;
  group.add(...RECIPES[prop]());
  return group;
}
