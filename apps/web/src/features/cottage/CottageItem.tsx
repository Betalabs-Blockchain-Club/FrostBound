/** One owned decoration, drawn to fit its slot. */
import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { Box3, Group, Vector3, type Object3D } from "three";
import type { CottageAnchor } from "@frostbound/contracts";
import { buildShape } from "../shops/models.js";
import { SHOP_PRODUCTS } from "../shops/products.js";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import { externalAssetUrl } from "../../shared/assetUrls.js";
import { buildFurniture } from "./furniture.js";
import { COTTAGE_LOOKS, type CottageLook } from "./itemLooks.js";

export function lookFor(itemId: string): CottageLook | null {
  if (COTTAGE_LOOKS[itemId]) return COTTAGE_LOOKS[itemId];
  for (const products of Object.values(SHOP_PRODUCTS)) {
    const found = products.find(([id]) => id === itemId)?.[1];
    if (found)
      return "file" in found
        ? { file: `${found.file}.glb` }
        : "shape" in found
          ? { built: found.shape }
          : found;
  }
  return null;
}

/** Hung on a wall or from the ceiling: centred on the slot, not stood on it. */
const HUNG = /wall|window|wreath|ceiling|fairy|eaves/;
/** Kit pieces made to sit at these slots exactly as modelled. */
const AUTHORED =
  /window_left|window_right|door_wreath|front_eaves|porch_lantern|roof_peak/;

function fitted(source: Object3D, anchor: CottageAnchor): Group {
  const box = new Box3().setFromObject(source);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const [width, height] = anchor.fit;
  const scale = Math.min(
    width / Math.max(size.x, size.z, 0.001),
    height / Math.max(size.y, 0.001),
    1.6,
  );
  const hung = HUNG.test(anchor.id);
  source.position.sub(
    new Vector3(centre.x, hung ? centre.y : box.min.y, centre.z),
  );
  const group = new Group();
  group.add(source);
  group.scale.setScalar(scale);
  return group;
}

const shadows = (object: Object3D) =>
  object.traverse((node) => (node.castShadow = node.receiveShadow = true));

function Built({ name, anchor }: { name: string; anchor: CottageAnchor }) {
  const object = useMemo(() => {
    const furniture = buildFurniture(name);
    return fitted(
      furniture.children.length ? furniture : buildShape(name),
      anchor,
    );
  }, [name, anchor]);
  return <primitive object={object} />;
}

function Model({
  url,
  authored,
  anchor,
}: {
  url: string;
  authored: boolean;
  anchor: CottageAnchor;
}) {
  const { scene } = useGLTF(url);
  const object = useMemo(() => {
    const copy = scene.clone(true);
    shadows(copy);
    if (!authored) return fitted(copy, anchor);
    copy.scale.setScalar(anchor.modelTransform.scale);
    return copy;
  }, [scene, authored, anchor]);
  return <primitive object={object} />;
}

export function CottageItem({
  itemId,
  anchor,
}: {
  itemId: string;
  anchor: CottageAnchor;
}) {
  const look = lookFor(itemId);
  if (!look) return null;
  const { position, rotation } = anchor.modelTransform;
  return (
    <group
      name={`slot-${anchor.id}`}
      position={[...position]}
      rotation={[...rotation]}
      userData={{ itemId }}
    >
      {"built" in look ? (
        <Built name={look.built} anchor={anchor} />
      ) : (
        <Model
          url={
            "file" in look
              ? polyforkAssetUrl(look.file)
              : externalAssetUrl(look.external)
          }
          authored={"file" in look && AUTHORED.test(anchor.id)}
          anchor={anchor}
        />
      )}
    </group>
  );
}
