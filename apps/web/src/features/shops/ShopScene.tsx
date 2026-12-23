/** The counter, shelves, sign, stock and shopkeeper in front of a shop. */
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AnimationMixer,
  CanvasTexture,
  SRGBColorSpace,
  Vector3,
  type Mesh,
  type MeshStandardMaterial,
  type Group,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { polyforkAssetUrl } from "../village3d/focusedEnvironments.js";
import { ProductModel, glow } from "./ProductModel.js";
import { SHOP_PRODUCTS, type Shop } from "./products.js";
import { useStore, type Store } from "../pastimes/store.js";
import type { ShopState } from "./store.js";

/** How far in front of the building's centre each shop sets out its stock. */
const FRONT: Record<Shop["id"], number> = {
  "lights-shop": 4.5,
  "ornament-shop": 2.6,
  "candy-shop": 2.6,
  "market-stall": 2.6,
  "tree-lot": 1.8,
};

function Sign({
  text,
  colour,
  width,
  at,
}: {
  text: string;
  colour: string;
  width: number;
  at: [number, number, number];
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const pen = canvas.getContext("2d");
    if (pen) {
      pen.fillStyle = colour;
      pen.fillRect(0, 0, 512, 96);
      pen.strokeStyle = "#e8b84a";
      pen.lineWidth = 8;
      pen.strokeRect(4, 4, 504, 88);
      pen.fillStyle = "#fff7e6";
      pen.font = "bold 44px system-ui, sans-serif";
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(text, 256, 50, 480);
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return map;
  }, [colour, text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={at}>
      <planeGeometry args={[width, width * (96 / 512)]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  );
}

function Plank({
  at,
  size,
  colour = "#8a5a34",
}: {
  at: [number, number, number];
  size: [number, number, number];
  colour?: string;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={colour} />
    </mesh>
  );
}

function Keeper({ file, at }: { file: string; at: [number, number, number] }) {
  const { scene, animations } = useGLTF(polyforkAssetUrl(`${file}.glb`));
  const model = useMemo(() => {
    const copy = clone(scene);
    copy.traverse((part) => (part.frustumCulled = false));
    return copy;
  }, [scene]);
  const mixer = useMemo(() => new AnimationMixer(model), [model]);
  useEffect(() => {
    const idle = animations.find((clip) => clip.name === "Idle");
    if (idle) mixer.clipAction(idle).play();
    return () => void mixer.stopAllAction();
  }, [animations, mixer]);
  useFrame((_, delta) => mixer.update(delta));
  return (
    <primitive object={model} position={at} scale={1.3} name="shop-keeper" />
  );
}

/** Sample bulbs strung over the lights shop, showing colour and pattern. */
function SampleStrings({ store, z }: { store: Store<ShopState>; z: number }) {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    const { colour, effect } = store.get();
    group.current?.children.forEach((child, i) => {
      const material = (child as Mesh).material as MeshStandardMaterial;
      material.color.set(colour);
      material.emissive.set(colour);
      material.emissiveIntensity = glow(effect, clock.elapsedTime, i);
    });
  });
  return (
    <group ref={group}>
      {[0, 1].flatMap((row) =>
        Array.from({ length: 21 }, (_, i) => (
          <mesh
            key={`${row}-${i}`}
            position={[
              -4 + i * 0.4,
              3.35 - row * 0.45 - Math.sin((i % 5) * 0.63) * 0.22,
              z - 0.5,
            ]}
          >
            <icosahedronGeometry args={[0.075, 1]} />
            <meshStandardMaterial />
          </mesh>
        )),
      )}
    </group>
  );
}

const view = new Vector3();

export function ShopScene({
  shop,
  store,
}: {
  shop: Shop;
  store: Store<ShopState>;
}) {
  const { open, selected, colour, effect } = useStore(store);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const front = FRONT[shop.id];
  const products = SHOP_PRODUCTS[shop.id];
  const lot = shop.id === "tree-lot";

  useFrame((_, delta) => {
    if (!store.get().open) return;
    const narrow = size.width < size.height;
    const far = narrow ? (lot ? 15 : 13) : lot ? 9 : 7.5;
    // Keep the stock clear of the catalogue: left of it, or above it.
    const shift = narrow ? 0 : far * 0.2;
    camera.position.lerp(
      view.set(shift, 2.2 + far * 0.2, front + far),
      Math.min(1, delta * 4),
    );
    camera.lookAt(shift, narrow ? -1.2 : 1.1, front);
  });

  // Two shelves of stock: the back row higher, so nothing hides another.
  const back = Math.floor(products.length / 2);
  const places = products.map((_, i): [number, number, number] => {
    if (lot) {
      // Stand the trees closer together on a phone held upright.
      const gap = size.width < size.height ? 1.3 : 1.9;
      return [(i - (products.length - 1) / 2) * gap, 0, front + 0.6];
    }
    const top = i < back;
    const count = top ? back : products.length - back;
    const column = top ? i : i - back;
    return [
      (column - (count - 1) / 2) * 1.05,
      top ? 1.65 : 0.82,
      front + (top ? 0 : 0.85),
    ];
  });

  return (
    <group name={`shop-${shop.id}`}>
      {!lot && (
        <>
          {/* Shelf, counter and their legs. */}
          <Plank at={[0, 1.6, front]} size={[4.2, 0.1, 0.6]} />
          <Plank at={[0, 0.77, front + 0.85]} size={[4.8, 0.1, 0.75]} />
          <Plank
            at={[0, 0.38, front + 1.15]}
            size={[4.8, 0.7, 0.08]}
            colour={shop.colour}
          />
          {[-2.15, 2.15].map((x) => (
            <Plank key={x} at={[x, 1.2, front]} size={[0.12, 2.4, 0.12]} />
          ))}
          <Sign
            text={shop.name}
            colour={shop.colour}
            width={3.6}
            at={[0, 2.75, front]}
          />
        </>
      )}
      {lot && (
        <Sign
          text={shop.name}
          colour={shop.colour}
          width={4}
          at={[0, 3.9, front - 0.6]}
        />
      )}
      {products.map(([id, look], i) => (
        <group
          key={id}
          position={places[i]!}
          name={`stock-${id}`}
          onClick={(event) => {
            if (event.delta > 6) return;
            event.stopPropagation();
            store.set({ selected: id, open: true });
          }}
        >
          <ProductModel
            look={look}
            size={lot ? [1.5, 1.8, 2.2, 3][i]! : 0.68}
            {...(shop.id === "lights-shop" ? { colour, effect } : {})}
          />
          {selected === id && open && (
            <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={lot ? [0.75, 0.9, 32] : [0.38, 0.46, 32]} />
              <meshBasicMaterial color="#ffc53d" />
            </mesh>
          )}
          {lot && (
            <mesh position={[0, 0.3, 0.85]}>
              <boxGeometry args={[0.7, 0.4, 0.06]} />
              <meshStandardMaterial color="#c9a26a" />
            </mesh>
          )}
        </group>
      ))}
      {shop.id === "lights-shop" && <SampleStrings store={store} z={front} />}
      <Keeper
        file={shop.keeper}
        at={[lot ? -4.6 : -3.1, 0, front + (lot ? 0.3 : 0.7)]}
      />
    </group>
  );
}
