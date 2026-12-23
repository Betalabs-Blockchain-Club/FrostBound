import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  Color,
  DoubleSide,
  Group,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import {
  groundNormal,
  isWalking,
  nextRingLevel,
  RING_STILL,
} from "./playerRing.js";

const SIZE = 2.6; // world units across; the ring itself is about 0.8 m wide

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// A soft ring with a clear centre: a thin bright band, a gentle halo outside
// it, and nothing in the middle where the character stands.
const FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  uniform float uPulse;
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0);
    float band = smoothstep(0.40, 0.50, r) * (1.0 - smoothstep(0.52, 0.64, r));
    float halo = exp(-pow((r - 0.51) / 0.17, 2.0)) * smoothstep(0.22, 0.42, r);
    float edge = 1.0 - smoothstep(0.82, 1.0, r);
    float alpha = (band * 0.85 + halo * 0.45) * edge * uLevel * uPulse;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.9, 0.62), band * 0.5), alpha);
  }
`;

/**
 * A warm golden ring on the ground under the player. One small shader quad: no
 * lights and no shadows. It follows the player's feet, leans with the slope,
 * glows while walking and settles to a gentle glow at rest.
 */
export function PlayerRing({
  position,
  groundAt,
  visible,
  reducedMotion = false,
}: {
  position: { current: Vector3 };
  /** Ground height at a spot, or null off the terrain. */
  groundAt: (x: number, z: number) => number | null;
  visible: boolean;
  reducedMotion?: boolean;
}) {
  const group = useRef<Group>(null);
  const last = useRef<Vector3 | null>(null);
  const sampled = useRef<Vector3 | null>(null);
  const level = useRef(RING_STILL);
  const aim = useRef(new Quaternion());
  const up = useMemo(() => new Vector3(0, 1, 0), []);
  const normal = useMemo(() => new Vector3(0, 1, 0), []);
  const geometry = useMemo(() => {
    const plane = new PlaneGeometry(SIZE, SIZE);
    plane.rotateX(-Math.PI / 2); // lying flat, facing up
    return plane;
  }, []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uColor: { value: new Color("#f2b53a") },
          uLevel: { value: RING_STILL },
          uPulse: { value: 1 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        // Sits just above the snow without fighting it.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, delta) => {
    const node = group.current;
    if (!node || !visible) return;
    const now = position.current;
    const before = (last.current ??= now.clone());
    const moving = isWalking(now.x - before.x, now.z - before.z, delta);
    before.copy(now);

    // Lean with the ground, re-reading it only after a short walk.
    const from = (sampled.current ??= now.clone().addScalar(1e3));
    if (from.distanceToSquared(now) > 0.04) {
      from.copy(now);
      const step = 0.6;
      const [nx, ny, nz] = groundNormal(
        now.y,
        groundAt(now.x + step, now.z) ?? Number.NaN,
        groundAt(now.x, now.z + step) ?? Number.NaN,
        step,
      );
      normal.set(nx, ny, nz);
      aim.current.setFromUnitVectors(up, normal);
    }
    node.quaternion.slerp(
      aim.current,
      1 - Math.exp(-10 * Math.min(delta, 0.1)),
    );
    node.position.set(now.x, now.y + 0.05, now.z);

    level.current = nextRingLevel(level.current, moving, delta);
    material.uniforms.uLevel!.value = level.current;
    if (import.meta.env.DEV)
      (window as { __ringState?: unknown }).__ringState = {
        level: level.current,
        moving,
        above: node.position.y - now.y,
      };
    material.uniforms.uPulse!.value = reducedMotion
      ? 1
      : 0.94 + 0.06 * Math.sin(state.clock.elapsedTime * 2.6);
  });

  return (
    <group ref={group} visible={visible} renderOrder={3}>
      <mesh
        geometry={geometry}
        material={material}
        frustumCulled={false}
        renderOrder={3}
      />
    </group>
  );
}
