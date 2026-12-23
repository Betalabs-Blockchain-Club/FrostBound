/** The furniture of the dressing room, and the camera while dressing. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Box3,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from "three";
import { decodePiece, load, pieceGeometry, mainZone } from "./assets.js";
import { appearanceStore } from "./store.js";

/* Hung and shelved clothes are the wardrobe's own meshes. */
const ARM_BONES_HIDDEN_FROM = /Arm$|Hand$/;

function Shown({
  id,
  colour,
  position,
  turn = 0,
  hanging = false,
}: {
  id: string;
  colour?: string;
  position: [number, number, number];
  turn?: number;
  /** Placed by its top, and without sleeves sticking out. */
  hanging?: boolean;
}) {
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([
      load<ArrayBuffer>(`adult/${id}.bin`, "arrayBuffer"),
      load<{
        variants: { adult: { bones: { name: string }[] } };
      }>("manifest.json", "json"),
    ]).then(
      ([buffer, manifest]) => {
        if (!live) return;
        const piece = decodePiece(buffer);
        const sleeves = new Set(
          manifest.variants.adult.bones.flatMap((bone, i) =>
            hanging && ARM_BONES_HIDDEN_FROM.test(bone.name) ? [i] : [],
          ),
        );
        const next = pieceGeometry(
          piece,
          0,
          colour ? [[mainZone(piece), colour]] : [],
          sleeves,
        );
        const box = new Box3().setFromBufferAttribute(
          next.getAttribute("position") as never,
        );
        const centre = box.getCenter(new Vector3());
        next.translate(-centre.x, hanging ? -box.max.y : -box.min.y, -centre.z);
        next.computeVertexNormals();
        setGeometry(next);
      },
      () => {},
    );
    return () => void (live = false);
  }, [id, colour, hanging]);
  useEffect(() => () => void geometry?.dispose(), [geometry]);
  return geometry ? (
    <mesh
      geometry={geometry}
      position={position}
      rotation={[0, turn, 0]}
      castShadow
    >
      <meshStandardMaterial vertexColors flatShading roughness={0.9} />
    </mesh>
  ) : null;
}

function Slab({
  at,
  size,
  colour = "#8a5a36",
}: {
  at: [number, number, number];
  size: [number, number, number];
  colour?: string;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} roughness={0.85} />
    </mesh>
  );
}

export function WardrobeFurniture() {
  return (
    <group name="wardrobe-furniture">
      {/* Clothes rail */}
      {[-3.35, -2.05].map((x) => (
        <group key={x}>
          <Slab at={[x, 0.85, -2.35]} size={[0.07, 1.7, 0.07]} />
          <Slab at={[x, 0.04, -2.35]} size={[0.12, 0.08, 0.6]} />
        </group>
      ))}
      <Slab
        at={[-2.7, 1.7, -2.35]}
        size={[1.35, 0.05, 0.05]}
        colour="#c9a46a"
      />
      {(
        [
          ["long-coat", "#8d3b3b"],
          ["jumper", "#2f8f4e"],
          ["coat", "#2f4a6b"],
          ["hoodie", "#d9a441"],
          ["robe", "#7d6aa8"],
        ] as const
      ).map(([id, colour], i) => (
        <Shown
          key={id}
          id={id}
          colour={colour}
          hanging
          turn={1.1}
          position={[-3.15 + i * 0.22, 1.68, -2.35]}
        />
      ))}

      {/* Hat shelves */}
      {[1.55, 2.15].map((y) => (
        <Slab key={y} at={[-1.3, y, -2.78]} size={[1.15, 0.05, 0.4]} />
      ))}
      <Shown id="beanie" colour="#c8393f" position={[-1.65, 1.58, -2.75]} />
      <Shown id="top-hat" position={[-1.3, 1.58, -2.75]} />
      <Shown id="felt-hat" position={[-0.95, 1.58, -2.75]} />
      <Shown id="santa-hat" position={[-1.5, 2.18, -2.75]} />
      <Shown id="earmuffs" position={[-1.05, 2.18, -2.75]} />

      {/* Shoe rack */}
      {[0.18, 0.56].map((y) => (
        <Slab key={y} at={[-1.3, y, -2.7]} size={[1.15, 0.04, 0.45]} />
      ))}
      {[-1.88, -0.72].map((x) => (
        <Slab key={x} at={[x, 0.3, -2.7]} size={[0.05, 0.6, 0.45]} />
      ))}
      <Shown id="ankle-boots" position={[-1.6, 0.2, -2.68]} />
      <Shown id="tall-boots" colour="#4a3526" position={[-1.0, 0.2, -2.68]} />
      <Shown id="sneakers" colour="#2f6fb0" position={[-1.6, 0.58, -2.68]} />
      <Shown id="slides" colour="#d96f9a" position={[-1.0, 0.58, -2.68]} />

      {/* Full-length mirror */}
      <group position={[1.15, 0, -2.75]} rotation={[-0.04, -0.12, 0]}>
        <Slab at={[0, 1.15, 0]} size={[0.95, 2.2, 0.08]} colour="#b98a4e" />
        <mesh position={[0, 1.15, 0.05]}>
          <planeGeometry args={[0.8, 2.04]} />
          <meshStandardMaterial
            color="#cfe3ee"
            metalness={0.35}
            roughness={0.08}
            emissive="#5f7d92"
            emissiveIntensity={0.25}
          />
        </mesh>
        <mesh position={[-0.12, 1.45, 0.06]} rotation={[0, 0, 0.5]}>
          <planeGeometry args={[0.07, 1.1]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.35} />
        </mesh>
      </group>

      {/* Drawers against the left wall */}
      <group position={[-3.55, 0, -0.6]} rotation={[0, Math.PI / 2, 0]}>
        <Slab at={[0, 0.45, 0]} size={[1.3, 0.9, 0.55]} />
        {[0.24, 0.52, 0.78].map((y) => (
          <group key={y}>
            <Slab
              at={[0, y, 0.29]}
              size={[1.18, 0.22, 0.03]}
              colour="#a8733f"
            />
            <Slab at={[0, y, 0.32]} size={[0.2, 0.04, 0.03]} colour="#e8c56a" />
          </group>
        ))}
        <Shown id="backpack" position={[-0.3, 0.9, 0]} turn={Math.PI} />
      </group>
      <pointLight position={[-1.8, 2.4, -1]} color="#ffcf8f" intensity={5} />
      <pointLight position={[1.6, 2.4, 0.8]} color="#ffdcae" intensity={5} />
    </group>
  );
}

/**
 * Frames the character in the part of the screen the panel leaves free, and
 * turns drags into turning the character and wheel or pinch into zoom.
 */
export function WardrobeCamera() {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const canvas = useThree((state) => state.gl.domElement);
  const zoom = useRef(1);
  const target = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const fingers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const scale = (factor: number) =>
      (zoom.current = Math.min(2.2, Math.max(0.75, zoom.current * factor)));
    const down = (event: PointerEvent) =>
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const move = (event: PointerEvent) => {
      const last = fingers.get(event.pointerId);
      if (!last) return;
      const before = spread();
      const dx = event.clientX - last.x;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size > 1) {
        if (before) scale(spread() / before);
      } else
        appearanceStore.set((state) => ({ turn: state.turn + dx * 0.012 }));
    };
    const up = (event: PointerEvent) => void fingers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      scale(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    };
    const touchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      canvas.style.touchAction = touchAction;
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      camera.clearViewOffset();
    };
  }, [camera, canvas]);

  useFrame(() => {
    const { width, height } = size;
    // Matches the panel: a side column on wide screens, a sheet on narrow ones.
    const narrow = width <= 760;
    const free = narrow
      ? { x: 0, y: 60, w: width, h: height * 0.5 - 60 }
      : { x: 0, y: 40, w: width - Math.min(440, width * 0.45), h: height - 80 };
    const frame = (1.95 / zoom.current) * (height / free.h);
    const distance = frame / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // Zooming in heads for the face.
    target.set(0, 0.92 + (zoom.current - 1) * 0.45, 0);
    camera.position.set(0, target.y + distance * 0.16, distance);
    camera.lookAt(target);
    camera.setViewOffset(
      width,
      height,
      width / 2 - (free.x + free.w / 2),
      height / 2 - (free.y + free.h / 2),
      width,
      height,
    );
  });
  return null;
}
