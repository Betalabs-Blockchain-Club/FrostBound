import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type InstancedMesh,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Outer edge of an island per compass slice: where the land must meet it. */
export interface Rim {
  center: [number, number];
  radius: number[];
  height: number[];
}

const SLICES = 96;
/** Linear snow colour used by the kit's terrain, so the join disappears. */
const SNOW = new Color().setRGB(0.79, 0.87, 0.96);

export function measureRim(terrain: Object3D): Rim {
  terrain.updateMatrixWorld(true);
  const points: Vector3[] = [];
  terrain.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++)
      points.push(
        new Vector3()
          .fromBufferAttribute(position, i)
          .applyMatrix4(object.matrixWorld),
      );
  });
  const center: [number, number] = [0, 0];
  for (const { x, z } of points) {
    center[0] += x / points.length;
    center[1] += z / points.length;
  }
  const polar = points.map((point) => {
    const dx = point.x - center[0];
    const dz = point.z - center[1];
    const turn = Math.atan2(dz, dx) / (Math.PI * 2) + 1;
    return {
      slice: Math.floor(turn * SLICES) % SLICES,
      r: Math.hypot(dx, dz),
      y: point.y,
    };
  });
  const radius = new Array<number>(SLICES).fill(0);
  for (const { slice, r } of polar) radius[slice] = Math.max(radius[slice]!, r);
  const height = new Array<number>(SLICES).fill(-Infinity);
  for (const { slice, r, y } of polar)
    if (r > radius[slice]! - 0.8) height[slice] = Math.max(height[slice]!, y);
  return {
    center,
    radius,
    height: height.map((y) => (Number.isFinite(y) ? y : 0)),
  };
}

/** Distance beyond the rim, and how far the ground has risen there. */
const PROFILE: readonly (readonly [number, number])[] = [
  [-0.9, -0.2],
  [0.1, -0.03],
  [5, -0.5],
  [16, -0.3],
  [34, 1.2],
  [62, 3.5],
  [110, 6],
  [220, 4],
];

const bump = (slice: number, ring: number) =>
  Math.sin(slice * 0.55 + ring * 2.1) * 0.6 + Math.sin(slice * 0.21 - ring);

function vertex(rim: Rim, slice: number, ring: number): Vector3 {
  const i = slice % SLICES;
  const angle = (i / SLICES) * Math.PI * 2 + Math.PI / SLICES;
  const [beyond, rise] = PROFILE[ring]!;
  const r = rim.radius[i]! + beyond;
  const hills = ring > 2 ? bump(i, ring) * (ring - 2) * 0.55 : 0;
  return new Vector3(
    rim.center[0] + Math.cos(angle) * r,
    rim.height[i]! * (ring < 4 ? 1 : 0.3) + rise + hills,
    rim.center[1] + Math.sin(angle) * r,
  );
}

function groundGeometry(rim: Rim): BufferGeometry {
  const positions: number[] = [];
  for (let ring = 0; ring < PROFILE.length - 1; ring++)
    for (let i = 0; i < SLICES; i++) {
      const a = vertex(rim, i, ring);
      const b = vertex(rim, i + 1, ring);
      const c = vertex(rim, i, ring + 1);
      const d = vertex(rim, i + 1, ring + 1);
      for (const p of [a, b, c, b, d, c]) positions.push(p.x, p.y, p.z);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

function paint(geometry: BufferGeometry, hex: string): BufferGeometry {
  const color = new Color(hex);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

function cone(r: number, h: number, y: number, hex: string, sides: number) {
  return paint(
    new ConeGeometry(r, h, sides).toNonIndexed().translate(0, y, 0),
    hex,
  );
}

/** A faceted fir and a snow-capped peak, both in the kit's low-poly style. */
const firGeometry = () =>
  mergeGeometries([
    cone(1.1, 1.8, 1.1, "#2f5d47", 6),
    cone(0.85, 1.5, 2.0, "#376a52", 6),
    cone(0.55, 1.2, 2.85, "#cfe0ea", 6),
  ]);
const peakGeometry = () =>
  mergeGeometries([
    cone(1, 1, 0.5, "#7d8fae", 7),
    cone(0.43, 0.42, 0.8, "#f2f6fb", 7),
  ]);

const hash = (n: number) => {
  const x = Math.sin(n * 91.7 + 13.1) * 24634.6345;
  return x - Math.floor(x);
};

function place(
  mesh: InstancedMesh | null,
  count: number,
  at: (i: number) => { position: Vector3; scale: Vector3 },
) {
  if (!mesh) return;
  const matrix = new Matrix4();
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const { position, scale } = at(i);
    spin.setFromAxisAngle(up, hash(i) * Math.PI * 2);
    mesh.setMatrixAt(i, matrix.compose(position, spin, scale));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

/**
 * Snowfields, forests and mountains around an island so it sits in a
 * landscape. Three draw calls.
 */
export function Landscape({
  rim,
  trees,
  openFront = false,
  treeScale = 1,
}: {
  rim: Rim;
  trees: number;
  /** Keep the camera side clear of trees (close-up views). */
  openFront?: boolean;
  treeScale?: number;
}) {
  const ground = useMemo(() => groundGeometry(rim), [rim]);
  const fir = useMemo(firGeometry, []);
  const peak = useMemo(peakGeometry, []);
  useEffect(() => () => ground.dispose(), [ground]);
  useEffect(() => () => void (fir.dispose(), peak.dispose()), [fir, peak]);
  const peaks = 52;

  return (
    <group name="landscape">
      <mesh geometry={ground} receiveShadow>
        <meshLambertMaterial color={SNOW} flatShading />
      </mesh>
      <instancedMesh
        key={`firs-${trees}`}
        args={[fir, undefined, trees]}
        ref={(mesh) =>
          place(mesh, trees, (i) => {
            // Clumped by a few angles so it reads as woods, not a lattice.
            let turn = (hash(i * 3) + Math.sin(i) * 0.02 + 1) % 1;
            // +z (turn 0.25) faces the close-up cameras.
            if (openFront && Math.abs(turn - 0.25) < 0.2) turn += 0.45;
            const slice = Math.floor((turn % 1) * SLICES);
            const ring = 2 + Math.floor(hash(i * 5) * 3);
            const from = vertex(rim, slice, ring);
            const position = from.lerp(
              vertex(rim, slice, ring + 1),
              hash(i * 7),
            );
            const size = (0.75 + hash(i * 11) * 0.8) * treeScale;
            return { position, scale: new Vector3(size, size, size) };
          })
        }
      >
        <meshLambertMaterial vertexColors flatShading />
      </instancedMesh>
      <instancedMesh
        args={[peak, undefined, peaks]}
        ref={(mesh) =>
          place(mesh, peaks, (i) => {
            const angle = ((i + hash(i) * 0.7) / peaks) * Math.PI * 2;
            // Beyond whatever island they ring.
            const r = Math.max(...rim.radius) + 100 + hash(i * 3) * 45;
            const height = 6 + hash(i * 5) ** 2 * 10;
            const width = height * (1.7 + hash(i * 7) * 1.6);
            return {
              position: new Vector3(
                rim.center[0] + Math.cos(angle) * r,
                0,
                rim.center[1] + Math.sin(angle) * r,
              ),
              scale: new Vector3(width, height, width),
            };
          })
        }
      >
        <meshLambertMaterial vertexColors flatShading />
      </instancedMesh>
    </group>
  );
}
