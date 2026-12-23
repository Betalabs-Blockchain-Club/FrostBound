import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AnimationMixer,
  MeshStandardMaterial,
  Vector3,
  type Group,
  type Mesh,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { polyforkAssetUrl } from "../../village3d/focusedEnvironments.js";
import { useStore, type Store } from "../store.js";
import {
  CHOCOLATES,
  FLAVOURS,
  MILKS,
  MUGS,
  drinkColour,
  lerpColour,
} from "./recipes.js";
import {
  act,
  lookOf,
  recipeOf,
  tick,
  type Look,
  type SimState,
} from "./sim.js";

/** The counter stands in front of the cocoa stand. */
export const AT: [number, number, number] = [0, 1.05, 3.9];
const STOVE_X = 0.78;
// Positions are local to the counter group: y -0.02 is the counter top.
const PAN_AT = {
  counter: [-0.05, -0.02, 0.18],
  stove: [STOVE_X, 0.12, 0.05],
  pour: [-0.2, 0.5, 0.14],
  away: [1.7, -0.02, 0.5],
} as const;
const MUG_AT = {
  centre: { x: 0, z: 0.22, s: 0.95 },
  side: { x: -0.74, z: 0.14, s: 0.62 },
};

const materials = new Map<string, MeshStandardMaterial>();
/** One shared material per colour, so the scene stays light. */
function mat(colour: string, extra?: Partial<MeshStandardMaterial>) {
  const key = colour + (extra ? JSON.stringify(extra) : "");
  let m = materials.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ color: colour, flatShading: true });
    if (extra) Object.assign(m, extra);
    materials.set(key, m);
  }
  return m;
}

function Ball({
  at,
  r,
  colour,
}: {
  at: [number, number, number];
  r: number;
  colour: string;
}) {
  return (
    <mesh position={at} material={mat(colour)}>
      <icosahedronGeometry args={[r, 1]} />
    </mesh>
  );
}

/* ------------------------------------------------------------ containers */

/** A jar, carton or bottle; the one that matters glows and can be tapped. */
function Container(props: {
  at: [number, number, number];
  colour: string;
  lid: string;
  shape?: "jar" | "carton" | "bottle";
  glow?: boolean;
  id: string;
  onPress?: () => void;
}) {
  const { shape = "jar" } = props;
  const group = useRef<Group>(null);
  useFrame((state) => {
    if (group.current && props.glow)
      group.current.position.y =
        props.at[1] + Math.sin(state.clock.elapsedTime * 4) * 0.025;
  });
  return (
    <group
      ref={group}
      position={props.at}
      name={`cocoa-container-${props.id}`}
      onPointerDown={(e) => {
        if (!props.onPress) return;
        e.stopPropagation();
        props.onPress();
      }}
      onPointerOver={() => {
        if (props.onPress) document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      {shape === "carton" ? (
        <mesh position={[0, 0.17, 0]} material={mat(props.colour)}>
          <boxGeometry args={[0.2, 0.34, 0.16]} />
        </mesh>
      ) : shape === "bottle" ? (
        <>
          <mesh position={[0, 0.12, 0]} material={mat(props.colour)}>
            <cylinderGeometry args={[0.06, 0.07, 0.24, 10]} />
          </mesh>
          <mesh position={[0, 0.3, 0]} material={mat(props.colour)}>
            <cylinderGeometry args={[0.025, 0.045, 0.12, 8]} />
          </mesh>
        </>
      ) : (
        <mesh position={[0, 0.11, 0]} material={mat(props.colour)}>
          <cylinderGeometry args={[0.11, 0.11, 0.22, 12]} />
        </mesh>
      )}
      <mesh
        position={[
          0,
          shape === "carton" ? 0.36 : shape === "bottle" ? 0.37 : 0.24,
          0,
        ]}
        material={mat(props.lid)}
      >
        <cylinderGeometry args={[0.055, 0.075, 0.05, 10]} />
      </mesh>
      <mesh
        position={[
          0,
          shape === "carton" ? 0.17 : 0.11,
          shape === "carton" ? 0.082 : 0.111,
        ]}
        material={mat("#fff7e0")}
      >
        <planeGeometry args={[0.1, 0.09]} />
      </mesh>
      {props.glow && (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.15, 0.2, 20]} />
          <meshBasicMaterial color="#ffd36a" />
        </mesh>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------- pan */

function Saucepan({ state, look }: { state: SimState; look: Look }) {
  const recipe = recipeOf(state);
  const liquid = useRef<Mesh>(null);
  const powder = useRef<Mesh>(null);
  const liquidMat = useMemo(
    () => new MeshStandardMaterial({ flatShading: true }),
    [],
  );
  const H = 0.34;
  useFrame(() => {
    const mesh = liquid.current;
    if (!mesh) return;
    mesh.scale.y = Math.max(look.milk, 0.001);
    mesh.position.y = 0.04 + (mesh.scale.y * H * 0.92) / 2;
    mesh.visible = look.milk > 0.02;
    const done = drinkColour(recipe);
    liquidMat.color.set(
      lerpColour(
        MILKS[recipe.milk].colour,
        done,
        look.drop >= 1 ? look.mix : look.drop * 0.15,
      ),
    );
    const p = powder.current;
    if (p) {
      p.visible = look.drop >= 1 && look.mix < 0.95 && look.milk > 0.1;
      p.position.y = 0.04 + look.milk * H * 0.92 + 0.004;
      p.scale.setScalar(
        Math.max(0.05, (0.45 + recipe.scoops * 0.14) * (1 - look.mix)),
      );
    }
  });
  return (
    <group>
      <mesh
        position={[0, 0.04 + H / 2, 0]}
        material={mat("#9aa3ad", { metalness: 0.5, roughness: 0.4 })}
      >
        <cylinderGeometry args={[0.2, 0.17, H, 18, 1, true]} />
      </mesh>
      <mesh position={[0, 0.03, 0]} material={mat("#7d868f")}>
        <cylinderGeometry args={[0.17, 0.17, 0.04, 18]} />
      </mesh>
      <mesh
        position={[0.34, 0.27, 0]}
        rotation={[0, 0, 0.08]}
        material={mat("#3a2a20")}
      >
        <boxGeometry args={[0.28, 0.035, 0.05]} />
      </mesh>
      <mesh ref={liquid} scale={[1, 0.001, 1]} material={liquidMat}>
        <cylinderGeometry args={[0.185, 0.168, H * 0.92, 18]} />
      </mesh>
      <mesh
        ref={powder}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
        material={mat(CHOCOLATES[recipe.chocolate].colour)}
      >
        <circleGeometry args={[0.14, 12]} />
      </mesh>
    </group>
  );
}

/** Scoops, sugar and flavouring falling into the pan, one after another. */
function Drops({
  state,
  look,
  pan,
}: {
  state: SimState;
  look: Look;
  pan: React.RefObject<Group | null>;
}) {
  const recipe = recipeOf(state);
  const items = useMemo(() => {
    const list: Array<{ colour: string; r: number }> = [];
    for (let i = 0; i < recipe.scoops; i++)
      list.push({ colour: CHOCOLATES[recipe.chocolate].colour, r: 0.055 });
    if (recipe.sugar) list.push({ colour: "#ffffff", r: 0.04 });
    if (recipe.flavour)
      list.push({ colour: FLAVOURS[recipe.flavour].colour, r: 0.04 });
    return list;
  }, [recipe]);
  const group = useRef<Group>(null);
  useFrame(() => {
    const g = group.current;
    const p = pan.current;
    if (!g || !p) return;
    g.visible = state.phase === "dropping";
    g.position.copy(p.position);
    g.children.forEach((child, i) => {
      const local = Math.min(1, Math.max(0, look.drop * items.length - i));
      child.visible = local > 0 && local < 1;
      child.position.set(
        Math.cos(i * 2.1) * 0.07,
        0.75 - local * 0.5,
        Math.sin(i * 2.1) * 0.07,
      );
    });
  });
  return (
    <group ref={group} visible={false}>
      {items.map((item, i) => (
        <Ball key={i} at={[0, 0.7, 0]} r={item.r} colour={item.colour} />
      ))}
    </group>
  );
}

function Spoon({ active }: { active: boolean }) {
  const g = useRef<Group>(null);
  useFrame((state) => {
    const spoon = g.current;
    if (!spoon) return;
    spoon.visible = active;
    const a = state.clock.elapsedTime * 9;
    spoon.position.set(Math.cos(a) * 0.09, 0.2, Math.sin(a) * 0.09);
    spoon.rotation.set(Math.sin(a) * 0.25, 0, -0.3 + Math.cos(a) * 0.25);
  });
  return (
    <group ref={g} visible={false}>
      <mesh position={[0, 0.2, 0]} material={mat("#c89a5a")}>
        <cylinderGeometry args={[0.014, 0.014, 0.52, 6]} />
      </mesh>
      <mesh position={[0, -0.04, 0]} material={mat("#c89a5a")}>
        <sphereGeometry args={[0.04, 8, 6]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------- mug */

function MugModel({ state, look }: { state: SimState; look: Look }) {
  const recipe = recipeOf(state);
  const mug = MUGS[recipe.mug];
  const { radius: r, height: h } = mug;
  const liquid = useRef<Mesh>(null);
  const toppingGroup = useRef<Group>(null);
  const liquidMat = useMemo(
    () => new MeshStandardMaterial({ flatShading: true }),
    [],
  );
  const colour = drinkColour(recipe);
  const top = h * 0.94 * 0.88 + 0.03;
  useFrame(() => {
    const m = liquid.current;
    if (m) {
      m.scale.y = Math.max(look.mug, 0.001);
      m.position.y = 0.03 + (m.scale.y * h * 0.94) / 2;
      m.visible = look.mug > 0.02;
      liquidMat.color.set(colour);
    }
    const t = toppingGroup.current;
    if (t) {
      // The topping drops in with a little bounce.
      const p = look.topping;
      const bounce = p < 1 ? 1 + Math.sin(p * Math.PI) * 0.18 : 1;
      t.visible = p > 0.02;
      t.scale.setScalar(Math.max(0.01, p) * bounce);
      t.position.y = top;
    }
  });
  const topping = state.topping;
  const cream = topping === "cream";
  return (
    <group name="cocoa-mug">
      <mesh position={[0, h / 2, 0]}>
        <cylinderGeometry args={[r, r * 0.82, h, 20, 1, true]} />
        <meshStandardMaterial
          color={mug.colour}
          side={2}
          flatShading
          transparent={recipe.mug === "tall"}
          opacity={recipe.mug === "tall" ? 0.5 : 1}
        />
      </mesh>
      <mesh position={[0, 0.02, 0]} material={mat(mug.colour)}>
        <cylinderGeometry args={[r * 0.82, r * 0.82, 0.04, 20]} />
      </mesh>
      {recipe.mug === "mug" && (
        <mesh position={[r + 0.05, h / 2, 0]} material={mat(mug.colour)}>
          <torusGeometry args={[0.12, 0.032, 8, 16]} />
        </mesh>
      )}
      <mesh ref={liquid} scale={[1, 0.001, 1]} material={liquidMat}>
        <cylinderGeometry args={[r * 0.92, r * 0.8, h * 0.94, 20]} />
      </mesh>
      <group ref={toppingGroup} visible={false}>
        {cream &&
          [0.8, 0.55, 0.3].map((s, i) => (
            <Ball
              key={s}
              at={[0, 0.04 + i * 0.08, 0]}
              r={r * s}
              colour="#fffaf0"
            />
          ))}
        {topping === "marshmallows" &&
          [0, 1, 2, 3, 4].map((i) => (
            <mesh
              key={i}
              position={[
                Math.cos(i * 1.26) * r * 0.55,
                0.03,
                Math.sin(i * 1.26) * r * 0.55,
              ]}
              rotation={[i, i * 2, 0]}
              material={mat(i % 2 ? "#ffc9d6" : "#ffffff")}
            >
              <cylinderGeometry args={[0.06, 0.06, 0.08, 10]} />
            </mesh>
          ))}
        {topping === "cinnamon" &&
          Array.from({ length: 12 }, (_, i) => (
            <Ball
              key={i}
              at={[
                Math.cos(i * 2.4) * r * 0.07 * i,
                0.01,
                Math.sin(i * 2.4) * r * 0.07 * i,
              ]}
              r={0.018}
              colour="#a0592a"
            />
          ))}
        {topping === "candycane" && (
          <group position={[r * 0.5, -0.1, 0]} rotation={[0, 0, -0.35]}>
            <mesh material={mat("#d63a3a")} position={[0, 0.2, 0]}>
              <cylinderGeometry args={[0.033, 0.033, 0.55, 8]} />
            </mesh>
            <mesh position={[0.08, 0.47, 0]} material={mat("#ffffff")}>
              <torusGeometry args={[0.08, 0.033, 8, 14, Math.PI]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
}

/* ---------------------------------------------------------------- vendor */

function Vendor({ cheer }: { cheer: boolean }) {
  const { scene, animations } = useGLTF(polyforkAssetUrl("mrs-claus.glb"));
  const model = useMemo(() => clone(scene), [scene]);
  const mixer = useMemo(() => new AnimationMixer(model), [model]);
  const root = useRef<Group>(null);
  useEffect(() => {
    const clip = animations.find((c) => c.name === "Idle");
    if (clip) mixer.clipAction(clip).reset().play();
    return () => void mixer.stopAllAction();
  }, [animations, mixer]);
  useFrame((state, delta) => {
    mixer.update(delta);
    if (root.current)
      root.current.position.y = cheer
        ? Math.abs(Math.sin(state.clock.elapsedTime * 6)) * 0.08
        : 0;
  });
  return (
    <group ref={root} position={[0, 0, AT[2] - 0.95]} name="cocoa-vendor">
      <primitive object={model} scale={1.15} />
    </group>
  );
}

/* ----------------------------------------------------------------- stove */

function Stove({ burner }: { burner: boolean }) {
  const ring = useRef<Mesh>(null);
  useFrame((state) => {
    const m = ring.current?.material as MeshStandardMaterial | undefined;
    if (!m) return;
    const glow = burner
      ? 0.8 + Math.sin(state.clock.elapsedTime * 8) * 0.15
      : 0;
    m.emissive.setRGB(glow * 1.2, glow * 0.35, 0);
    m.color.set(burner ? "#ff7a2f" : "#3a2a20");
  });
  return (
    <group position={[STOVE_X, 0, 0.05]} name="cocoa-stove">
      <mesh position={[0, 0.06, 0]} material={mat("#2c2f36")}>
        <boxGeometry args={[0.62, 0.12, 0.6]} />
      </mesh>
      <mesh ref={ring} position={[0, 0.125, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.1, 0.2, 24]} />
        <meshStandardMaterial color="#3a2a20" />
      </mesh>
    </group>
  );
}

/* ----------------------------------------------------------------- scene */

const view = new Vector3();
const look = new Vector3(0, AT[1], AT[2]);
const lookTarget = new Vector3();

export function CocoaStage({ store }: { store: Store<SimState> }) {
  const state = useStore(store);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const pan = useRef<Group>(null);
  const mugGroup = useRef<Group>(null);
  const steam = useRef<Group>(null);
  const bubbles = useRef<Group>(null);
  const stream = useRef<Mesh>(null);
  const turntable = useRef<Group>(null);
  const portrait = size.width < size.height;
  const recipe = recipeOf(state);
  const l = lookOf(state);
  const { phase } = state;

  useEffect(
    () => () => {
      document.body.style.cursor = "";
    },
    [],
  );

  useFrame((clock, delta) => {
    const now = store.get();
    const next = tick(now, delta);
    if (next !== now) store.set(next);
    const s = store.get();
    const lk = lookOf(s);

    // Camera: in close to the counter, a little nearer for the finished drink.
    const far = (portrait ? 6.6 : 3.9) * (s.phase === "done" ? 0.82 : 1);
    const t = Math.min(1, delta * 3.5);
    view.set(0.12, AT[1] + far * 0.46, AT[2] + far);
    // The controls cover the lower part of the screen, so look low.
    lookTarget.set(0.1, AT[1] + (portrait ? -0.3 : -0.5), AT[2]);
    camera.position.lerp(view, t);
    look.lerp(lookTarget, t);
    camera.lookAt(look);

    // The pan glides to wherever this step needs it, tilting to pour.
    const p = pan.current;
    if (p) {
      const where = PAN_AT[lk.pan];
      p.position.x += (where[0] - p.position.x) * t;
      p.position.y += (where[1] - p.position.y) * t;
      p.position.z += (where[2] - p.position.z) * t;
      const tilt = lk.stream === "drink" ? 0.9 : 0;
      p.rotation.z += (tilt - p.rotation.z) * Math.min(1, delta * 6);
    }
    // The mug moves aside while cooking and comes forward to be shown off.
    const m = mugGroup.current;
    if (m) {
      const at = MUG_AT[lk.mugAt];
      m.position.x += (at.x - m.position.x) * t;
      m.position.z += (at.z - m.position.z) * t;
      m.scale.setScalar(m.scale.x + (at.s - m.scale.x) * t);
    }
    // Steam rises once it is warm; bubbles once it is hot.
    steam.current?.children.forEach((puff, i) => {
      puff.visible = lk.heat > 0.25 && lk.milk > 0.1;
      const rise =
        (clock.clock.elapsedTime * (0.35 + lk.heat * 0.3) + i / 4) % 1;
      puff.position.set(Math.sin(rise * 6 + i) * 0.08, rise * 0.5, 0);
      puff.scale.setScalar(0.4 + rise);
    });
    bubbles.current?.children.forEach((b, i) => {
      b.visible = lk.burner && lk.heat > 0.55;
      const k = (clock.clock.elapsedTime * 1.6 + i * 0.37) % 1;
      b.position.set(
        Math.cos(i * 2.4) * 0.12,
        0.04 + lk.milk * 0.31 + Math.sin(k * Math.PI) * 0.05,
        Math.sin(i * 2.4) * 0.12,
      );
      b.scale.setScalar(0.4 + Math.sin(k * Math.PI) * 0.9);
    });
    // The stream: milk from the carton, then cocoa from the pan to the mug.
    const st = stream.current;
    if (st) {
      st.visible = lk.stream !== null;
      if (lk.stream === "milk") st.position.set(-0.05, 0.42, 0.18);
      else st.position.set(-0.45, 0.28, 0.14);
    }
    if (turntable.current)
      turntable.current.rotation.y =
        s.phase === "done" ? clock.clock.elapsedTime * 0.7 : 0;
  });

  const tapMilk = phase === "milk";
  const tapChocolate = phase === "chocolate";
  const doTap = () => store.set((x) => act(x));
  const colour = drinkColour(recipe);
  return (
    <group name="cocoa-counter">
      <pointLight
        position={[0, AT[1] + 1.6, AT[2] + 0.6]}
        intensity={9}
        distance={7}
        color="#ffb870"
      />
      <pointLight
        position={[1.6, AT[1] + 0.8, AT[2] - 0.5]}
        intensity={3}
        distance={4}
        color="#ffd9a0"
      />
      <mesh
        position={[0, AT[1] - 0.08, AT[2]]}
        receiveShadow
        castShadow
        material={mat("#8a5a34")}
      >
        <boxGeometry args={[3.0, 0.12, 1.1]} />
      </mesh>
      <mesh position={[0, AT[1] - 0.23, AT[2] + 0.5]} material={mat("#6b4428")}>
        <boxGeometry args={[3.0, 0.3, 0.1]} />
      </mesh>
      {[-1.4, 1.4].map((x) => (
        <mesh
          key={x}
          position={[x, (AT[1] - 0.14) / 2, AT[2]]}
          material={mat("#6b4428")}
        >
          <boxGeometry args={[0.14, AT[1] - 0.14, 0.9]} />
        </mesh>
      ))}
      <Vendor cheer={phase === "done"} />
      <group position={AT}>
        <Stove burner={l.burner} />
        <group
          ref={mugGroup}
          position={[0, 0, MUG_AT.centre.z]}
          scale={MUG_AT.centre.s}
        >
          <group ref={turntable}>
            <MugModel state={state} look={l} />
          </group>
        </group>
        <group ref={pan} position={[...PAN_AT.away]}>
          <Saucepan state={state} look={l} />
          <Spoon active={l.stirring} />
          <group ref={bubbles}>
            {[0, 1, 2, 3, 4].map((i) => (
              <mesh key={i} visible={false} material={mat("#f6e7d0")}>
                <icosahedronGeometry args={[0.025, 0]} />
              </mesh>
            ))}
          </group>
          <group ref={steam} position={[0, 0.38, 0]}>
            {[0, 1, 2, 3].map((i) => (
              <mesh key={i} visible={false}>
                <icosahedronGeometry args={[0.07, 0]} />
                <meshBasicMaterial
                  color="#ffffff"
                  transparent
                  opacity={0.4}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>
        </group>
        <Drops state={state} look={l} pan={pan} />
        <mesh
          ref={stream}
          visible={false}
          material={mat(
            l.stream === "milk" ? MILKS[recipe.milk].colour : colour,
          )}
        >
          <cylinderGeometry args={[0.022, 0.022, 0.5, 6]} />
        </mesh>
        {/* Only what the next tap needs is on the counter, and it glows. */}
        {(phase === "milk" || phase === "pouringMilk") && (
          <Container
            id="milk"
            at={[-0.05, 0, 0.18]}
            colour={MILKS[recipe.milk].colour}
            lid="#4a7fd0"
            shape="carton"
            glow={tapMilk}
            {...(tapMilk ? { onPress: doTap } : {})}
          />
        )}
        {(phase === "chocolate" || phase === "dropping") && (
          <group position={[-0.5, 0, -0.15]}>
            <Container
              id="chocolate"
              at={[0, 0, 0]}
              colour={CHOCOLATES[recipe.chocolate].colour}
              lid="#e8c977"
              glow={tapChocolate}
              {...(tapChocolate ? { onPress: doTap } : {})}
            />
            {recipe.sugar && (
              <Container
                id="sugar"
                at={[0.26, 0, 0]}
                colour="#f6f1e6"
                lid="#c8393f"
              />
            )}
            {recipe.flavour && (
              <Container
                id="flavour"
                at={[recipe.sugar ? 0.5 : 0.26, 0, 0]}
                colour={FLAVOURS[recipe.flavour].colour}
                lid="#6b4428"
                shape="bottle"
              />
            )}
          </group>
        )}
      </group>
    </group>
  );
}
