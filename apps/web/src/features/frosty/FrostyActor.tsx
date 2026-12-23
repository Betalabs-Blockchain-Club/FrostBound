import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF } from "@react-three/drei";
import {
  Box3,
  DoubleSide,
  Mesh,
  Vector3,
  type Group,
  type Object3D,
} from "three";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import type { ResolvedVillageLocation } from "../village3d/locations.js";

export const FROSTY_URL = polyforkAssetUrl("snowman.glb");
/** Open ground beside the starting point. */
export const FROSTY_SPOT: readonly [number, number] = [6.5, 13];
const SCALE = 1.25;

/**
 * Frosty in the village, plus the beacon and compass that lead the player to a
 * target. Writes straight to DOM refs each frame to avoid re-rendering.
 */
export function FrostyActor({
  groundY,
  playerPosition,
  markerRef,
  compassRef,
  target,
  awaitWalk,
  visible,
  reducedMotion,
  onArrive,
  onTalk,
}: {
  groundY: number;
  playerPosition: RefObject<Vector3>;
  markerRef: RefObject<HTMLButtonElement | null>;
  compassRef: RefObject<HTMLDivElement | null>;
  target: ResolvedVillageLocation | null;
  awaitWalk: boolean;
  visible: boolean;
  reducedMotion: boolean;
  onArrive: () => void;
  onTalk: () => void;
}) {
  const gltf = useGLTF(FROSTY_URL);
  const model = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.traverse((object: Object3D) => {
      if (object instanceof Mesh) object.castShadow = true;
    });
    return clone;
  }, [gltf.scene]);
  const body = useRef<Group>(null);
  const beacon = useRef<Mesh>(null);
  const { actions } = useAnimations(gltf.animations, model);
  const { camera, size } = useThree();
  const scratch = useMemo(() => new Vector3(), []);
  const walkOrigin = useRef<Vector3 | null>(null);
  const [x, z] = FROSTY_SPOT;

  useEffect(() => {
    if (reducedMotion) return;
    const clip = actions.tick;
    clip?.reset().play();
    return () => void clip?.stop();
  }, [actions, reducedMotion]);

  useEffect(() => {
    walkOrigin.current = null;
  }, [awaitWalk]);

  useFrame(({ clock }) => {
    const time = reducedMotion ? 0 : clock.elapsedTime;
    if (body.current) {
      // Turn towards the viewer, sway and "breathe".
      body.current.rotation.y = Math.atan2(
        camera.position.x - x,
        camera.position.z - z,
      );
      body.current.rotation.z = Math.sin(time * 1.6) * 0.035;
      body.current.scale.y = SCALE * (1 + Math.sin(time * 2.4) * 0.018);
    }

    const marker = markerRef.current;
    if (marker) {
      scratch.set(x, groundY + 2.45, z).project(camera);
      const onScreen =
        visible &&
        scratch.z <= 1 &&
        Math.abs(scratch.x) <= 1 &&
        Math.abs(scratch.y) <= 1;
      marker.style.visibility = onScreen ? "visible" : "hidden";
      marker.style.left = `${(scratch.x * 0.5 + 0.5) * size.width}px`;
      marker.style.top = `${(-scratch.y * 0.5 + 0.5) * size.height}px`;
    }

    const player = playerPosition.current;
    if (!visible || !player) return;
    if (awaitWalk) {
      walkOrigin.current ??= player.clone();
      if (walkOrigin.current.distanceTo(player) >= 2) onArrive();
    }
    if (!target) return;

    const goal = target.focusPoint;
    if (beacon.current) {
      beacon.current.position.set(
        goal.x,
        target.labelPoint.y + 1.6 + Math.sin(time * 4) * 0.35,
        goal.z,
      );
      beacon.current.rotation.y = time * 2;
    }
    const nearest = (target.bounds as Box3).clampPoint(
      scratch.set(player.x, target.bounds.min.y, player.z),
      new Vector3(),
    );
    if (
      Math.hypot(nearest.x - player.x, nearest.z - player.z) <=
      target.location.interactionRadius
    ) {
      onArrive();
      return;
    }
    const compass = compassRef.current;
    if (!compass) return;
    camera.getWorldDirection(scratch);
    const length = Math.hypot(scratch.x, scratch.z) || 1;
    const [fx, fz] = [scratch.x / length, scratch.z / length];
    const [dx, dz] = [goal.x - player.x, goal.z - player.z];
    // Angle clockwise from "up the screen"; the glyph itself points right.
    const angle = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    const arrow = compass.firstElementChild as HTMLElement;
    arrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
    const distance = compass.querySelector(".fb-frosty-compass__distance");
    const text = `· ${Math.round(Math.hypot(dx, dz))} m`;
    if (distance && distance.textContent !== text) distance.textContent = text;
  });

  return (
    <group visible={visible}>
      <group
        ref={body}
        name="frosty"
        position={[x, groundY, z]}
        scale={SCALE}
        onClick={(event) => {
          if (!visible || event.delta > 4) return;
          event.stopPropagation();
          onTalk();
        }}
      >
        <primitive object={model} dispose={null} />
      </group>
      <mesh position={[x, groundY + 0.06, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1, 1.25, 32]} />
        <meshBasicMaterial color="#f6d78d" side={DoubleSide} />
      </mesh>
      {target && (
        <mesh ref={beacon} rotation={[Math.PI, 0, 0]} renderOrder={10}>
          <coneGeometry args={[0.6, 1.3, 4]} />
          <meshBasicMaterial color="#ffc44d" depthTest={false} transparent />
        </mesh>
      )}
    </group>
  );
}
