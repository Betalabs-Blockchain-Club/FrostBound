/** The player's figure in any R3F scene. */
import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { AnimationMixer, type Group } from "three";
import type { AvatarAppearance } from "@frostbound/contracts";
import { useStore } from "../pastimes/store.js";
import { buildFigure, withoutLongGarments, type Figure } from "./assets.js";
import { BED, sleepPose } from "./bed.js";
import { appearanceStore } from "./store.js";

export type AvatarAction = "idle" | "walk" | "sleep" | "wake";

export function useFigure(look: AvatarAppearance): Figure | null {
  const [figure, setFigure] = useState<Figure | null>(null);
  const { attempt } = useStore(appearanceStore);
  useEffect(() => {
    let live = true;
    buildFigure(look).then(
      (next) => {
        if (!live) return dispose(next);
        setFigure(next);
        appearanceStore.set({ failed: false });
      },
      (error: unknown) => {
        console.warn("The avatar could not be loaded", error);
        if (live) appearanceStore.set({ failed: true });
      },
    );
    return () => void (live = false);
  }, [look, attempt]);
  useEffect(() => () => void (figure && dispose(figure)), [figure]);
  return figure;
}

function dispose(figure: Figure) {
  figure.group.traverse((node) => {
    if ("geometry" in node)
      (node as unknown as { geometry: { dispose(): void } }).geometry.dispose();
  });
}

export function PlayerAvatar({
  look,
  action = "idle",
  paused = false,
}: {
  /** Defaults to the saved look. */
  look?: AvatarAppearance;
  action?: AvatarAction;
  paused?: boolean;
}) {
  const saved = useStore(appearanceStore);
  const resting = action === "sleep" || action === "wake";
  const wanted = look ?? saved.preview ?? saved.look;
  const [tucked, setTucked] = useState(() => withoutLongGarments(wanted));
  useEffect(() => setTucked(withoutLongGarments(wanted)), [wanted]);
  const figure = useFigure(resting ? tucked : wanted);
  const mixer = useRef<AnimationMixer | null>(null);
  const body = useRef<Group>(null);
  const since = useRef(0);

  useEffect(() => void (since.current = 0), [action]);
  useEffect(() => {
    if (!figure) return;
    const next = new AnimationMixer(figure.group);
    mixer.current = next;
    const name = resting ? "sit" : action;
    next.clipAction(figure.clips.find((c) => c.name === name)!).play();
    next.update(0);
    return () => void next.stopAllAction();
  }, [action, figure, resting]);

  useFrame((_, delta) => {
    const group = body.current;
    if (!group || !figure || !mixer.current || paused) return;
    since.current += delta;
    if (action === "sleep" || action === "wake") {
      const pose = sleepPose(action, since.current);
      const clip = (name: string) =>
        mixer.current!.clipAction(figure.clips.find((c) => c.name === name)!);
      // Standing and sitting blend; lying is the idle stance laid on its back.
      const sitting = pose.sit * (1 - pose.lie);
      clip("idle").play();
      clip("idle").setEffectiveWeight(1 - sitting);
      clip("sit").setEffectiveWeight(sitting);
      group.rotation.x = (-Math.PI / 2) * pose.lie;
      group.position.set(
        0,
        pose.lie * (BED.height + 0.16),
        -BED.back * pose.sit + pose.lie * figure.height * 0.45,
      );
      group.scale.z =
        1 + (pose.asleep ? Math.sin(since.current * 1.6) * 0.025 : 0);
      mixer.current.update(pose.asleep ? delta * 0.15 : delta);
      return;
    }
    group.rotation.x = 0;
    group.position.set(0, 0, 0);
    group.scale.z = 1;
    mixer.current.update(delta);
  });

  return (
    <group ref={body} name="player-avatar">
      {figure && <primitive object={figure.group} />}
    </group>
  );
}
