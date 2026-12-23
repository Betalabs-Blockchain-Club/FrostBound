import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AnimationMixer,
  Quaternion,
  Vector3,
  type Group,
  type Object3D,
} from "three";
import { createPoseKeeper } from "./pose.js";
import {
  NO_INPUT,
  ROUTES,
  SPIN_SECONDS,
  nextCheckpoint,
  startSkater,
  stepSkater,
  type RouteId,
  type SkateInput,
} from "./skating.js";
import { useStore, type Store } from "./store.js";
import { useFigure } from "../avatar/PlayerAvatar.js";
import { appearanceStore } from "../avatar/store.js";

export interface SkatingState {
  route: RouteId;
  checkpoint: number;
  paused: boolean;
  /** Seconds on the current route, and its last finished time. */
  time: number;
  finished: number | null;
  spins: number;
  /** Bumped to put the skater back at the start. */
  run: number;
}

export const skatingState = (): SkatingState => ({
  route: "free",
  checkpoint: 0,
  paused: false,
  time: 0,
  finished: null,
  spins: 0,
  run: 0,
});

/** Written by keys and touch buttons, read every frame. */
export const skateControls: { input: SkateInput; spin: boolean } = {
  input: { ...NO_INPUT },
  spin: false,
};

const axis = new Vector3();
const turn = new Quaternion();
const parent = new Quaternion();

/** Bends a bone about a direction given in the skater's own space. */
function bend(
  body: Object3D,
  bone: Object3D | undefined,
  direction: [number, number, number],
  angle: number,
) {
  if (!bone?.parent) return;
  body.getWorldQuaternion(turn);
  axis.set(...direction).applyQuaternion(turn);
  bone.parent.getWorldQuaternion(parent).invert();
  axis.applyQuaternion(parent).normalize();
  bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
}

export function SkatingScene({ store }: { store: Store<SkatingState> }) {
  const look = useStore(appearanceStore).look;
  const figure = useFigure(look);
  const { route: routeId, checkpoint, run } = useStore(store);
  const route = ROUTES.find((r) => r.id === routeId)!;
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const body = useRef<Group>(null);
  const skater = useRef(startSkater());
  const stride = useRef(0);
  const clock = useRef(0);

  const rig = useMemo(() => {
    if (!figure) return null;
    const mixer = new AnimationMixer(figure.group);
    const idle = figure.clips.find((clip) => clip.name === "idle");
    if (idle) mixer.clipAction(idle).play();
    const bone = (name: string) => figure.bones[name]!;
    const bones = {
      spine: bone("Spine"),
      legs: [bone("LeftUpLeg"), bone("RightUpLeg")],
      knees: [bone("LeftLeg"), bone("RightLeg")],
      arms: [bone("LeftArm"), bone("RightArm")],
    };
    const pose = createPoseKeeper(Object.values(bones).flat());
    return { model: figure.group, mixer, pose, ...bones };
  }, [figure]);
  useEffect(() => () => void rig?.mixer.stopAllAction(), [rig]);

  useEffect(() => {
    skater.current = startSkater();
    clock.current = 0;
  }, [run]);

  useFrame((_, delta) => {
    const state = store.get();
    const group = body.current;
    if (!group || !rig) return;
    const dt = state.paused ? 0 : Math.min(delta, 0.05);
    if (skateControls.spin) {
      skateControls.spin = false;
      if (dt && skater.current.spin === 0) {
        skater.current = { ...skater.current, spin: SPIN_SECONDS };
        store.set({ spins: state.spins + 1 });
      }
    }
    const s = stepSkater(
      skater.current,
      skateControls.input,
      route.obstacles,
      dt,
    );
    skater.current = s;

    if (dt && route.checkpoints.length && state.finished === null) {
      clock.current += dt;
      const next = nextCheckpoint(route, state.checkpoint, s);
      const done = next === route.checkpoints.length;
      if (next !== state.checkpoint || clock.current - state.time >= 0.5)
        store.set({
          checkpoint: next,
          time: clock.current,
          finished: done ? clock.current : null,
        });
    }

    const pushing = skateControls.input.forward && !skateControls.input.brake;
    stride.current += dt * (pushing ? 6 : 1.4);
    const swing = Math.sin(stride.current) * (pushing ? 0.55 : 0.12);
    const spinning = s.spin > 0;
    group.position.set(s.x, 0.12, s.z);
    group.rotation.y =
      s.heading + (spinning ? (1 - s.spin / SPIN_SECONDS) * Math.PI * 4 : 0);
    rig.pose.restore();
    rig.mixer.update(dt);
    rig.pose.remember();
    group.updateMatrixWorld(true);
    const lean = skateControls.input.brake
      ? -0.25
      : (Math.abs(s.speed) / 4.6) * 0.35;
    bend(group, rig.spine, [1, 0, 0], lean);
    rig.legs.forEach((leg, i) => {
      const side = i ? -1 : 1;
      // One leg drives back and out while the other glides under the body.
      bend(group, leg, [1, 0, 0], Math.max(0, swing * side) - 0.1);
      bend(group, leg, [0, 0, 1], side * Math.max(0, swing * side) * 0.5);
      bend(group, rig.knees[i], [1, 0, 0], 0.2);
    });
    rig.arms.forEach((arm, i) => {
      const side = i ? -1 : 1;
      if (spinning) bend(group, arm, [0, 0, 1], side * 1.1);
      else bend(group, arm, [1, 0, 0], swing * side * 0.9);
    });

    // Follow from behind the near boards; wider on a narrow screen.
    const back = size.width < size.height ? 13 : 8;
    camera.position.lerp(
      axis.set(s.x * (back > 8 ? 0.85 : 0.45), back * 0.75, s.z * 0.35 + back),
      Math.min(1, delta * 3),
    );
    const narrow = size.width < size.height;
    camera.lookAt(
      s.x * (narrow ? 0.9 : 0.6),
      0.4,
      s.z * 0.5 - (narrow ? 2 : 0),
    );
  });

  return (
    <>
      <group ref={body} name="skater">
        {rig && <primitive object={rig.model} />}
      </group>
      {route.obstacles.map((o, i) => (
        <mesh key={`${routeId}-${i}`} position={[o.x, 0.4, o.z]} castShadow>
          <coneGeometry args={[0.18, 0.6, 10]} />
          <meshStandardMaterial color={i % 2 ? "#d63a3a" : "#f08a2c"} />
        </mesh>
      ))}
      {route.checkpoints.map((c, i) => (
        <mesh
          key={`${routeId}-c${i}`}
          position={[c.x, 0.13, c.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={i >= checkpoint}
        >
          <ringGeometry
            args={i === checkpoint ? [0.45, 0.7, 24] : [0.12, 0.2, 16]}
          />
          <meshBasicMaterial color={i === checkpoint ? "#ffb300" : "#2f8fd0"} />
        </mesh>
      ))}
    </>
  );
}
