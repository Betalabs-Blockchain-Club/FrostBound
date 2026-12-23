import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import type { Group, Mesh, MeshStandardMaterial } from "three";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import { externalAssetUrl } from "../../shared/assetUrls.js";
import { buildShape, fitModel } from "./models.js";
import type { Look } from "./products.js";
import type { Effect } from "./store.js";

function KitModel({ url, size }: { url: string; size: number }) {
  const { scene } = useGLTF(url);
  const object = useMemo(
    () => fitModel(scene.clone(true), size),
    [scene, size],
  );
  return <primitive object={object} />;
}

function ShapeModel({
  shape,
  size,
  colour,
  effect,
}: {
  shape: string;
  size: number;
  colour?: string;
  effect?: Effect;
}) {
  const object = useMemo(
    () => fitModel(buildShape(shape), size),
    [shape, size],
  );
  const ref = useRef<Group>(null);
  // Lit parts follow the colour and pattern being tried out.
  useFrame(({ clock }) => {
    if (!colour) return;
    let index = 0;
    ref.current?.traverse((node) => {
      if (!node.userData.glows) return;
      const material = (node as Mesh).material as MeshStandardMaterial;
      material.color.set(colour);
      material.emissive.set(colour);
      material.emissiveIntensity = glow(effect, clock.elapsedTime, index++);
    });
  });
  return (
    <group ref={ref}>
      <primitive object={object} />
    </group>
  );
}

export function glow(effect: Effect | undefined, time: number, index: number) {
  if (effect === "twinkle")
    return 0.55 + Math.sin(time * 5 + index * 2.1) * 0.45;
  if (effect === "chase") return (Math.floor(time * 6) - index) % 4 ? 0.12 : 1;
  return 0.9;
}

export function ProductModel({
  look,
  size,
  colour,
  effect,
}: {
  look: Look;
  size: number;
  colour?: string;
  effect?: Effect;
}) {
  if ("external" in look)
    return <KitModel url={externalAssetUrl(look.external)} size={size} />;
  return "file" in look ? (
    <KitModel url={polyforkAssetUrl(`${look.file}.glb`)} size={size} />
  ) : (
    <ShapeModel
      shape={look.shape}
      size={size}
      {...(colour ? { colour } : {})}
      {...(effect ? { effect } : {})}
    />
  );
}
