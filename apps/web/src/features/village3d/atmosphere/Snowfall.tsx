import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { seeded, snowLayers, windAt, type SnowLayer } from "./snow.js";

/*
 * Snow with no edges to find. Each layer is a ball of flakes held just ahead of
 * the camera. A flake's place is fixed in the world, so turning or walking
 * moves past it; one that leaves the layer comes back on the opposite side,
 * where it is fully faded out.
 */

const VERTEX = `
  uniform float uTime, uFall, uSway, uAmount, uScale, uRadius, uSize, uOpacity;
  uniform vec2 uDrift;
  uniform vec3 uCentre;
  attribute vec4 aSeed;
  varying float vAlpha;
  void main() {
    float side = uRadius * 2.0;
    vec3 p = position * side;
    p.y -= uFall * (0.9 + 1.5 * aSeed.x);
    p.xz += uDrift * (0.7 + 0.6 * aSeed.y);
    float phase = aSeed.w * 6.2832;
    p.x += sin(uTime * (0.5 + aSeed.y) + phase) * uSway;
    p.z += cos(uTime * (0.4 + aSeed.z) + phase) * uSway;
    vec3 corner = uCentre - uRadius;
    p = corner + mod(p - corner, side);

    // Gone before it reaches the edge of the ball, or the lens.
    float alpha = 1.0 - smoothstep(0.7, 1.0, distance(p, uCentre) / uRadius);
    alpha *= smoothstep(1.0, 3.5, distance(p, cameraPosition));
    alpha *= step(-0.2, p.y);
    // More of them appear as the snowfall thickens.
    alpha *= smoothstep(aSeed.w, aSeed.w + 0.08, uAmount * 1.08);
    vAlpha = alpha * uOpacity;

    vec4 view = viewMatrix * vec4(p, 1.0);
    gl_Position = alpha > 0.01 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = clamp(uScale * uSize * (0.5 + 1.1 * aSeed.z) / -view.z, 1.3, 9.0);
  }
`;
const FRAGMENT = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float edge = 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));
    if (edge * vAlpha < 0.02) discard;
    gl_FragColor = vec4(uColor, edge * vAlpha);
    #include <colorspace_fragment>
  }
`;

/** `?snowtint=ff00ff` makes flakes easy to find. Development builds only. */
const tint =
  import.meta.env.DEV && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("snowtint")
    : null;

function flakeGeometry({ count }: SnowLayer, layer: number): BufferGeometry {
  const position = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const n = layer * 100_000 + i * 7;
    position.set([seeded(n), seeded(n + 1), seeded(n + 2)], i * 3);
    seed.set(
      [seeded(n + 3), seeded(n + 4), seeded(n + 5), seeded(n + 6)],
      i * 4,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("aSeed", new BufferAttribute(seed, 4));
  return geometry;
}

export interface SnowSky {
  /** 0..1 share of the flakes in the air. */
  snow: number;
  wind: number;
  color: string;
}

export function Snowfall({
  reducedMotion,
  mobile,
  sky,
}: {
  reducedMotion: boolean;
  mobile: boolean;
  /** Read every frame, so that the weather changes without a re-render. */
  sky: () => SnowSky;
}) {
  const layers = useMemo(() => {
    return snowLayers(mobile, reducedMotion).map((layer, i) => ({
      layer,
      geometry: flakeGeometry(layer, i),
      material: new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFall: { value: 0 },
          uSway: { value: 0 },
          uDrift: { value: new Vector2() },
          uCentre: { value: new Vector3() },
          uAmount: { value: 0 },
          uScale: { value: 1 },
          uRadius: { value: layer.radius },
          uSize: { value: layer.size },
          uOpacity: { value: layer.opacity },
          uColor: { value: new Color("#ffffff") },
        },
      }),
    }));
  }, [mobile, reducedMotion]);
  useEffect(
    () => () => {
      for (const { geometry, material } of layers) {
        geometry.dispose();
        material.dispose();
      }
    },
    [layers],
  );

  // Summed frame by frame: a change in the wind must not move fallen flakes.
  const travel = useRef({ fall: 0, drift: new Vector2() });
  const forward = useRef(new Vector3());

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const time = state.clock.elapsedTime;
    const { snow, wind, color } = sky();
    const { fall, drift } = travel.current;
    travel.current.fall = fall + dt * (reducedMotion ? 0.25 : 1);
    if (!reducedMotion) {
      const [x, z] = windAt(time, wind);
      drift.x += x * dt;
      drift.y += z * dt;
    }
    state.camera.getWorldDirection(forward.current);
    for (const { layer, material } of layers) {
      const u = material.uniforms;
      u.uTime!.value = time;
      u.uFall!.value = travel.current.fall;
      u.uSway!.value = reducedMotion ? 0 : 0.45;
      u.uDrift!.value.copy(drift);
      u.uCentre!.value.copy(state.camera.position).addScaledVector(
        forward.current,
        layer.radius,
      );
      // Even a light fall can be seen right across the valley.
      u.uAmount!.value = 0.35 + 0.65 * snow;
      u.uScale!.value = state.size.height * 0.2 * state.viewport.dpr;
      u.uColor!.value.set(tint ? `#${tint}` : color);
    }
  });

  return (
    <>
      {layers.map(({ geometry, material }, i) => (
        <points
          key={i}
          geometry={geometry}
          material={material}
          frustumCulled={false}
          raycast={() => {}}
        />
      ))}
    </>
  );
}
