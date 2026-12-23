import { Quaternion, Vector3, type Bone, type Object3D } from "three";
import type { Pose } from "./activities.js";

/**
 * The kit only has idle and walk clips, so gestures are posed on the skeleton:
 * each bone is turned until it points where we want it, in the villager's own
 * space (+z forward, +y up, +x their left).
 */

const BONES = [
  "Spine",
  "LeftArm",
  "LeftForeArm",
  "RightArm",
  "RightForeArm",
  "LeftUpLeg",
  "LeftLeg",
  "RightUpLeg",
  "RightLeg",
] as const;
type BoneName = (typeof BONES)[number];

const CHILD: Record<BoneName, string> = {
  Spine: "Spine1",
  LeftArm: "LeftForeArm",
  LeftForeArm: "LeftHand",
  RightArm: "RightForeArm",
  RightForeArm: "RightHand",
  LeftUpLeg: "LeftLeg",
  LeftLeg: "LeftFoot",
  RightUpLeg: "RightLeg",
  RightLeg: "RightFoot",
};

export interface Rig {
  root: Object3D;
  bones: Partial<Record<BoneName, [Bone, Bone]>>;
  leftHand: Object3D | undefined;
  rightHand: Object3D | undefined;
  /** What the clip last said, so that a pose can be taken off again. */
  clip: Map<Bone, Quaternion>;
  /** The bind pose, for a body about to be used again. */
  rest: Map<Bone, Quaternion>;
}

/**
 * A part by name. In the whole kit scene the loader numbers repeated names, so
 * `LeftUpLeg_7` answers to `LeftUpLeg`.
 */
export function findPart(root: Object3D, name: string): Object3D | undefined {
  let found: Object3D | undefined;
  root.traverse((object) => {
    if (!found && object.name.replace(/_\d+$/, "") === name) found = object;
  });
  return found;
}

export function findRig(root: Object3D): Rig {
  const bones: Rig["bones"] = {};
  for (const name of BONES) {
    const bone = findPart(root, name) as Bone | undefined;
    const child = findPart(root, CHILD[name]) as Bone | undefined;
    if (bone && child) bones[name] = [bone, child];
  }
  return {
    root,
    bones,
    leftHand: findPart(root, "LeftHand"),
    rightHand: findPart(root, "RightHand"),
    clip: new Map(
      Object.values(bones).map(([bone]) => [bone, bone.quaternion.clone()]),
    ),
    rest: new Map(
      Object.values(bones).map(([bone]) => [bone, bone.quaternion.clone()]),
    ),
  };
}

/** Forgets the last wearer's pose. */
export function resetRig(rig: Rig): void {
  for (const [bone, turn] of rig.rest) {
    bone.quaternion.copy(turn);
    rig.clip.get(bone)!.copy(turn);
  }
}

/**
 * Call before and after the mixer. It only rewrites bones whose clip value
 * changes, so without this a posed limb would stay posed.
 */
export function restoreClip(rig: Rig): void {
  for (const [bone, turn] of rig.clip) bone.quaternion.copy(turn);
}
export function keepClip(rig: Rig): void {
  for (const [bone, turn] of rig.clip) turn.copy(bone.quaternion);
}

type Direction = readonly [number, number, number];
type Targets = Partial<Record<BoneName, Direction>>;

const arms = (
  upper: Direction,
  fore: Direction,
  side: "both" | "right" = "both",
): Targets => ({
  RightArm: [-upper[0], upper[1], upper[2]],
  RightForeArm: [-fore[0], fore[1], fore[2]],
  ...(side === "both" ? { LeftArm: upper, LeftForeArm: fore } : {}),
});

/** Where the limbs point for a pose, `t` seconds in. */
export function poseTargets(pose: Pose, t: number): Targets {
  const swing = Math.sin(t * 6);
  const sway = Math.sin(t * 2.2);
  switch (pose) {
    case "none":
      return {};
    case "talk":
      return arms([0.35, -0.85, 0.2], [0, 0.1 + swing * 0.25, 1], "right");
    case "wave":
      return arms([0.8, 0.45, 0.1], [swing * 0.5, 1, 0.1], "right");
    case "cheer":
      return arms([0.55, 0.85, 0], [0.2 + swing * 0.15, 1, 0]);
    case "reach":
      return arms([0.2, 0.55, 0.8], [0, 0.85 + swing * 0.1, 0.5]);
    case "offer":
      return arms([0.2, -0.6, 0.7], [-0.1, 0, 1]);
    case "carry":
      return arms([0.2, -0.85, 0.35], [-0.2, 0.15, 1]);
    case "bend":
      return {
        Spine: [0, 0.55, 0.85],
        ...arms([0.15, -0.8, 0.55], [0, -0.9 + swing * 0.1, 0.45]),
      };
    case "drink":
      return arms([0.25, -0.7, 0.6], [-0.35, 0.95, 0.15], "right");
    case "photo":
      return arms([0.35, -0.15, 0.9], [-0.8, 0.55, 0.35]);
    case "sing":
      return {
        Spine: [sway * 0.14, 1, 0],
        ...arms([0.35, -0.75, 0.45], [-0.45, 0.25 + sway * 0.2, 0.85]),
      };
    case "bow":
      return { Spine: [0, 0.6, 0.8], ...arms([0.3, -0.9, 0], [0, -1, 0]) };
    case "skate": {
      const stride = Math.sin(t * 3.2);
      return {
        Spine: [0, 0.93, 0.36],
        ...arms([0.9, -0.35, stride * 0.3], [1, -0.2, 0.1]),
        LeftUpLeg: [0.1 + Math.max(0, stride) * 0.45, -1, -stride * 0.4],
        RightUpLeg: [-0.1 - Math.max(0, -stride) * 0.45, -1, stride * 0.4],
        LeftLeg: [0, -1, -0.25],
        RightLeg: [0, -1, -0.25],
      };
    }
    case "fall":
      return {
        ...arms([0.9, 0.2, -0.3], [0.6, 0.6, -0.4]),
        LeftUpLeg: [0.35, -0.45, 0.85],
        RightUpLeg: [-0.3, -0.75, 0.65],
      };
    case "throw": {
      const arc = Math.min(1, ((t * 1.8) % 1) * 1.6);
      return arms(
        [0.3, 0.8 - arc * 1.1, -0.6 + arc * 1.5],
        [0, 0.9 - arc, -0.3 + arc * 1.3],
        "right",
      );
    }
    case "angel": {
      const sweep = (Math.sin(t * 2.4) + 1) / 2;
      const up = -0.8 + sweep * 1.6;
      return {
        ...arms([1, up, 0], [1, up, 0]),
        LeftUpLeg: [0.15 + sweep * 0.45, -1, 0],
        RightUpLeg: [-0.15 - sweep * 0.45, -1, 0],
      };
    }
    case "sit":
      return {
        LeftUpLeg: [0.12, -0.15, 1],
        RightUpLeg: [-0.12, -0.15, 1],
        LeftLeg: [0, -1, 0.05],
        RightLeg: [0, -1, 0.05],
        ...arms([0.2, -0.9, 0.35], [-0.2, -0.3, 0.95]),
      };
    case "laugh": {
      // Rocking back with the shoulders shaking, hands to the belly.
      const shake = Math.sin(t * 14) * 0.1;
      return {
        Spine: [shake, 1, -0.25 + Math.sin(t * 7) * 0.22],
        ...arms([0.6, -0.65 + shake, 0.25], [-0.55, -0.05, 0.75]),
      };
    }
    case "clap": {
      const apart = (Math.sin(t * 11) + 1) / 2;
      return arms([0.3, -0.45, 0.75], [-0.75 + apart * 0.95, 0.35, 0.65]);
    }
    case "dance": {
      const step = Math.sin(t * 5);
      return {
        Spine: [step * 0.28, 1, 0],
        LeftArm: [0.9, step * 0.7, 0.2],
        LeftForeArm: [0.3, 1, 0.2],
        RightArm: [-0.9, -step * 0.7, 0.2],
        RightForeArm: [-0.3, 1, 0.2],
        LeftUpLeg: [0.15, -1, Math.max(0, step) * 0.8],
        LeftLeg: [0, -1, -Math.max(0, step) * 0.6],
        RightUpLeg: [-0.15, -1, Math.max(0, -step) * 0.8],
        RightLeg: [0, -1, -Math.max(0, -step) * 0.6],
      };
    }
    case "eat":
    case "sitEat": {
      // Up to the mouth for a bite, down to chew.
      const up = Math.max(0, Math.sin(t * 2.6));
      const hand = arms(
        [0.25, -0.75, 0.55],
        [-0.45 * up, -0.1 + up * 1.05, 1 - up * 0.85],
        "right",
      );
      return pose === "eat" ? hand : { ...poseTargets("sit", t), ...hand };
    }
    case "pet":
      return arms(
        [0.15, -0.35, 0.9],
        [0, 0.15 + Math.sin(t * 3) * 0.3, 1],
        "right",
      );
  }
}

const rootTurn = new Quaternion();
const parentTurn = new Quaternion();
const boneTurn = new Quaternion();
const delta = new Quaternion();
const from = new Vector3();
const to = new Vector3();
const here = new Vector3();

/**
 * Turns bones towards their targets, after the clip has been applied. `blend`
 * eases between the clip and the pose.
 */
export function applyPose(rig: Rig, targets: Targets, blend: number): void {
  if (blend <= 0) return;
  rig.root.updateWorldMatrix(true, true);
  rig.root.getWorldQuaternion(rootTurn);
  for (const name of BONES) {
    const target = targets[name];
    const pair = rig.bones[name];
    if (!target || !pair) continue;
    const [bone, child] = pair;
    // Parents come first in BONES, so their turn is already in place.
    bone.updateWorldMatrix(false, true);
    bone.getWorldPosition(here);
    child.getWorldPosition(from).sub(here).normalize();
    to.set(...target)
      .normalize()
      .applyQuaternion(rootTurn);
    delta.setFromUnitVectors(from, to);
    bone.getWorldQuaternion(boneTurn);
    bone.parent!.getWorldQuaternion(parentTurn).invert();
    delta.multiply(boneTurn).premultiply(parentTurn);
    bone.quaternion.slerp(delta, blend);
  }
}
