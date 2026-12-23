import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  IcosahedronGeometry,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type DirectionalLight,
  type Fog,
  type Group,
  type HemisphereLight,
  type InstancedMesh,
  type Mesh,
  type MeshBasicMaterial,
  type Object3D,
  type SpriteMaterial,
} from "three";
import {
  celebrationSky,
  daylightAt,
  keyLightDirection,
  mixHex,
  smoothstep,
  towardsNight,
} from "./daylight.js";
import { glowLevel, nightLevel, stageGlow } from "./glow.js";
import { fixedWeather, weatherAt, type SnowLevel } from "./weather.js";
import { Snowfall } from "./Snowfall.js";
import { useGraphics } from "../graphics.js";
import { seeded } from "./snow.js";

export interface AtmosphereState {
  phase: string;
  snow: string;
  streetlights: "on" | "off";
}
export type AtmosphereListener = (state: AtmosphereState) => void;

/** `?hour=21&weather=heavy` previews a look. Development builds only. */
const preview = new URLSearchParams(
  import.meta.env.DEV && typeof window !== "undefined"
    ? window.location.search
    : "",
);
const previewHour = preview.get("hour");
const previewWeather = preview.get("weather") as SnowLevel | null;

function localHour(): number {
  if (previewHour !== null) return Number(previewHour);
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

export function environmentNow() {
  return {
    day: daylightAt(localHour()),
    weather:
      previewWeather && ["light", "moderate", "heavy"].includes(previewWeather)
        ? fixedWeather(previewWeather)
        : weatherAt(Date.now()),
    hour: localHour(),
  };
}

const SKY_VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAGMENT = `
  uniform vec3 uTop, uMid, uHorizon, uDiscColor, uDiscDirection, uGlowColor, uVillage;
  uniform float uDisc, uDiscSize, uGlowStrength, uMilky, uMidAmount;
  varying vec3 vDirection;
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }
  void main() {
    vec3 d = normalize(vDirection);
    // Horizon to mid sky to zenith: a long, smooth fall into the dark.
    vec3 lower = mix(uHorizon, uMid, smoothstep(-0.02, 0.22, d.y));
    vec3 color = mix(
      mix(uHorizon, uTop, smoothstep(0.0, 0.35, d.y)),
      mix(lower, uTop, smoothstep(0.16, 0.8, d.y)),
      uMidAmount);
    // The village's own light warms the sky above it, and fades round the rim.
    vec2 heading = normalize(d.xz + 1e-4);
    float toward = max(0.0, dot(heading, normalize(uVillage.xz + 1e-4)));
    float band = exp(-pow((d.y - 0.03) / 0.2, 2.0));
    color += uGlowColor * band * (0.3 + 0.7 * pow(toward, 2.5)) * uGlowStrength;
    // A faint river of stars: dust along a tilted band.
    vec3 axis = normalize(vec3(0.35, 0.25, -0.9));
    float across = dot(d, axis);
    float river = exp(-across * across * 16.0)
      * (0.35 + 0.65 * noise(d * 14.0) * noise(d * 31.0 + 7.0));
    color += vec3(0.5, 0.55, 0.95) * river * uMilky * smoothstep(0.05, 0.45, d.y);
    float angle = distance(d, uDiscDirection);
    float disc = 1.0 - smoothstep(uDiscSize * 0.85, uDiscSize, angle);
    float halo = exp(-angle * 9.0) * 0.45;
    color += uDiscColor * (disc + halo) * uDisc;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aTint;
  uniform float uTime, uPixel, uShown;
  varying float vTwinkle;
  varying vec3 vTint;
  varying float vShown;
  void main() {
    vTint = aTint;
    vTwinkle = 0.7 + 0.3 * sin(uTime * (0.8 + aPhase * 1.6) + aPhase * 40.0);
    // aPhase also orders the stars, so a stage shows a share of them.
    vShown = step(aPhase, uShown);
    gl_PointSize = aSize * uPixel * (0.85 + 0.15 * vTwinkle);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STAR_FRAGMENT = `
  uniform float uOpacity;
  varying float vTwinkle;
  varying vec3 vTint;
  varying float vShown;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = pow(max(0.0, 1.0 - d), 2.2);
    gl_FragColor = vec4(vTint, core * vTwinkle * uOpacity * vShown);
  }
`;

function radialTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

const CLOUDS = 28;
const PUFFS = 5;

/** Low-poly puffs on a ring; each cloud grows in as the sky clouds over. */
function layoutClouds(mesh: InstancedMesh, cover: number) {
  const matrix = new Matrix4();
  const spin = new Quaternion();
  for (let c = 0; c < CLOUDS; c++) {
    const angle = ((c + seeded(c) * 0.8) / CLOUDS) * Math.PI * 2;
    const radius = 185 + seeded(c * 5) * 70;
    const y = 9 + seeded(c * 9) * 30;
    const grow = Math.min(1, Math.max(0, (cover - seeded(c * 13)) * 5 + 0.3));
    for (let p = 0; p < PUFFS; p++) {
      const along = (p - (PUFFS - 1) / 2) * 6.5;
      const size = (4 + seeded(c * 17 + p) * 4) * (p === 2 ? 1.35 : 1) * grow;
      matrix.compose(
        new Vector3(
          Math.cos(angle) * radius - Math.sin(angle) * along,
          y + seeded(c + p * 3) * 2,
          Math.sin(angle) * radius + Math.cos(angle) * along,
        ),
        spin,
        new Vector3(size * 1.5, size * 0.6, size * 1.5),
      );
      mesh.setMatrixAt(c * PUFFS + p, matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
}

export interface LampSpot {
  x: number;
  y: number;
  z: number;
}

/** Halo at the lantern and a warm pool on the snow: no real lights needed. */
function StreetGlow({ lamps }: { lamps: readonly LampSpot[] }) {
  const texture = useMemo(radialTexture, []);
  const group = useRef<Group>(null);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(() => {
    if (!group.current) return;
    group.current.visible = glowLevel.value > 0.02;
    group.current.traverse((object: Object3D) => {
      const material = (object as Mesh).material as
        SpriteMaterial | MeshBasicMaterial | undefined;
      if (material)
        material.opacity = glowLevel.value * (object.userData.strength ?? 1);
    });
  });
  return (
    <group ref={group}>
      {lamps.map(({ x, y, z }, i) => (
        <group key={i}>
          <sprite
            position={[x, y + 2.85, z]}
            scale={[2.4, 2.4, 1]}
            userData={{ strength: 0.85 }}
          >
            <spriteMaterial
              map={texture}
              color="#ffc266"
              blending={AdditiveBlending}
              depthWrite={false}
              transparent
            />
          </sprite>
          <mesh
            position={[x, y + 0.12, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            userData={{ strength: 0.5 }}
          >
            <planeGeometry args={[7, 7]} />
            <meshBasicMaterial
              map={texture}
              color="#e8912f"
              blending={AdditiveBlending}
              depthWrite={false}
              transparent
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Sky, sun and moon, lights, fog, clouds and snowfall driven by local time and
 * the passing weather. Everything updates in place; nothing remounts.
 */
export function Atmosphere({
  stage = 1,
  reducedMotion,
  mobile: narrow,
  shadowRadius,
  lamps = [],
  onChange,
}: {
  /** The village stage: Festive and Grand Celebration have their own night. */
  stage?: number;
  reducedMotion: boolean;
  mobile: boolean;
  shadowRadius: number;
  lamps?: readonly LampSpot[];
  onChange: AtmosphereListener;
}) {
  const hemi = useRef<HemisphereLight>(null);
  const key = useRef<DirectionalLight>(null);
  const { profile } = useGraphics();
  // A narrow screen or a lighter tier takes the lighter snow and no shadows.
  const mobile = narrow || profile.lightSnow;
  const shadowsOn = !narrow && profile.shadows;
  const fog = useRef<Fog>(null);
  const sky = useRef<Mesh>(null);
  const clouds = useRef<InstancedMesh>(null);
  const cloudMaterial = useRef<MeshBasicMaterial>(null);
  const stars = useRef<Group>(null);
  const cloudCover = useRef(-1);
  const reported = useRef("");
  const now = useRef(environmentNow());
  const sampled = useRef(-1);
  const { gl } = useThree();

  const skyMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new Color() },
          uMid: { value: new Color() },
          uMidAmount: { value: 0 },
          uHorizon: { value: new Color() },
          uGlowColor: { value: new Color() },
          uGlowStrength: { value: 0 },
          uMilky: { value: 0 },
          uVillage: { value: new Vector3(0, 0, -1) },
          uDiscColor: { value: new Color() },
          uDiscDirection: { value: new Vector3(0, 1, 0) },
          uDisc: { value: 1 },
          uDiscSize: { value: 0.02 },
        },
      }),
    [],
  );
  const puff = useMemo(() => new IcosahedronGeometry(1, 0), []);
  const starField = useMemo(() => {
    const total = 2400;
    const position = new Float32Array(total * 3);
    const size = new Float32Array(total);
    const phase = new Float32Array(total);
    const tint = new Float32Array(total * 3);
    const warm = new Color("#ffe1b0");
    const cool = new Color("#b9ccff");
    const white = new Color("#ffffff");
    for (let i = 0; i < total; i++) {
      const angle = seeded(i) * Math.PI * 2;
      const up = -0.08 + seeded(i + 900) ** 1.6 * 1.03;
      const flat = Math.sqrt(1 - up * up);
      position.set(
        [Math.cos(angle) * flat * 380, up * 380, Math.sin(angle) * flat * 380],
        i * 3,
      );
      // A few bright ones among many faint; the order is the stage's share.
      const bright = seeded(i + 3000);
      size[i] =
        bright > 0.985
          ? 8 + seeded(i + 11) * 3
          : bright > 0.9
            ? 4.5
            : 2.2 + seeded(i + 7) * 1.4;
      phase[i] = i < 60 ? seeded(i + 5) * 0.3 : 0.3 + (i / total) * 0.7;
      const colour =
        seeded(i + 4000) < 0.5 ? cool : seeded(i + 4001) < 0.5 ? warm : white;
      tint.set([colour.r, colour.g, colour.b], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    geometry.setAttribute("aSize", new BufferAttribute(size, 1));
    geometry.setAttribute("aPhase", new BufferAttribute(phase, 1));
    geometry.setAttribute("aTint", new BufferAttribute(tint, 3));
    return geometry;
  }, []);
  const starMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uPixel: { value: 1 },
          uShown: { value: 0.28 },
          uOpacity: { value: 1 },
        },
      }),
    [],
  );
  useEffect(
    () => () => {
      for (const item of [skyMaterial, puff, starField, starMaterial])
        item.dispose();
    },
    [puff, skyMaterial, starField, starMaterial],
  );

  // Shadows barely move: redraw them on a slow beat instead of every frame.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    const refresh = () => (gl.shadowMap.needsUpdate = true);
    const soon = window.setTimeout(refresh, 500);

    // A lighter tier redraws them less often: each redraw is a whole extra pass.
    const timer = window.setInterval(
      refresh,
      profile.tier === "high" ? 1000 : 3000,
    );
    return () => {
      window.clearTimeout(soon);
      window.clearInterval(timer);
      gl.shadowMap.autoUpdate = true;
      gl.shadowMap.needsUpdate = true;
      glowLevel.value = 0;
    };
  }, [gl, mobile, profile.tier]);

  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;
    if (time - sampled.current > 0.5 || sampled.current < 0) {
      sampled.current = time;
      now.current = environmentNow();
    }
    const { day: real, weather, hour } = now.current;
    const overcast = weather.cloud * 0.55;
    // Festive and Grand Celebration keep their own night from dusk onwards.
    const dark = smoothstep(0, 0.15, real.stars);
    const celebration = celebrationSky(stage, dark);
    const day = celebration ? towardsNight(real, dark) : real;
    // Overcast skies drift towards a grey of the same brightness.
    const grey = mixHex("#1d2740", "#aebbcb", 1 - day.stars);
    const clear = celebration ? 1 - overcast * 0.5 : 1;
    let top = mixHex(day.skyTop, grey, overcast);
    let horizon = mixHex(day.skyHorizon, grey, overcast * 0.8);
    let mid = top;
    if (celebration) {
      // The festive night's own colours, in as far as it is dark.
      const w = celebration.weight * clear;
      top = mixHex(top, celebration.top, w);
      mid = mixHex(top, celebration.mid, w);
      horizon = mixHex(horizon, celebration.horizon, w);
    }
    nightLevel.value = day.stars * (1 - weather.cloud * 0.3);

    glowLevel.value +=
      (day.lamps * stageGlow.value - glowLevel.value) *
      Math.min(1, delta * 2 + 0.02);

    if (hemi.current) {
      hemi.current.color.set(day.hemiSky);
      hemi.current.groundColor.set(day.hemiGround);
      hemi.current.intensity = day.hemiIntensity * (1 - overcast * 0.2);
    }
    if (key.current) {
      const [x, y, z] = keyLightDirection(hour);
      key.current.color.set(day.keyColor);
      key.current.intensity = day.keyIntensity * (1 - overcast * 0.6);
      // Far enough that nothing within the shadow area is behind the light.
      const reach = Math.max(60, shadowRadius * 1.8);
      key.current.position.set(x * reach, y * reach, z * reach);
    }
    if (fog.current) {
      fog.current.color.set(horizon);
      if (celebration)
        fog.current.color.lerp(
          new Color(celebration.glow),
          celebration.glowStrength * 0.12 * celebration.weight,
        );
      fog.current.near = 190 - weather.snow * 90;
      fog.current.far = 460 - weather.snow * 190;
    }
    if (sky.current) {
      sky.current.position.copy(state.camera.position);
      const uniforms = skyMaterial.uniforms;
      uniforms.uTop!.value.set(top);
      uniforms.uMid!.value.set(mid);
      uniforms.uHorizon!.value.set(horizon);
      const grand = celebration ? celebration.weight * clear : 0;
      uniforms.uMidAmount!.value = grand;
      uniforms.uGlowColor!.value.set(celebration?.glow ?? "#000000");
      uniforms.uGlowStrength!.value = celebration
        ? celebration.glowStrength * grand
        : 0;
      uniforms.uMilky!.value = celebration ? celebration.milky * grand : 0;
      // Round to the village from wherever the camera is.
      uniforms
        .uVillage!.value.set(
          -state.camera.position.x,
          0,
          -state.camera.position.z,
        )
        .normalize();
      const night = day.phase === "night";
      // Kept low and towards the default view so it is actually seen.
      const travel = Math.min(1, Math.max(0, (hour - 7) / 11));
      const azimuth = night ? 3.7 : 4.45 - travel * 0.9;
      const elevation = -0.062 + (night ? 0 : Math.sin(Math.PI * travel) * 0.5);
      uniforms
        .uDiscDirection!.value.set(
          Math.cos(azimuth),
          elevation,
          Math.sin(azimuth),
        )
        .normalize();
      uniforms.uDiscColor!.value.set(night ? "#dfe8ff" : day.keyColor);
      uniforms.uDiscSize!.value = celebration
        ? celebration.moon
        : night
          ? 0.016
          : 0.024;
      uniforms.uDisc!.value = 1 - weather.cloud * 0.65;
    }
    if (stars.current) {
      stars.current.position.copy(state.camera.position);
      const opacity = day.stars * (1 - weather.cloud * 0.8);
      starMaterial.uniforms.uOpacity!.value = opacity;
      starMaterial.uniforms.uTime!.value = reducedMotion ? 0 : time;
      starMaterial.uniforms.uPixel!.value = state.gl.getPixelRatio();
      // Festive: a rich sky of stars; Grand: the whole field, and more.
      starMaterial.uniforms.uShown!.value = celebration
        ? celebration.stars
        : 0.28;
      stars.current.children[0]!.visible = opacity > 0.02;
    }
    if (clouds.current) {
      if (Math.abs(weather.cloud - cloudCover.current) > 0.015) {
        cloudCover.current = weather.cloud;
        layoutClouds(clouds.current, weather.cloud);
      }
      if (!reducedMotion)
        clouds.current.rotation.y += delta * 0.0025 * (1 + weather.wind);
    }
    cloudMaterial.current?.color.set(
      mixHex(horizon, "#ffffff", 0.55 - day.stars * 0.42),
    );

    const summary = `${day.phase}|${weather.level}|${day.lamps > 0.5}`;
    if (summary !== reported.current) {
      reported.current = summary;
      onChange({
        phase: day.phase,
        snow: weather.level,
        streetlights: day.lamps > 0.5 ? "on" : "off",
      });
    }
  });

  return (
    <>
      <fog ref={fog} attach="fog" args={["#cfe1f1", 190, 460]} />
      <hemisphereLight ref={hemi} />
      <directionalLight
        ref={key}
        // The shadow pass is the one costly effect: phones go without it.
        castShadow={shadowsOn}
        shadow-mapSize-width={profile.shadowMapSize}
        shadow-mapSize-height={profile.shadowMapSize}
        shadow-camera-left={-shadowRadius}
        shadow-camera-right={shadowRadius}
        shadow-camera-top={shadowRadius}
        shadow-camera-bottom={-shadowRadius}
        shadow-camera-near={10}
        shadow-camera-far={Math.max(130, shadowRadius * 3.6)}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <mesh
        ref={sky}
        material={skyMaterial}
        renderOrder={-10}
        frustumCulled={false}
      >
        <sphereGeometry args={[420, 24, 16]} />
      </mesh>
      <group ref={stars}>
        <points
          geometry={starField}
          material={starMaterial}
          frustumCulled={false}
        />
      </group>
      <instancedMesh
        ref={clouds}
        args={[puff, undefined, CLOUDS * PUFFS]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          ref={cloudMaterial}
          transparent
          opacity={0.7}
          depthWrite={false}
          fog={false}
        />
      </instancedMesh>
      <Snowfall
        reducedMotion={reducedMotion}
        mobile={mobile}
        sky={() => {
          const { day, weather } = now.current;
          return {
            snow: weather.snow,
            wind: weather.wind,
            color: mixHex("#ffffff", "#b9c8ee", day.stars),
          };
        }}
      />
      <StreetGlow lamps={lamps} />
    </>
  );
}
