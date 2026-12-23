/**
 * What villagers wear, as palettes and a few shared pieces of geometry. A look
 * is only a set of indices (see `Look` in population.ts); everything drawn
 * from it is shared between every villager who has it.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Outfit tints, multiplied into the model's own colours. 0 is untouched. */
export const TINTS = [
  "#ffffff",
  "#ffb8b8",
  "#b8d4ff",
  "#b8e8b8",
  "#ffe49a",
  "#dcb8ff",
  "#ffc890",
  "#9fe3e0",
  "#e8e0d0",
] as const;

export const HAT_COLOURS = [
  "#c8393f",
  "#2f6f4e",
  "#3b5fae",
  "#f2c14e",
  "#f4efe6",
  "#8a4fb0",
] as const;

export const SCARF_COLOURS = [
  "#c8393f",
  "#2f6f4e",
  "#3b5fae",
  "#f2c14e",
  "#f4efe6",
  "#d2692e",
] as const;

/** Santa hat, plain beanie, bobble beanie, elf cap. */
export const HAT_KINDS = 4;
/** Hats whose own colours are baked in; the others take a palette colour. */
const painted = new Set([0, 3]);

const paint = (geometry: BufferGeometry, colour: string): BufferGeometry => {
  const c = new Color(colour);
  const count = geometry.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colours, i * 3);
  geometry.setAttribute("color", new BufferAttribute(colours, 3));
  return geometry;
};
const lift = (geometry: BufferGeometry, y: number) => {
  geometry.translate(0, y, 0);
  return geometry;
};
const flat = (geometry: BufferGeometry) =>
  geometry.index ? geometry.toNonIndexed() : geometry;

const merge = (parts: BufferGeometry[]) =>
  mergeGeometries(parts.map(flat), false)!;

const hats = new Map<number, BufferGeometry>();
/** Sized for a head of unit height 1.75 m; the caller scales it. Base at 0. */
export function hatGeometry(kind: number): BufferGeometry {
  let geometry = hats.get(kind);
  if (geometry) return geometry;
  const white = "#ffffff";
  const dome = () => new SphereGeometry(0.12, 8, 5, 0, Math.PI * 2, 0, 1.75);
  switch (kind) {
    case 0:
      geometry = merge([
        paint(lift(new ConeGeometry(0.115, 0.3, 8), 0.15), "#c8393f"),
        paint(lift(new CylinderGeometry(0.125, 0.125, 0.045, 8), 0.02), white),
        paint(lift(new SphereGeometry(0.04, 6, 4), 0.31), white),
      ]);
      break;
    case 1:
      geometry = merge([
        paint(lift(dome(), -0.01), white),
        paint(lift(new CylinderGeometry(0.122, 0.122, 0.035, 8), 0.0), white),
      ]);
      break;
    case 2:
      geometry = merge([
        paint(lift(dome(), -0.01), white),
        paint(lift(new SphereGeometry(0.045, 6, 4), 0.125), white),
      ]);
      break;
    default:
      geometry = merge([
        paint(lift(new ConeGeometry(0.1, 0.26, 7), 0.13), "#2f6f4e"),
        paint(lift(new SphereGeometry(0.03, 6, 4), 0.27), "#f2c14e"),
        paint(
          lift(new CylinderGeometry(0.108, 0.108, 0.04, 7), 0.02),
          "#c8393f",
        ),
      ]);
  }
  hats.set(kind, geometry);
  return geometry;
}

let scarf: BufferGeometry | undefined;
export function scarfGeometry(): BufferGeometry {
  scarf ??= merge([
    paint(
      new TorusGeometry(0.105, 0.04, 5, 10).rotateX(Math.PI / 2).scale(1, 1, 1),
      "#ffffff",
    ),
    paint(
      lift(new CylinderGeometry(0.03, 0.025, 0.2, 5), -0.1).translate(
        0.07,
        0,
        0.1,
      ),
      "#ffffff",
    ),
  ]);
  return scarf;
}

const materials = new Map<string, MeshStandardMaterial>();
/** One material per hat kind and colour, shared by every wearer. */
export function accessoryMaterial(colour: string): MeshStandardMaterial {
  let material = materials.get(colour);
  if (!material) {
    material = new MeshStandardMaterial({
      color: colour,
      vertexColors: true,
      roughness: 0.9,
      flatShading: true,
    });
    materials.set(colour, material);
  }
  return material;
}

/** The colour a hat of this kind takes from the palette. */
export const hatColour = (kind: number, index: number): string =>
  painted.has(kind) ? "#ffffff" : HAT_COLOURS[index % HAT_COLOURS.length]!;

/** Metres: where on a figure of height `h` the hat and scarf sit. */
export const headY = (h: number) => h * 0.93;
export const neckY = (h: number) => h * 0.81;
export const accessoryScale = (h: number) => h / 1.75;
