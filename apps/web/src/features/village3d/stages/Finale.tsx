import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  AdditiveBlending,
  PlaneGeometry,
  ShaderMaterial,
  PointsMaterial,
  type Group,
} from "three";
import { seeded } from "../atmosphere/snow.js";

const BURSTS = ["#ff4d5e", "#ffc53d", "#46d17f", "#59a8ff", "#e86bff"];
const PERIOD = 4;

/** Grand Celebration only: fireworks over the town and an aurora behind it. */
export function Finale({
  mobile,
  reducedMotion,
}: {
  mobile: boolean;
  reducedMotion: boolean;
}) {
  const sparks = mobile ? 40 : 90;
  const fireworks = useMemo(
    () =>
      BURSTS.slice(0, mobile ? 3 : 5).map((color) => {
        const geometry = new BufferGeometry();
        geometry.setAttribute(
          "position",
          new BufferAttribute(new Float32Array(sparks * 3), 3),
        );
        const material = new PointsMaterial({
          color: new Color(color),
          size: 5,
          sizeAttenuation: false,
          transparent: true,
          depthWrite: false,
          fog: false,
        });
        return { geometry, material };
      }),
    [mobile, sparks],
  );
  // Curtains of light: a wavy sheet, shaded so it has no edge to see. Bright
  // at the foot, rayed, fading up and out at both ends; additive.
  const aurora = useMemo(
    () =>
      (
        [
          ["#3df0a8", "#8a7bff"],
          ["#59e6ff", "#ff8fc2"],
        ] as const
      ).map(([low, high], k) => {
        const geometry = new PlaneGeometry(260, 46, 64, 6);
        const position = geometry.attributes.position!;
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i);
          position.setXYZ(
            i,
            x,
            position.getY(i) + Math.sin(x / 17 + k) * 8,
            Math.cos(x / 23) * 14,
          );
        }
        const material = new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
          side: DoubleSide,
          fog: false,
          uniforms: {
            uLow: { value: new Color(low) },
            uHigh: { value: new Color(high) },
            uTime: { value: 0 },
            uStrength: { value: 0.5 },
            uSeed: { value: k * 3.1 },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
          fragmentShader: `
            uniform vec3 uLow, uHigh;
            uniform float uTime, uStrength, uSeed;
            varying vec2 vUv;
            void main() {
              float u = vUv.x, v = vUv.y;
              float rays = 0.5 + 0.5 * sin(u * 140.0 + sin(u * 9.0 + uTime * 0.25 + uSeed) * 3.0);
              float foot = smoothstep(0.0, 0.14, v);
              float fade = pow(1.0 - v, 1.7);
              float ends = smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.8, u);
              float shimmer = 0.7 + 0.3 * sin(uTime * 0.45 + u * 6.0 + uSeed);
              float a = foot * fade * (0.35 + 0.65 * rays) * ends * shimmer * uStrength;
              gl_FragColor = vec4(mix(uLow, uHigh, v) * a, a);
            }`,
        });
        return { geometry, material };
      }),
    [],
  );
  useEffect(
    () => () =>
      [...fireworks, ...aurora].forEach(({ geometry, material }) => {
        geometry.dispose();
        material.dispose();
      }),
    [aurora, fireworks],
  );

  const sky = useRef<Group>(null);
  useFrame((state) => {
    const time = reducedMotion ? 1.4 : state.clock.elapsedTime;
    aurora.forEach(({ material }) => (material.uniforms.uTime!.value = time));
    fireworks.forEach(({ geometry, material }, f) => {
      const clock = time + (f * PERIOD) / fireworks.length;
      const round = Math.floor(clock / PERIOD);
      const age = (clock % PERIOD) / PERIOD;
      const n = round * 13 + f;
      const centre = [
        (seeded(n) - 0.5) * 60,
        17 + seeded(n + 1) * 9,
        (seeded(n + 2) - 0.5) * 60,
      ] as const;
      const radius = 7 * (1 - (1 - age) ** 3);
      const position = geometry.attributes.position!;
      for (let i = 0; i < sparks; i++) {
        const up = seeded(i * 2 + f) * 2 - 1;
        const around = seeded(i * 2 + 1 + f) * Math.PI * 2;
        const flat = Math.sqrt(1 - up * up) * radius;
        position.setXYZ(
          i,
          centre[0] + Math.cos(around) * flat,
          centre[1] + up * radius - age * age * 3,
          centre[2] + Math.sin(around) * flat,
        );
      }
      position.needsUpdate = true;
      material.opacity = Math.min(1, (1 - age) * 1.8);
    });
    sky.current?.children.forEach((ribbon, i) => {
      ribbon.position.x = Math.sin(time * 0.07 + i * 2) * 14;
    });
  });

  return (
    <group name="finale">
      {fireworks.map(({ geometry, material }, i) => (
        <points
          key={i}
          geometry={geometry}
          material={material}
          frustumCulled={false}
          raycast={() => {}}
        />
      ))}
      <group ref={sky}>
        {aurora.map(({ geometry, material }, i) => (
          <mesh
            key={i}
            geometry={geometry}
            material={material}
            position={[-60 - i * 14, 30 + i * 9, -120]}
            rotation={[0, Math.PI / 5, 0]}
            raycast={() => {}}
          />
        ))}
      </group>
    </group>
  );
}
