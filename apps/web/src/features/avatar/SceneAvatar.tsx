/** The player standing in a 3D environment. */
import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Vector3 } from "three";
import { useStore } from "../pastimes/store.js";
import { PlayerAvatar } from "./PlayerAvatar.js";
import { appearanceStore } from "./store.js";
import "./avatar.css";

export function SceneAvatar({
  position,
}: {
  position: [number, number, number];
}) {
  return (
    <group position={position}>
      <PlayerAvatar />
    </group>
  );
}

/**
 * In the dressing room: centre stage, turned as the player turns it, and going
 * to the bed at one side when asked.
 */
export function ProfileRoomAvatar() {
  const { turn } = useStore(appearanceStore);
  return (
    <group rotation={[0, turn, 0]}>
      <PlayerAvatar action="idle" />
    </group>
  );
}

/** Follows the player around the village, facing the way they walk. */
export function WalkingAvatar({
  position,
  visible,
}: {
  position: { current: Vector3 };
  visible: boolean;
}) {
  const group = useRef<Group>(null);
  const last = useRef<Vector3 | null>(null);
  const [walking, setWalking] = useState(false);
  useFrame(() => {
    const node = group.current;
    if (!node) return;
    const now = position.current;
    const before = (last.current ??= now.clone());
    const dx = now.x - before.x;
    const dz = now.z - before.z;
    const moving = dx * dx + dz * dz > 1e-6;
    if (moving) node.rotation.y = Math.atan2(dx, dz);
    if (moving !== walking) setWalking(moving);
    before.copy(now);
    node.position.copy(now);
  });
  return (
    <group ref={group} visible={visible}>
      <PlayerAvatar action={walking ? "walk" : "idle"} />
    </group>
  );
}
