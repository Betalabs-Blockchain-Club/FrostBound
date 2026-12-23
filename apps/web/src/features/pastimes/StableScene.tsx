import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AnimationMixer,
  Quaternion,
  Vector3,
  type Group,
  type Object3D,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { findPart } from "../village3d/npc/poses.js";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import { createPoseKeeper } from "./pose.js";
import {
  CHECKS,
  DEER,
  FOODS,
  GEAR,
  TIDY,
  type Accessory,
  type DeerId,
  type Food,
  type Job,
} from "./stable.js";
import { loadPreference, useStore, type Store } from "./store.js";

export interface StableState {
  deer: DeerId;
  job: Job;
  paused: boolean;
  worn: Partial<Record<DeerId, Accessory[]>>;
  /** What is being eaten or enjoyed, restarted by bumping `beat`. */
  act: { kind: "eat" | "pet"; food?: Food; deer: DeerId; beat: number } | null;
  brushed: Partial<Record<DeerId, number>>;
  tidied: number[];
  checked: number[];
  gear: number | null;
  fitted: number[];
}

export const stableState = (): StableState => ({
  deer: "dancer",
  job: "feed",
  paused: false,
  worn: loadPreference("stable.accessories", {}),
  act: null,
  brushed: {},
  tidied: [],
  checked: [],
  gear: null,
  fitted: [],
});

export const brush = (store: Store<StableState>, amount: number) => {
  const { deer, brushed } = store.get();
  store.set({
    brushed: {
      ...brushed,
      [deer]: Math.min(100, (brushed[deer] ?? 0) + amount),
    },
  });
};

const ROW = 4.6;
/** The yard is a deck: the snow in front of the stable rises to about this. */
const YARD = 0.65;
const noSubscription = () => () => {};
const axis = new Vector3();
const turn = new Quaternion();
const parent = new Quaternion();
const view = new Vector3();

function nod(body: Object3D, bone: Object3D | undefined, angle: number) {
  if (!bone?.parent) return;
  body.getWorldQuaternion(turn);
  axis.set(1, 0, 0).applyQuaternion(turn);
  bone.parent.getWorldQuaternion(parent).invert();
  axis.applyQuaternion(parent).normalize();
  bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
}

/** One of the kit's reindeer, idling, that can lower its head or be dressed. */
export function Reindeer({
  x,
  z = ROW,
  store,
  id,
}: {
  x: number;
  z?: number;
  store?: Store<StableState>;
  id: DeerId;
}) {
  const { scene, animations } = useGLTF(polyforkAssetUrl("reindeer.glb"));
  const rig = useMemo(() => {
    const model = clone(scene);
    model.traverse((part) => (part.frustumCulled = false));
    const mixer = new AnimationMixer(model);
    const idle = animations.find((clip) => clip.name === "Idle");
    if (idle) mixer.clipAction(idle).play().time = Math.abs(x) * 0.7;
    const neck = findPart(model, "Neck");
    const head = findPart(model, "Head");
    const pose = createPoseKeeper([neck, head]);
    return { model, mixer, neck, head, pose };
  }, [animations, scene, x]);
  useEffect(() => () => void rig.mixer.stopAllAction(), [rig]);

  const body = useRef<Group>(null);
  const atNeck = useRef<Group>(null);
  const atHead = useRef<Group>(null);
  const hearts = useRef<Group>(null);
  const since = useRef({ beat: 0, time: 9 });

  useFrame((_, delta) => {
    const group = body.current;
    if (!group || store?.get().paused) return;
    const act = store?.get().act;
    if (act && act.deer === id && act.beat !== since.current.beat)
      since.current = { beat: act.beat, time: 0 };
    since.current.time += delta;
    const t = since.current.time;
    const acting = act?.deer === id && t < 2.6;
    rig.pose.restore();
    rig.mixer.update(delta);
    rig.pose.remember();
    group.updateMatrixWorld(true);
    if (acting && act.kind === "eat") {
      const down = Math.sin(Math.min(1, t / 2.6) * Math.PI);
      nod(group, rig.neck, down * 0.7);
      nod(group, rig.head, down * 0.25 + Math.sin(t * 14) * 0.08);
    } else if (acting) nod(group, rig.head, Math.sin(t * 7) * 0.28);
    group.position.y =
      acting && act.kind === "pet" ? Math.abs(Math.sin(t * 6)) * 0.14 : 0;
    // Accessories ride on the bones.
    group.updateMatrixWorld(true);
    for (const [holder, bone] of [
      [atNeck.current, rig.neck],
      [atHead.current, rig.head],
    ] as const)
      if (holder && bone)
        group.worldToLocal(bone.getWorldPosition(holder.position));
    if (hearts.current) {
      hearts.current.visible = acting && act.kind === "pet";
      hearts.current.position.y = 2.1 + t * 0.4;
    }
  });

  const worn =
    useSyncExternalStore(
      store?.subscribe ?? noSubscription,
      () => store?.get().worn[id],
      () => store?.get().worn[id],
    ) ?? [];
  return (
    <group position={[x, 0, z]} name={`reindeer-${id}`}>
      <group ref={body}>
        <primitive object={rig.model} />
        <group ref={atNeck}>
          {worn.includes("scarf") && (
            <mesh rotation={[1.1, 0, 0]}>
              <torusGeometry args={[0.2, 0.07, 8, 24]} />
              <meshStandardMaterial color="#c8393f" />
            </mesh>
          )}
          {worn.includes("bell") && (
            <mesh position={[0, -0.22, 0.2]}>
              <icosahedronGeometry args={[0.09, 1]} />
              <meshStandardMaterial
                color="#f0c75e"
                metalness={0.6}
                roughness={0.3}
              />
            </mesh>
          )}
        </group>
        <group ref={atHead}>
          {worn.includes("nose") && (
            <mesh position={[0, 0.02, 0.4]}>
              <icosahedronGeometry args={[0.08, 1]} />
              <meshBasicMaterial color="#ff2f2f" />
            </mesh>
          )}
          {worn.includes("wreath") && (
            <mesh position={[0, 0.32, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.2, 0.05, 8, 24]} />
              <meshStandardMaterial color="#2f8f4e" />
            </mesh>
          )}
        </group>
      </group>
      <group ref={hearts} visible={false}>
        {[-0.35, 0.05, 0.4].map((hx, i) => (
          <mesh key={hx} position={[hx, i * 0.15, 0.4]}>
            <icosahedronGeometry args={[0.09, 0]} />
            <meshBasicMaterial color="#ff6f8f" />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Marker({
  at,
  colour,
  onTap,
  size = 0.16,
}: {
  at: [number, number, number];
  colour: string;
  onTap: () => void;
  size?: number;
}) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      position={at}
      scale={hover ? 1.3 : 1}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        event.stopPropagation();
        onTap();
      }}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => setHover(false)}
    >
      <icosahedronGeometry args={[size, 1]} />
      <meshBasicMaterial color={colour} />
    </mesh>
  );
}

export const TIDY_SPOTS: [number, number, number][] = [
  [-4.6, 0.15, 5.8],
  [-1.8, 0.15, 6.2],
  [0.9, 0.15, 5.7],
  [2.4, 0.15, 6.3],
  [4.6, 0.15, 5.6],
];
export const SLEIGH_AT: [number, number, number] = [6.6, 0, 5];

export function StableScene({ store }: { store: Store<StableState> }) {
  const state = useStore(store);
  const sleigh = useGLTF(polyforkAssetUrl("santas-sleigh.glb"));
  const sleighModel = useMemo(() => sleigh.scene.clone(true), [sleigh.scene]);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const chosen = DEER.find((d) => d.id === state.deer)!;
  const food = useRef<Group>(null);
  const eaten = useRef({ beat: 0, time: 9 });

  // Rubbing over the reindeer brushes it.
  useEffect(() => {
    if (state.job !== "groom" || state.paused) return;
    let last: number | null = null;
    const move = (event: PointerEvent) => {
      if (event.buttons && last !== null)
        brush(store, Math.min(3, Math.abs(event.clientX - last) / 12));
      last = event.buttons ? event.clientX : null;
    };
    const canvas = gl.domElement;
    canvas.addEventListener("pointermove", move);
    return () => canvas.removeEventListener("pointermove", move);
  }, [gl, state.job, state.paused, store]);

  useFrame((_, delta) => {
    const portrait = size.width < size.height;
    const { job } = store.get();
    const focus =
      job === "tidy" ? 0 : job === "sleigh" ? SLEIGH_AT[0] - 0.6 : chosen.x;
    const far = job === "tidy" ? (portrait ? 17 : 9) : portrait ? 9 : 5.5;
    camera.position.lerp(
      view.set(focus, YARD + 2 + far * 0.5, ROW + far),
      Math.min(1, delta * 3),
    );
    camera.lookAt(focus, YARD + (portrait ? 0.2 : 0.8), ROW);

    const act = store.get().act;
    if (act?.kind === "eat" && act.beat !== eaten.current.beat)
      eaten.current = { beat: act.beat, time: 0 };
    eaten.current.time += delta;
    if (food.current) {
      const left = 1 - eaten.current.time / 2.4;
      food.current.visible = act?.kind === "eat" && left > 0;
      food.current.scale.setScalar(Math.max(0.01, left));
    }
  });

  const brushed = state.brushed[state.deer] ?? 0;
  return (
    <group name="stable-activity" position={[0, YARD, 0]}>
      <mesh position={[1, -0.4, 5.5]} receiveShadow>
        <boxGeometry args={[14.5, 0.8, 3.4]} />
        <meshStandardMaterial color="#a98a63" />
      </mesh>
      {DEER.map((deer) => (
        <group
          key={deer.id}
          onClick={(event) => {
            event.stopPropagation();
            const { job, act } = store.get();
            store.set({
              deer: deer.id,
              ...(job === "pet"
                ? {
                    act: {
                      kind: "pet",
                      deer: deer.id,
                      beat: (act?.beat ?? 0) + 1,
                    },
                  }
                : {}),
            });
          }}
        >
          <Reindeer id={deer.id} x={deer.x} store={store} />
          {/* A generous invisible target for small screens. */}
          <mesh position={[deer.x, 1, ROW]} visible={false}>
            <boxGeometry args={[1.4, 2.2, 2]} />
          </mesh>
        </group>
      ))}
      <mesh
        position={[chosen.x, 0.04, ROW]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={state.job !== "tidy" && state.job !== "sleigh"}
      >
        <ringGeometry args={[1.1, 1.28, 32]} />
        <meshBasicMaterial color="#ffc53d" />
      </mesh>
      <group ref={food} position={[chosen.x, 0.6, ROW + 1.25]} visible={false}>
        {[-0.14, 0, 0.14].map((x) => (
          <mesh key={x} position={[x, Math.abs(x) * 0.3, 0]}>
            <icosahedronGeometry args={[0.13, 0]} />
            <meshStandardMaterial
              color={FOODS[state.act?.food ?? "oats"].colour}
              flatShading
            />
          </mesh>
        ))}
      </group>
      {/* Snow in the coat, which brushing clears. */}
      {state.job === "groom" &&
        Array.from({ length: Math.ceil((100 - brushed) / 8) }, (_, i) => (
          <mesh
            key={i}
            position={[
              chosen.x + Math.sin(i * 2.3) * 0.35,
              0.8 + ((i * 0.37) % 0.6),
              ROW + 0.45 - ((i * 0.29) % 0.9),
            ]}
          >
            <icosahedronGeometry args={[0.06, 0]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        ))}
      {TIDY.map((name, i) =>
        state.tidied.includes(i) ? null : (
          <group key={name} position={TIDY_SPOTS[i]!}>
            <mesh rotation={[0, i, 0]} castShadow>
              {name === "Straw bale" ? (
                <boxGeometry args={[0.7, 0.35, 0.4]} />
              ) : (
                <coneGeometry args={[0.38, 0.25, 7]} />
              )}
              <meshStandardMaterial
                color={
                  ["#d9b45c", "#5b3d24", "#e3c27a", "#8a6b4a", "#d9a94a"][i]!
                }
                flatShading
              />
            </mesh>
            {state.job === "tidy" && (
              <Marker
                at={[0, 0.5, 0]}
                colour="#ffc53d"
                onTap={() => store.set({ tidied: [...store.get().tidied, i] })}
              />
            )}
          </group>
        ),
      )}
      {state.job === "inspect" &&
        CHECKS.map((name, i) => (
          <Marker
            key={name}
            at={[
              chosen.x + [-0.05, 0.1, -0.45, 0.45][i]!,
              [1.35, 0.95, 1.05, 1.05][i]!,
              ROW + 0.75,
            ]}
            colour={state.checked.includes(i) ? "#46d17f" : "#ff5a4f"}
            size={0.11}
            onTap={() =>
              store.set({ checked: [...new Set([...store.get().checked, i])] })
            }
          />
        ))}
      <primitive object={sleighModel} position={SLEIGH_AT} scale={0.6} />
      {GEAR.map((piece, i) => {
        const at: [number, number, number] = [
          SLEIGH_AT[0] - 2 + i * 0.55,
          0.5 + (i % 2) * 0.55,
          SLEIGH_AT[2] + 1.3,
        ];
        return state.fitted.includes(i) ? (
          <mesh key={piece} position={at} rotation={[0.4, i, 0]}>
            {i === 3 ? (
              <icosahedronGeometry args={[0.2, 1]} />
            ) : (
              <torusGeometry args={[0.2, 0.05 + i * 0.012, 8, 20]} />
            )}
            <meshStandardMaterial
              color={["#8a5a34", "#5d3a22", "#c8393f", "#f0c75e"][i]!}
            />
          </mesh>
        ) : state.job === "sleigh" ? (
          <group key={piece}>
            <Marker
              at={at}
              colour={state.gear === i ? "#ffc53d" : "#7fb8e8"}
              onTap={() => {
                const now = store.get();
                if (now.gear === i)
                  store.set({ fitted: [...now.fitted, i], gear: null });
              }}
            />
          </group>
        ) : null;
      })}
    </group>
  );
}
