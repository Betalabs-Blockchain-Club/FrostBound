import type { Object3D, Quaternion } from "three";

/**
 * Lets code bend bones on top of a playing clip. The mixer only rewrites a bone
 * when its animated value changes, so each frame must first undo the last bend.
 */
export function createPoseKeeper(bones: (Object3D | undefined)[]) {
  const found = bones.filter((bone): bone is Object3D => bone !== undefined);
  const clean: Quaternion[] = found.map((bone) => bone.quaternion.clone());
  return {
    restore: () => found.forEach((bone, i) => bone.quaternion.copy(clean[i]!)),
    remember: () => found.forEach((bone, i) => clean[i]!.copy(bone.quaternion)),
  };
}
