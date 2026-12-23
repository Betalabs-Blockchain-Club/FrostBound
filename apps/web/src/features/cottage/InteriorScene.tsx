/**
 * The inside of the cottage: a living room and a bedroom joined by a doorway,
 * with the player walking about in it. Seen as a doll's house, front open.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { Vector3, type Group } from "three";
import { COTTAGE_MANIFEST } from "@frostbound/contracts";
import { externalAssetUrl } from "../../shared/assetUrls.js";
import { bedFrame, type BedFrame } from "../avatar/bed.js";
import { PlayerAvatar, type AvatarAction } from "../avatar/PlayerAvatar.js";
import { appearanceStore, goToBed, wakeUp } from "../avatar/store.js";
import { useStore } from "../pastimes/store.js";
import { CottageItem } from "./CottageItem.js";
import { cottageStore, itemAt } from "./store.js";
import { route, type Area, type Point } from "./walk.js";
import { ObjectMarker } from "./ObjectMarker.js";

const OPEN = "polyfork/open-plan/";
/** Standing beside the bed, where going to sleep starts and ends. */
const BEDSIDE: Point = [9.6, -0.1];
const START: Point = [-2.75, -1.4];
const SPEED = 2;
/** Where the player stands to use the wardrobe. */
const AT_WARDROBE: Point = [9.6, 1.45];
/** How close counts as having approached something. */
const REACH = 1.4;
type Furniture = "bed" | "wardrobe";
const SLOTS = COTTAGE_MANIFEST.anchors.filter((a) => a.scene === "interior");

/** Floor space taken by the fixed furniture. */
const FIXED: Area[] = [
  { x0: -0.95, x1: 0.95, z0: -3, z1: -2.2 }, // fireplace
  { x0: 8.65, x1: 10.55, z0: -2.6, z1: -0.35 }, // bed
  { x0: 4.4, x1: 6, z0: -3, z1: -2.1 }, // desk
  { x0: 7.65, x1: 8.35, z0: -3, z1: -2.2 }, // bedside table
  { x0: 10.1, x1: 11, z0: 0.8, z1: 2.1 }, // wardrobe
];
/** Slots whose furniture stands on the floor and has to be walked round. */
const SOLID =
  /sofa|coffee_table|chair|dining|floor_lamp|indoor_tree|dressing|mirror/;

function footprint(anchorId: string): Area {
  const anchor = SLOTS.find((a) => a.id === anchorId)!;
  const [x, , z] = anchor.modelTransform.position;
  const turned = Math.abs(Math.sin(anchor.modelTransform.rotation[1])) > 0.7;
  const half = anchor.fit[0] * 0.42;
  const deep = Math.min(half, 0.5);
  const [w, d] = turned ? [deep, half] : [half, deep];
  return { x0: x - w, x1: x + w, z0: z - d, z1: z + d };
}

function Box({
  at,
  size,
  colour,
  glow = 0,
}: {
  at: [number, number, number];
  size: [number, number, number];
  colour: string;
  glow?: number;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={colour}
        emissive={glow ? colour : "#000000"}
        emissiveIntensity={glow}
        roughness={0.9}
      />
    </mesh>
  );
}

function Fitted({
  file,
  at,
  turn = 0,
  scale = 1,
}: {
  file: string;
  at: [number, number, number];
  turn?: number;
  scale?: number;
}) {
  const { scene } = useGLTF(externalAssetUrl(`${OPEN}${file}.glb`));
  const copy = useMemo(() => scene.clone(true), [scene]);
  return (
    <primitive
      object={copy}
      position={at}
      rotation={[0, turn, 0]}
      scale={scale}
    />
  );
}

/** The parts of the house itself; everything else is the owner's. */
function Shell() {
  const wall = "#d9c7ab";
  return (
    <group>
      <Box at={[0, -0.05, 0]} size={[8, 0.1, 6]} colour="#a8733f" />
      <Box at={[7.5, -0.05, 0]} size={[7, 0.1, 6]} colour="#b98a5a" />
      {Array.from({ length: 29 }, (_, i) => (
        <Box
          key={i}
          at={[-3.75 + i * 0.5, 0.001, 0]}
          size={[0.015, 0.002, 6]}
          colour="#7b4f2a"
        />
      ))}
      <Box at={[0, 1.4, -3.05]} size={[8, 2.8, 0.1]} colour={wall} />
      <Box at={[7.5, 1.4, -3.05]} size={[7, 2.8, 0.1]} colour="#b9c4d6" />
      <Box at={[-4.05, 1.4, 0]} size={[0.1, 2.8, 6]} colour={wall} />
      <Box at={[11.05, 1.4, 0]} size={[0.1, 2.8, 6]} colour="#b9c4d6" />
      {/* The wall between the rooms is kept low so both can be seen. */}
      <Box at={[4, 0.55, -1.45]} size={[0.14, 1.1, 3.1]} colour={wall} />
      <Box at={[4, 0.55, 2.3]} size={[0.14, 1.1, 1.4]} colour={wall} />
      {[0.1, 1.6].map((z) => (
        <Box
          key={z}
          at={[4, 1.1, z]}
          size={[0.18, 2.2, 0.14]}
          colour="#6a4527"
        />
      ))}
      <Box at={[4, 2.25, 0.85]} size={[0.18, 0.14, 1.64]} colour="#6a4527" />
      {/* Fireplace */}
      <Box at={[0, 0.55, -2.75]} size={[1.7, 1.1, 0.5]} colour="#8d5a4a" />
      <Box at={[0, 0.4, -2.48]} size={[0.85, 0.65, 0.06]} colour="#1f1512" />
      <Box
        at={[0, 0.22, -2.45]}
        size={[0.5, 0.2, 0.05]}
        colour="#ff9a3c"
        glow={1.2}
      />
      <Box at={[0, 1.15, -2.7]} size={[1.95, 0.12, 0.62]} colour="#e8dcc4" />
      <Box at={[0, 2, -2.9]} size={[0.9, 1.6, 0.25]} colour="#8d5a4a" />
      <pointLight position={[0, 0.7, -2]} color="#ff9a4a" intensity={4} />
      {/* Shelf boards */}
      {[1.08, 1.71].map((y) => (
        <Box
          key={y}
          at={[-3.82, y, -1.5]}
          size={[0.35, 0.06, 1]}
          colour="#7b5230"
        />
      ))}
      {/* Bedside table */}
      <Box at={[8, 0.31, -2.6]} size={[0.62, 0.62, 0.55]} colour="#8a5a36" />
      <Box at={[8, 0.42, -2.31]} size={[0.18, 0.04, 0.02]} colour="#e8c56a" />
    </group>
  );
}

export default function InteriorScene({
  onExit,
  onWardrobe,
}: {
  onExit: () => void;
  onWardrobe: (() => void) | null;
}) {
  const view = useStore(cottageStore);
  const { bed } = useStore(appearanceStore);
  const avatar = useRef<Group>(null);
  const at = useRef<Point>(START);
  const path = useRef<Point[]>([]);
  const phase = useRef({ bed, time: 0 });
  // Leaving the house always leaves the player standing.
  useEffect(() => () => appearanceStore.set({ bed: "up" }), []);
  const [action, setAction] = useState<AvatarAction>("idle");
  const [near, setNear] = useState<Furniture | null>(null);
  const [picked, setPicked] = useState<Furniture | null>(null);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const look = useMemo(() => new Vector3(START[0], 0.8, -0.3), []);

  const blocked = useMemo(
    () => [
      ...FIXED,
      ...SLOTS.filter(
        (a) => SOLID.test(a.id) && itemAt(view, a.id) !== null,
      ).map((a) => footprint(a.id)),
    ],
    [view],
  );
  const walkTo = (to: Point) => {
    if (appearanceStore.get().bed === "up")
      path.current = route(at.current, to, blocked);
  };
  const floor = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    setPicked(null);
    walkTo([event.point.x, event.point.z]);
  };
  // Tapping furniture walks up to it; its marker then does the thing.
  const select = (which: Furniture, to: Point) => () => {
    setPicked(which);
    walkTo(to);
  };
  const tap = (run: () => void) => (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    run();
  };

  useFrame((_, delta) => {
    const group = avatar.current;
    if (!group) return;
    const dt = Math.min(delta, 0.1);
    let next: AvatarAction = "idle";
    if (phase.current.bed !== bed) {
      // Lying down and falling asleep share one clock.
      if (bed !== "asleep") phase.current.time = 0;
      phase.current.bed = bed;
      if (bed === "going") path.current = route(at.current, BEDSIDE, blocked);
    }
    const target = path.current[0];
    if (target) {
      const dx = target[0] - at.current[0];
      const dz = target[1] - at.current[1];
      const left = Math.hypot(dx, dz);
      const step = SPEED * dt;
      if (left <= step) {
        at.current = target;
        path.current.shift();
      } else
        at.current = [
          at.current[0] + (dx / left) * step,
          at.current[1] + (dz / left) * step,
        ];
      if (left > 0.001) group.rotation.y = Math.atan2(dx, dz);
      next = "walk";
    } else if (bed !== "up") {
      phase.current.time += dt;
      // Offset so the walk part of the timeline, already done here, is skipped.
      const frame: BedFrame = bedFrame(
        bed,
        phase.current.time + (bed === "going" ? 2.2 : 0),
      );
      at.current = BEDSIDE;
      group.rotation.y = 0;
      next = frame.action === "walk" ? "idle" : frame.action;
      // Up again once the getting-up part is over.
      if (bed === "waking" && frame.action !== "wake")
        appearanceStore.set({ bed: "up" });
      else if (frame.phase === "asleep" && bed === "going")
        appearanceStore.set({ bed: "asleep" });
    }
    group.position.set(at.current[0], 0, at.current[1]);
    if (next !== action) setAction(next);
    const within = ([x, z]: Point) =>
      Math.hypot(at.current[0] - x, at.current[1] - z);
    const bedAway = within(BEDSIDE);
    const wardrobeAway = within(AT_WARDROBE);
    const close =
      Math.min(bedAway, wardrobeAway) > REACH
        ? null
        : bedAway < wardrobeAway
          ? "bed"
          : "wardrobe";
    if (close !== near) setNear(close);

    const narrow = size.width < size.height;
    // While decorating, look at the place being decorated.
    const chosen = view.decorating && SLOTS.find((a) => a.id === view.slot);
    const focus = Math.min(
      8.6,
      Math.max(-1, chosen ? chosen.modelTransform.position[0] : at.current[0]),
    );
    const goal = new Vector3(focus, narrow ? 10 : 6, narrow ? 11 : 7.4);
    const ease = 1 - Math.exp(-4 * dt);
    camera.position.lerp(goal, ease);
    look.lerp(goal.set(focus, 0.7, -0.5), ease);
    camera.lookAt(look);
  });

  // A visitor neither sleeps nor changes here; decorating has its own marks.
  const usable = !view.owner && !view.decorating;

  return (
    <group name="cottage-interior">
      <color attach="background" args={["#171226"]} />
      <hemisphereLight args={["#fff3dc", "#5a4636", 1.1]} />
      <directionalLight
        castShadow
        position={[5, 9, 7]}
        intensity={1.1}
        color="#ffe2b8"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-10}
        shadow-camera-right={14}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-bias={-0.0004}
      />
      <pointLight position={[7.6, 2.4, -0.6]} color="#ffd9a0" intensity={6} />
      <group onClick={floor}>
        <Shell />
      </group>
      {/* Front door: the way back outside. */}
      <group name="interior-door" onClick={tap(onExit)}>
        <Box
          at={[-2.9, 1.1, -2.98]}
          size={[1.12, 2.24, 0.06]}
          colour="#6a4527"
        />
        <Fitted file="interior-door-leaf-a02f28" at={[-2.9, 0, -2.92]} />
      </group>
      <group name="bed" onClick={tap(select("bed", BEDSIDE))}>
        <Fitted file="bed-6e10e8" at={[9.6, 0, -1.5]} />
      </group>
      <Fitted file="office-desk-021eb3" at={[5.2, 0, -2.55]} />
      {/* Wardrobe: opens the dressing room. */}
      <group
        name="wardrobe"
        position={[10.55, 0, 1.45]}
        rotation={[0, -Math.PI / 2, 0]}
        onClick={tap(select("wardrobe", AT_WARDROBE))}
      >
        <Box at={[0, 1.05, 0]} size={[1.3, 2.1, 0.55]} colour="#8a5a36" />
        {[-0.32, 0.32].map((x) => (
          <Box
            key={x}
            at={[x, 1.05, 0.29]}
            size={[0.6, 1.9, 0.03]}
            colour="#a8733f"
          />
        ))}
        {[-0.07, 0.07].map((x) => (
          <Box
            key={x}
            at={[x, 1.05, 0.33]}
            size={[0.04, 0.22, 0.04]}
            colour="#e8c56a"
          />
        ))}
      </group>
      {usable && (
        <ObjectMarker
          position={[9.6, 1.35, -1.3]}
          label={
            bed === "asleep"
              ? "Wake up"
              : bed === "going"
                ? "Getting into bed…"
                : bed === "waking"
                  ? "Getting up…"
                  : "Take a nap"
          }
          shown={bed !== "up" || picked === "bed" || near === "bed"}
          disabled={bed === "going" || bed === "waking"}
          onUse={bed === "asleep" ? wakeUp : goToBed}
        />
      )}
      {usable && onWardrobe && (
        <ObjectMarker
          position={[9.9, 2.3, 1.45]}
          label="Change appearance"
          shown={picked === "wardrobe" || near === "wardrobe"}
          onUse={onWardrobe}
        />
      )}
      {SLOTS.map((anchor) => {
        const itemId = itemAt(view, anchor.id);
        return itemId ? (
          <CottageItem key={anchor.id} itemId={itemId} anchor={anchor} />
        ) : null;
      })}
      <group ref={avatar} position={[START[0], 0, START[1]]}>
        <PlayerAvatar action={action} />
      </group>
    </group>
  );
}
