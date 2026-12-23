import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SpriteMaterial,
  ShaderMaterial,
  type Mesh,
} from "three";
import { nightLevel } from "../atmosphere/glow.js";
import type { Searchlight } from "./layout.js";

const BEAM_HEIGHT = 150;

const VERTEX = `
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vHeight;
  varying float vAround;
  varying float vDistance;
  void main() {
    vHeight = position.y / ${BEAM_HEIGHT.toFixed(1)};
    vAround = atan(position.z, position.x);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    vDistance = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
// Soft edges come from the surface turning away from the eye, not from any
// outline: bright down the middle, gone at the sides. The height fades the
// foot in from the lamp and the tip out into the sky.
const FRAGMENT = `
  uniform vec3 uColor;
  uniform float uStrength, uTime, uPhase, uEdge;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vHeight;
  varying float vAround;
  varying float vDistance;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float edge = pow(facing, uEdge);
    float foot = smoothstep(0.0, 0.05, vHeight);
    float tip = pow(1.0 - smoothstep(0.12, 1.0, vHeight), 1.4);
    // Dust drifting up the light: slow, shallow bands.
    float drift = 0.88 + 0.12 * sin(vHeight * 38.0 - uTime * 0.7 + vAround * 2.0 + uPhase);
    // A beam passing close to the eye thins out rather than whiting the view.
    float near = smoothstep(10.0, 55.0, vDistance);
    float alpha = min(0.75, uStrength * edge * foot * tip * drift * near);
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

const GOLD = "#ffe2a6";
/** Grand Celebration's beams, in turn: a restrained palette round the gold. */
const HUES = ["#ffd88a", "#ff9fb8", "#8fe3ff", "#a9ffb8", "#ffcf7a", "#c9a6ff"];

function lampGlow(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.3, "rgba(255,255,255,0.4)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/** A hue, warmed towards the gold of the others so none is harsh. */
const mixed = (hue: string) =>
  `#${new Color(hue).lerp(new Color(GOLD), 0.45).getHexString()}`;

interface Beam {
  material: ShaderMaterial;
  /** 1 for the core, a fraction for the halo round it. */
  weight: number;
  stage4Only: boolean;
}

/**
 * Searchlights on the open ground round the village. Each is a small lamp on
 * a pedestal; its beam is one open cone drawn with a soft shader, no real
 * lights, no volumetric pass. Festive has four, in gold; Grand Celebration
 * has eight, each with a wider halo and a hue of its own.
 */
export function Searchlights({
  lights,
  progress,
  visible,
  mobile,
  reducedMotion,
}: {
  lights: readonly Searchlight[];
  progress: number;
  visible: boolean;
  mobile: boolean;
  reducedMotion: boolean;
}) {
  const parts = useMemo(() => {
    const glow = lampGlow();
    const core = new CylinderGeometry(3.2, 0.26, BEAM_HEIGHT, 24, 8, true);
    const halo = new CylinderGeometry(8.5, 0.8, BEAM_HEIGHT, 24, 8, true);
    for (const g of [core, halo]) g.translate(0, BEAM_HEIGHT / 2, 0);
    const pedestal = new CylinderGeometry(0.42, 0.62, 0.9, 10);
    pedestal.translate(0, 0.45, 0);
    const drum = new CylinderGeometry(0.46, 0.5, 1.15, 12);
    const lens = new CylinderGeometry(0.4, 0.4, 0.04, 12);
    const metal = new MeshStandardMaterial({
      color: "#2c3340",
      roughness: 0.5,
      metalness: 0.5,
    });
    const rim = new MeshStandardMaterial({ color: "#8b2a2e", roughness: 0.6 });
    const lensMaterial = new MeshBasicMaterial({ color: "#fff3cf" });
    const glowMaterial = new SpriteMaterial({
      map: glow,
      color: GOLD,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    return {
      glow,
      core,
      halo,
      pedestal,
      drum,
      lens,
      metal,
      rim,
      lensMaterial,
      glowMaterial,
    };
  }, []);
  const root = useRef<Group>(null);
  const built = useMemo(
    () =>
      lights.map((light, i) => {
        const beams: Beam[] = [];
        const make = (
          color: string,
          edge: number,
          phase: number,
        ): Beam["material"] =>
          new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            side: DoubleSide,
            fog: false,
            uniforms: {
              uColor: { value: new Color(color) },
              uStrength: { value: 0 },
              uTime: { value: 0 },
              uPhase: { value: phase },
              uEdge: { value: edge },
            },
          });
        const hue = HUES[light.hue % HUES.length]!;
        beams.push({
          material: make(i < 4 ? GOLD : mixed(hue), 1.7, i),
          weight: 1,
          stage4Only: false,
        });
        if (!mobile)
          beams.push({
            material: make(hue, 1.2, i + 2),
            weight: 0.6,
            stage4Only: true,
          });
        return { light, beams };
      }),
    [lights, mobile],
  );
  useEffect(
    () => () => {
      built.forEach(({ beams }) => beams.forEach((b) => b.material.dispose()));
    },
    [built],
  );
  useEffect(
    () => () => {
      Object.values(parts).forEach((p) =>
        (p as { dispose?: () => void }).dispose?.(),
      );
    },
    [parts],
  );

  // How much of each beam shows: its stage, the night, and a slow breath.
  const level = useRef<number[]>([]);
  useFrame((state, delta) => {
    const group = root.current;
    if (!group) return;
    const time = reducedMotion ? 0 : state.clock.elapsedTime;
    const dark = Math.min(1, Math.max(0, (nightLevel.value - 0.05) / 0.55));
    // From Festive's moderate beams to Grand Celebration's full ones.
    const grand = Math.min(1, Math.max(0, progress - 3));
    built.forEach(({ light, beams }, i) => {
      const unit = group.children[i] as Group | undefined;
      if (!unit) return;
      const lit = progress >= light.rank ? 1 : 0;
      const target = lit * dark;
      const now = level.current[i] ?? 0;
      level.current[i] = now + (target - now) * Math.min(1, delta * 1.5);
      unit.visible = lit > 0;
      const aim = unit.getObjectByName("aim");
      if (aim) {
        // A slow sweep: the beam leans a little more, then a little less,
        // and turns a few degrees about its heading.
        const sway = reducedMotion ? 0 : 1;
        aim.rotation.set(
          Math.sin(time * 0.17 + i * 1.7) * 0.05 * sway + light.lean,
          0,
          0,
        );
        unit.rotation.y =
          -light.azimuth +
          Math.PI / 2 +
          Math.sin(time * 0.11 + i) * 0.22 * sway;
      }
      const shine = level.current[i] ?? 0;
      beams.forEach((beam, b) => {
        const u = beam.material.uniforms;
        u.uTime!.value = time;
        // Festive: gold cores at moderate strength; Grand: stronger, haloed.
        const stage = beam.stage4Only ? grand : 1;
        u.uStrength!.value =
          shine * beam.weight * (0.36 + 0.34 * grand) * stage;
        const mesh = unit.getObjectByName(`beam${b}`) as Mesh | undefined;
        if (mesh) mesh.visible = !beam.stage4Only || grand > 0.02;
      });
      parts.glowMaterial.opacity = 0.25 + 0.75 * shine;
    });
  });

  return (
    <group ref={root} visible={visible}>
      {built.map(({ light, beams }, i) => (
        <group
          key={i}
          position={[light.x, light.y, light.z]}
          rotation={[0, -light.azimuth + Math.PI / 2, 0]}
          visible={false}
        >
          <mesh
            geometry={parts.pedestal}
            material={parts.metal}
            raycast={() => {}}
          />
          {/* The lamp: a drum tipped to the beam, a warm lens, a red rim. */}
          <group name="aim" position={[0, 1.05, 0]}>
            <mesh
              geometry={parts.drum}
              material={parts.metal}
              position={[0, 0.28, 0]}
              raycast={() => {}}
            />
            <mesh
              geometry={parts.lens}
              material={parts.lensMaterial}
              position={[0, 0.87, 0]}
              raycast={() => {}}
            />
            <mesh
              geometry={parts.lens}
              material={parts.rim}
              position={[0, 0.84, 0]}
              scale={[1.22, 1, 1.22]}
              raycast={() => {}}
            />
            <sprite
              name="glow"
              position={[0, 1.25, 0]}
              scale={[3.2, 3.2, 1]}
              material={parts.glowMaterial}
              raycast={() => {}}
              renderOrder={3}
            />
            {beams.map((beam, b) => (
              <mesh
                key={b}
                name={`beam${b}`}
                geometry={b === 0 ? parts.core : parts.halo}
                material={beam.material}
                position={[0, 0.9, 0]}
                frustumCulled={false}
                raycast={() => {}}
                renderOrder={2}
              />
            ))}
          </group>
        </group>
      ))}
    </group>
  );
}
