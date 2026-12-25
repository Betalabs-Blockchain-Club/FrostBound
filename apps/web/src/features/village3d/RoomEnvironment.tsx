import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  OrbitControls,
  Sparkles,
  Stars,
  useAnimations,
  useGLTF,
  useTexture,
} from "@react-three/drei";
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  EquirectangularReflectionMapping,
  Euler,
  type Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type PointLight,
  type Points,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { clone as cloneWithSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { LeaderboardSnapshot } from "@frostbound/contracts";
import type { RoomEnvironmentId } from "./environments.js";
import { polyforkAssetUrl } from "./focusedEnvironments.js";
import {
  ROOM_COMPOSITIONS,
  SKY_URLS,
  type MaterialFix,
  type RoomCamera,
  type RoomLamp,
  type RoomPlacement,
  type RoomTileSet,
  type SkyId,
  type Vec3,
} from "./roomCompositions.js";
import { showsProp, type VillageStage } from "./stages/stages.js";
import { WardrobeCamera, WardrobeFurniture } from "../avatar/WardrobeScene.js";

export interface InventoryDisplayItem {
  id: string;
  name: string;
  quantity: number;
}

export interface RoomWorldData {
  leaderboard: LeaderboardSnapshot | null;
  inventory: readonly InventoryDisplayItem[] | null;
  publicWishes: readonly string[] | null;
  wishCount: number;
  /** Increments each time a wish is saved; triggers the rising-light animation. */
  wishBurst: number;
  snowflakes: number | null;
  avatarId: string;
}

const DEG = Math.PI / 180;

export function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return Boolean(reduced);
}

function fixMaterial(material: Material, fix: MaterialFix): Material {
  const copy = material.clone();
  if (copy instanceof MeshStandardMaterial) {
    if (fix.color) copy.color.set(fix.color);
    if (fix.metalness !== undefined) copy.metalness = fix.metalness;
    if (fix.roughness !== undefined) copy.roughness = fix.roughness;
    if (fix.emissive) copy.emissive.set(fix.emissive);
    if (fix.emissiveIntensity !== undefined)
      copy.emissiveIntensity = fix.emissiveIntensity;
  }
  return copy;
}

/** A cloned GLB; cached scenes and materials are never changed. */
export function ModelPlacement({
  placement,
  reducedMotion,
  onSelect,
}: {
  placement: RoomPlacement;
  reducedMotion: boolean;
  onSelect?: () => void;
}) {
  const gltf = useGLTF(placement.url);
  const model = useMemo(() => {
    const object = cloneWithSkeleton(gltf.scene);
    const clonedMaterials: Material[] = [];
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const fix = placement.material;
      if (!fix) return;
      if (Array.isArray(child.material)) {
        child.material = child.material.map((material: Material) => {
          const copy = fixMaterial(material, fix);
          clonedMaterials.push(copy);
          return copy;
        });
      } else {
        const copy = fixMaterial(child.material as Material, fix);
        clonedMaterials.push(copy);
        child.material = copy;
      }
    });
    let scale = placement.scale ?? 1;
    const offset = new Vector3();
    if (placement.fitHeight || placement.center) {
      const box = new Box3().setFromObject(object);
      const size = box.getSize(new Vector3());
      if (placement.fitHeight && size.y > 0)
        scale = placement.fitHeight / size.y;
      if (placement.center)
        offset
          .set(
            -(box.min.x + box.max.x) / 2,
            -box.min.y,
            -(box.min.z + box.max.z) / 2,
          )
          .multiplyScalar(scale);
    }
    return { object, scale, offset, clonedMaterials };
  }, [gltf.scene, placement]);

  useEffect(
    () => () => {
      for (const material of model.clonedMaterials) material.dispose();
    },
    [model],
  );

  const { actions } = useAnimations(gltf.animations, model.object);
  useEffect(() => {
    if (!placement.animation || reducedMotion) return;
    const action = actions[placement.animation];
    action?.reset().fadeIn(0.3).play();
    return () => {
      action?.stop();
    };
  }, [actions, placement.animation, reducedMotion]);

  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    if (!onSelect) return;
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered, onSelect]);

  return (
    <group
      position={placement.position}
      rotation={[0, (placement.rotationY ?? 0) * DEG, 0]}
      {...(onSelect
        ? {
            onClick: (event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation();
              onSelect();
            },
            onPointerOver: () => setHovered(true),
            onPointerOut: () => setHovered(false),
          }
        : {})}
    >
      <primitive
        object={model.object}
        position={model.offset}
        scale={model.scale}
        dispose={null}
      />
    </group>
  );
}

const _matrix = new Matrix4();
const _local = new Matrix4();

function relativeMatrix(object: Object3D, root: Object3D): Matrix4 {
  const result = new Matrix4();
  let current: Object3D | null = object;
  while (current && current !== root) {
    _local.compose(current.position, current.quaternion, current.scale);
    result.premultiply(_local);
    current = current.parent;
  }
  return result;
}

/** One instanced draw per tile mesh, e.g. 48 floor tiles in a single call. */
function TileInstances({ tiles }: { tiles: RoomTileSet }) {
  const { scene } = useGLTF(tiles.url);
  const instances = useMemo(() => {
    const meshes: Mesh[] = [];
    scene.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child);
    });
    const tint = tiles.tint ? new Color(tiles.tint) : null;
    const rotation = new Quaternion();
    const unit = new Vector3(1, 1, 1);
    return meshes.map((mesh) => {
      const relative = relativeMatrix(mesh, scene);
      const instanced = new InstancedMesh(
        mesh.geometry,
        mesh.material,
        tiles.transforms.length,
      );
      tiles.transforms.forEach((transform, index) => {
        rotation.setFromEuler(
          new Euler(0, (transform.rotationY ?? 0) * DEG, 0),
        );
        _matrix
          .compose(new Vector3(...transform.position), rotation, unit)
          .multiply(relative);
        instanced.setMatrixAt(index, _matrix);
        if (tint) instanced.setColorAt(index, tint);
      });
      instanced.instanceMatrix.needsUpdate = true;
      if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
      instanced.computeBoundingSphere();
      instanced.castShadow = true;
      instanced.receiveShadow = true;
      return instanced;
    });
  }, [scene, tiles]);

  useEffect(
    () => () => {
      for (const instanced of instances) instanced.dispose();
    },
    [instances],
  );

  return (
    <>
      {instances.map((instanced) => (
        <primitive key={instanced.uuid} object={instanced} dispose={null} />
      ))}
    </>
  );
}

function SkyBackground({ sky }: { sky: SkyId }) {
  const source = useTexture(SKY_URLS[sky]);
  const texture = useMemo(() => {
    const copy = source.clone();
    copy.mapping = EquirectangularReflectionMapping;
    copy.colorSpace = SRGBColorSpace;
    copy.needsUpdate = true;
    return copy;
  }, [source]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <primitive attach="background" object={texture} />;
}

function Snowfall({ reducedMotion }: { reducedMotion: boolean }) {
  const count = reducedMotion ? 260 : 900;
  const points = useRef<Points>(null);
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (Math.random() - 0.5) * 26;
      positions[index * 3 + 1] = Math.random() * 12;
      positions[index * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const buffer = new BufferGeometry();
    buffer.setAttribute("position", new BufferAttribute(positions, 3));
    return buffer;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame((state, delta) => {
    if (reducedMotion || !points.current) return;
    const attribute = geometry.getAttribute("position") as BufferAttribute;
    const array = attribute.array as Float32Array;
    const step = Math.min(delta, 0.1);
    const time = state.clock.elapsedTime;
    for (let index = 0; index < count; index += 1) {
      const y = index * 3 + 1;
      array[y] = array[y]! - step * (0.55 + (index % 7) * 0.06);
      array[index * 3] =
        array[index * 3]! + Math.sin(time * 0.6 + index) * step * 0.12;
      if (array[y]! < 0) array[y] = 12;
    }
    attribute.needsUpdate = true;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        color="#ffffff"
        size={0.07}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
      />
    </points>
  );
}

function Fire({
  position,
  reducedMotion,
}: {
  position: Vec3;
  reducedMotion: boolean;
}) {
  const light = useRef<PointLight>(null);
  const flames = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const time = clock.elapsedTime;
    const flicker =
      0.82 + Math.sin(time * 13.1) * 0.1 + Math.sin(time * 7.3 + 1.7) * 0.08;
    if (light.current) light.current.intensity = 14 * flicker;
    if (flames.current) {
      flames.current.scale.set(
        1 + Math.sin(time * 9.7) * 0.06,
        flicker * 1.1,
        1 + Math.cos(time * 8.3) * 0.06,
      );
    }
  });
  return (
    <group position={position}>
      <pointLight
        ref={light}
        color="#ff9a4a"
        intensity={14}
        distance={7}
        decay={1.6}
        position={[0, 0.45, 0.35]}
      />
      <group ref={flames}>
        <mesh position={[0, 0.2, 0]}>
          <coneGeometry args={[0.2, 0.5, 7]} />
          <meshBasicMaterial color="#ffb347" toneMapped={false} />
        </mesh>
        <mesh position={[0.11, 0.14, 0.05]}>
          <coneGeometry args={[0.11, 0.32, 6]} />
          <meshBasicMaterial color="#ff7a2a" toneMapped={false} />
        </mesh>
        <mesh position={[-0.1, 0.13, -0.03]}>
          <coneGeometry args={[0.1, 0.28, 6]} />
          <meshBasicMaterial color="#ff8c38" toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.12, 0.02]}>
          <coneGeometry args={[0.09, 0.22, 6]} />
          <meshBasicMaterial color="#fff2b0" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function Lamp({
  lamp,
  reducedMotion,
}: {
  lamp: RoomLamp;
  reducedMotion: boolean;
}) {
  const light = useRef<PointLight>(null);
  useFrame(({ clock }) => {
    if (reducedMotion || !light.current) return;
    light.current.intensity =
      lamp.intensity * (0.94 + Math.sin(clock.elapsedTime * 1.3) * 0.06);
  });
  return (
    <group position={lamp.position}>
      <pointLight
        ref={light}
        color={lamp.color}
        intensity={lamp.intensity}
        distance={lamp.distance}
        decay={1.4}
      />
      {lamp.bulb && (
        <mesh>
          <sphereGeometry args={[0.09, 12, 8]} />
          <meshBasicMaterial color={lamp.color} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

/** Eases into the room and keeps the orbit in front of the open wall. */
export function RoomCameraRig({
  camera: config,
  reducedMotion,
}: {
  camera: RoomCamera;
  reducedMotion: boolean;
}) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const controls = useRef<OrbitControlsImpl>(null);
  const settled = useRef(false);
  const target = useMemo(() => new Vector3(...config.target), [config]);
  const { destination, distance } = useMemo(() => {
    const fov =
      "fov" in camera && typeof camera.fov === "number" ? camera.fov : 42;
    const aspect = Math.max(0.2, size.width / Math.max(1, size.height));
    // Phones look down more steeply so the narrow frame still shows the room.
    const portrait = aspect < 0.8;
    const offset = new Vector3(...config.offset);
    if (portrait) offset.y *= 1.7;
    const base = offset.length();
    const frameWidth = config.frameWidth * (portrait ? 0.78 : 1);
    const needed = frameWidth / 2 / (Math.tan((fov * DEG) / 2) * aspect);
    const fitted = Math.max(base, needed);
    return {
      destination: target
        .clone()
        .add(offset.normalize().multiplyScalar(fitted)),
      distance: fitted,
    };
  }, [camera, config, size.height, size.width, target]);

  useEffect(() => {
    settled.current = false;
  }, [destination]);

  useFrame((_, delta) => {
    if (settled.current) return;
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-4 * Math.min(delta, 0.1));
    camera.position.lerp(destination, alpha);
    if (controls.current) {
      controls.current.target.lerp(target, alpha);
      controls.current.update();
    } else {
      camera.lookAt(target);
    }
    if (camera.position.distanceToSquared(destination) < 0.0025)
      settled.current = true;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      minDistance={Math.min(config.minDistance, distance)}
      maxDistance={Math.max(config.maxDistance, distance * 1.2)}
      minAzimuthAngle={-config.azimuthLimit}
      maxAzimuthAngle={config.azimuthLimit}
      minPolarAngle={config.minPolar}
      maxPolarAngle={config.maxPolar}
      rotateSpeed={0.5}
      zoomSpeed={0.7}
    />
  );
}

export interface WorldHotspotSpec {
  id: string;
  label: string;
  position: Vec3;
  primary: boolean;
  opens?: "trophy" | undefined;
}

/**
 * Keeps real DOM buttons (rendered outside the Canvas) pinned over their 3D
 * anchors, hiding any that leave the view.
 */
export function WorldHotspotProjector({
  hotspots,
  elements,
}: {
  hotspots: readonly WorldHotspotSpec[];
  elements: { current: Record<string, HTMLButtonElement | null> };
}) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const projected = useRef(new Vector3());

  useFrame(() => {
    for (const hotspot of hotspots) {
      const element = elements.current[hotspot.id];
      if (!element) continue;
      const point = projected.current.set(...hotspot.position).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const visible =
        point.z >= -1 &&
        point.z <= 1 &&
        x >= 0 &&
        x <= size.width &&
        y >= 0 &&
        y <= size.height;
      element.style.visibility = visible ? "visible" : "hidden";
      if (visible) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
      }
    }
  });

  useEffect(
    () => () => {
      for (const hotspot of hotspots) {
        const element = elements.current[hotspot.id];
        if (element) element.style.visibility = "hidden";
      }
    },
    [elements, hotspots],
  );

  return null;
}

function useCanvasTexture(
  draw: (
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
  ) => void,
  width: number,
  height: number,
  deps: readonly unknown[],
): CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (context) draw(context, width, height);
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.anisotropy = 4;
    return result;
  }, deps);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function truncate(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (
    result.length > 1 &&
    context.measureText(`${result}…`).width > maxWidth
  )
    result = result.slice(0, -1);
  return `${result}…`;
}

function paperBackground(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#f6ead0");
  gradient.addColorStop(1, "#e4cfa6");
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "#8a5a32";
  context.lineWidth = 14;
  context.strokeRect(7, 7, width - 14, height - 14);
}

/** Where a name starts on the Hall of Fame board, after the rank. */
const NAME_LEFT = 190;

/** The Hall of Fame standings painted onto the hall's notice board. */
function LeaderboardBoard({
  snapshot,
}: {
  snapshot: LeaderboardSnapshot | null;
}) {
  const entries = snapshot?.entries.slice(0, 5) ?? [];
  const texture = useCanvasTexture(
    (context, width, height) => {
      paperBackground(context, width, height);
      context.fillStyle = "#7a1f1a";
      context.font = "bold 84px Georgia, serif";
      context.textAlign = "center";
      context.fillText("Hall of Fame", width / 2, 104);
      context.fillStyle = "#3b2414";
      context.font = "48px Georgia, serif";
      if (!snapshot) {
        context.fillText("Gathering standings…", width / 2, height / 2);
        return;
      }
      if (entries.length === 0) {
        context.fillText("No champions yet.", width / 2, height / 2);
        context.font = "32px Georgia, serif";
        context.fillText(
          "Complete a free activity to be first!",
          width / 2,
          height / 2 + 56,
        );
        return;
      }
      entries.forEach((entry, index) => {
        const y = 200 + index * 88;
        const standing = `Level ${entry.level} · ${entry.title}`;
        // The standing is smaller and measured first: the name gets only the
        // room it leaves, so the two never run into each other.
        context.font = "38px Georgia, serif";
        const standingWidth = context.measureText(standing).width;
        const nameRoom = Math.max(
          140,
          width - 70 - standingWidth - 30 - NAME_LEFT,
        );
        context.textAlign = "left";
        context.fillStyle = index === 0 ? "#a0661a" : "#3b2414";
        context.font = `${index === 0 ? "bold " : ""}52px Georgia, serif`;
        context.fillText(`#${entry.rank}`, 60, y);
        context.fillText(
          truncate(context, entry.displayNameOrAlias, nameRoom),
          NAME_LEFT,
          y,
        );
        context.textAlign = "right";
        context.font = `${index === 0 ? "bold " : ""}38px Georgia, serif`;
        context.fillText(standing, width - 70, y);
      });
    },
    1024,
    640,
    [snapshot],
  );
  return (
    <group>
      <mesh position={[0, 1.62, -3.06]}>
        <planeGeometry args={[1.95, 1.22]} />
        <meshStandardMaterial map={texture} roughness={0.9} />
      </mesh>
      <mesh position={[-3.1, 0.5, -1.6]} castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.4, 1, 18]} />
        <meshStandardMaterial color="#6e3b26" roughness={0.7} />
      </mesh>
      <mesh position={[-3.1, 1.01, -1.6]} receiveShadow>
        <cylinderGeometry args={[0.38, 0.38, 0.04, 18]} />
        <meshStandardMaterial color="#c8964f" roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Public wishes pinned to the gathering square's notice board. */
function CommunityBoard({ wishes }: { wishes: readonly string[] | null }) {
  const shown = wishes?.slice(0, 4) ?? [];
  const texture = useCanvasTexture(
    (context, width, height) => {
      paperBackground(context, width, height);
      context.fillStyle = "#1f4a36";
      context.font = "bold 80px Georgia, serif";
      context.textAlign = "center";
      context.fillText("Village wishes", width / 2, 100);
      context.fillStyle = "#3b2414";
      context.font = "50px Georgia, serif";
      if (shown.length === 0) {
        context.fillText(
          wishes ? "The board is waiting for wishes." : "Pinning wishes…",
          width / 2,
          height / 2,
        );
        return;
      }
      context.textAlign = "left";
      shown.forEach((wish, index) => {
        context.fillText(
          `✦ ${truncate(context, wish, width - 150)}`,
          60,
          200 + index * 110,
        );
      });
    },
    1024,
    640,
    [wishes],
  );
  return (
    <group position={[-4.2, 0, -1.6]} rotation={[0, 25 * DEG, 0]}>
      <mesh position={[0, 1.55, 0.19]}>
        <planeGeometry args={[1.8, 1.12]} />
        <meshStandardMaterial map={texture} roughness={0.9} />
      </mesh>
    </group>
  );
}

function ItemTag({ text, position }: { text: string; position: Vec3 }) {
  const texture = useCanvasTexture(
    (context, width, height) => {
      context.fillStyle = "#f3e4c4";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#7b5530";
      context.lineWidth = 8;
      context.strokeRect(4, 4, width - 8, height - 8);
      context.fillStyle = "#3b2414";
      context.font = "bold 40px Georgia, serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(
        truncate(context, text, width - 30),
        width / 2,
        height / 2,
      );
    },
    512,
    96,
    [text],
  );
  return (
    <mesh position={position}>
      <planeGeometry args={[0.74, 0.14]} />
      <meshStandardMaterial map={texture} roughness={0.9} />
    </mesh>
  );
}

const GIFT_COLOURS = ["#c9574a", "#3f8f62", "#f2c25c", "#5c7fc4", "#b35fb0"];

/** Owned decorations stand on the storeroom's display shelves. */
function InventoryShelves({
  items,
  reducedMotion,
}: {
  items: readonly InventoryDisplayItem[] | null;
  reducedMotion: boolean;
}) {
  const shown = items?.slice(0, 9) ?? [];
  const shelfX = 1.75;
  const shelfY = [0.75, 1.4, 2.05];
  return (
    <group>
      {shelfY.map((y) => (
        <mesh key={y} position={[shelfX, y, -2.72]} castShadow receiveShadow>
          <boxGeometry args={[2.5, 0.06, 0.48]} />
          <meshStandardMaterial color="#7b5230" roughness={0.85} />
        </mesh>
      ))}
      {[shelfX - 1.25, shelfX + 1.25].map((x) => (
        <mesh key={x} position={[x, 1.15, -2.72]} castShadow>
          <boxGeometry args={[0.07, 2.3, 0.48]} />
          <meshStandardMaterial color="#6a4527" roughness={0.85} />
        </mesh>
      ))}
      {shown.length === 0 && items && (
        <ItemTag
          text="Shelves await your first decoration"
          position={[shelfX, 1.1, -2.47]}
        />
      )}
      {shown.map((item, index) => {
        const shelf = Math.floor(index / 3);
        const slot = index % 3;
        const x = shelfX - 0.8 + slot * 0.8;
        const y = shelfY[shelf]! + 0.03;
        return (
          <group key={item.id}>
            <ModelPlacement
              placement={{
                url: polyforkAssetUrl("big-wrapped-present.glb"),
                position: [x, y, -2.75],
                fitHeight: 0.42,
                material: {
                  color: GIFT_COLOURS[index % GIFT_COLOURS.length]!,
                },
              }}
              reducedMotion={reducedMotion}
            />
            <ItemTag
              text={`${item.name} ×${item.quantity}`}
              position={[x, y - 0.1, -2.47]}
            />
          </group>
        );
      })}
    </group>
  );
}

/** Each wish is a warm light circling the well; new wishes rise from it. */
function WishLights({
  count,
  burst,
  reducedMotion,
}: {
  count: number;
  burst: number;
  reducedMotion: boolean;
}) {
  const shown = Math.min(36, Math.max(0, count));
  const mesh = useRef<InstancedMesh>(null);
  const rising = useRef<Mesh>(null);
  const burstStart = useRef<number | null>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: shown }, (_, index) => ({
        radius: 1.6 + ((index * 37) % 10) / 12,
        height: 1.4 + ((index * 53) % 10) / 7,
        phase: (index / Math.max(1, shown)) * Math.PI * 2,
        speed: 0.18 + ((index * 17) % 10) / 60,
      })),
    [shown],
  );

  useEffect(() => {
    if (burst > 0) burstStart.current = null;
  }, [burst]);

  useFrame(({ clock }) => {
    const time = reducedMotion ? 0 : clock.elapsedTime;
    if (mesh.current) {
      seeds.forEach((seed, index) => {
        const angle = seed.phase + time * seed.speed;
        dummy.position.set(
          Math.cos(angle) * seed.radius,
          seed.height + Math.sin(time * 1.4 + seed.phase) * 0.12,
          Math.sin(angle) * seed.radius,
        );
        dummy.updateMatrix();
        mesh.current!.setMatrixAt(index, dummy.matrix);
      });
      mesh.current.instanceMatrix.needsUpdate = true;
    }
    if (rising.current) {
      if (burst === 0) {
        rising.current.visible = false;
        return;
      }
      if (burstStart.current === null) burstStart.current = clock.elapsedTime;
      const progress = reducedMotion
        ? 1
        : Math.min(1, (clock.elapsedTime - burstStart.current) / 2.4);
      rising.current.visible = progress < 1;
      rising.current.position.set(
        Math.cos(progress * 9) * progress * 0.9,
        0.9 + progress * 3.2,
        Math.sin(progress * 9) * progress * 0.9,
      );
      rising.current.scale.setScalar(1.4 - progress * 0.6);
    }
  });

  return (
    <group>
      {shown > 0 && (
        <instancedMesh
          key={shown}
          ref={mesh}
          args={[undefined, undefined, shown]}
          frustumCulled={false}
        >
          <sphereGeometry args={[0.08, 10, 8]} />
          <meshBasicMaterial color="#ffe6a3" toneMapped={false} />
        </instancedMesh>
      )}
      <mesh ref={rising} visible={false}>
        <sphereGeometry args={[0.16, 14, 10]} />
        <meshBasicMaterial
          color="#fff3c4"
          toneMapped={false}
          transparent
          opacity={0.95}
          blending={AdditiveBlending}
        />
      </mesh>
      <pointLight
        position={[0, 1.4, 0]}
        color="#9fd0ff"
        intensity={6}
        distance={5}
        decay={1.5}
      />
      <Sparkles
        count={40}
        scale={[3.2, 2.4, 3.2]}
        position={[0, 1.9, 0]}
        size={3}
        speed={reducedMotion ? 0 : 0.35}
        color="#cfe6ff"
      />
    </group>
  );
}

/** Snowflake coins stacked beside the treasury ledger. */
function TreasuryCoins({ snowflakes }: { snowflakes: number | null }) {
  const count = Math.min(60, Math.max(0, snowflakes ?? 0));
  const mesh = useRef<InstancedMesh>(null);
  useEffect(() => {
    if (!mesh.current) return;
    const dummy = new Object3D();
    for (let index = 0; index < count; index += 1) {
      const stack = Math.floor(index / 10);
      dummy.position.set(
        -0.6 + stack * 0.22,
        0.765 + (index % 10) * 0.028,
        -1.08,
      );
      dummy.rotation.set(0, index * 0.7, 0);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(index, dummy.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [count]);
  if (count === 0) return null;
  return (
    <instancedMesh
      key={count}
      ref={mesh}
      args={[undefined, undefined, count]}
      castShadow
    >
      <cylinderGeometry args={[0.085, 0.085, 0.024, 14]} />
      <meshStandardMaterial
        color="#f2c25c"
        emissive="#6b4a10"
        emissiveIntensity={0.5}
        metalness={0.2}
        roughness={0.45}
      />
    </instancedMesh>
  );
}

export function RoomEnvironment({
  stage,
  id,
  data,
  reducedMotion,
  wardrobe = false,
}: {
  stage: VillageStage | null;
  id: RoomEnvironmentId;
  data: RoomWorldData;
  reducedMotion: boolean;
  /** The dressing room is open: it frames the character itself. */
  wardrobe?: boolean;
}) {
  const room = ROOM_COMPOSITIONS[id];
  let live: ReactNode = null;
  switch (id) {
    case "leaderboard":
      live = <LeaderboardBoard snapshot={data.leaderboard} />;
      break;
    case "inventory":
      live = (
        <InventoryShelves
          items={data.inventory}
          reducedMotion={reducedMotion}
        />
      );
      break;
    case "wishing-well":
      live = (
        <WishLights
          count={data.wishCount}
          burst={data.wishBurst}
          reducedMotion={reducedMotion}
        />
      );
      break;
    case "community":
      live = <CommunityBoard wishes={data.publicWishes} />;
      break;
    case "treasury":
      live = <TreasuryCoins snowflakes={data.snowflakes} />;
      break;
    case "profile":
      live = <WardrobeFurniture />;
      break;
    default:
      live = null;
  }

  return (
    <>
      <SkyBackground sky={room.sky} />
      <hemisphereLight args={[...room.hemisphere]} />
      <directionalLight
        castShadow
        color={room.key.color}
        intensity={room.key.intensity}
        position={room.key.position}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-camera-far={40}
        shadow-bias={-0.0004}
      />
      {room.stars && (
        <Stars
          radius={70}
          depth={30}
          count={room.outdoor ? 2500 : 1200}
          factor={3.2}
          saturation={0}
          fade
          speed={reducedMotion ? 0 : 0.4}
        />
      )}
      {!room.outdoor && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.02, 0]}
          receiveShadow
        >
          <circleGeometry args={[60, 48]} />
          <meshStandardMaterial color="#d6e2f0" roughness={1} />
        </mesh>
      )}
      <group name={`room-environment-${id}`}>
        {room.tiles.map((tiles) => (
          <TileInstances key={tiles.url} tiles={tiles} />
        ))}
        {room.placements
          .filter(({ url }) => showsProp(stage, url.split("/").pop()!))
          .map((placement, index) => (
            <ModelPlacement
              key={`${placement.url}-${index}`}
              placement={placement}
              reducedMotion={reducedMotion}
            />
          ))}
        {room.fires.map((position) => (
          <Fire
            key={position.join(",")}
            position={position}
            reducedMotion={reducedMotion}
          />
        ))}
        {room.lamps.map((lamp) => (
          <Lamp
            key={lamp.position.join(",")}
            lamp={lamp}
            reducedMotion={reducedMotion}
          />
        ))}
        {live}
      </group>
      {room.snow && <Snowfall reducedMotion={reducedMotion} />}
      {wardrobe ? (
        <WardrobeCamera />
      ) : (
        <RoomCameraRig camera={room.camera} reducedMotion={reducedMotion} />
      )}
    </>
  );
}
