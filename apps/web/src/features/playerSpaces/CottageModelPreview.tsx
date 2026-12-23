import { Suspense, useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, useGLTF, useProgress } from "@react-three/drei";
import {
  COTTAGE_MANIFEST,
  COTTAGE_HOUSE_MODEL_ID,
  type CottageConfiguration,
  type CottageDecorationModelId,
  type ItemCatalogueEntry,
} from "@frostbound/contracts";
import * as THREE from "three";

const KIT_PATH = `${import.meta.env.BASE_URL}assets/polyfork-opt/kit-christmas-village-fbc27a/`;
const MODEL_FILES: Record<CottageDecorationModelId, string> = {
  "evergreen-door-wreath": "evergreen-door-wreath.glb",
  "roofline-string-light-run": "roofline-string-light-run.glb",
  "window-candle": "window-candle.glb",
  snowman: "snowman.glb",
  "wrapped-present-pile": "wrapped-present-pile.glb",
  "front-yard-fir-tree": "front-yard-fir-tree.glb",
  "icicle-light-run": "icicle-light-run.glb",
  "light-up-wireframe-reindeer": "light-up-wireframe-reindeer.glb",
  "cut-fir-in-a-bucket": "cut-fir-in-a-bucket.glb",
  "columnar-evergreen-shrub": "columnar-evergreen-shrub.glb",
  "village-christmas-tree": "village-christmas-tree.glb",
};

/** Kit models that need resizing to suit the slot they share. */
const MODEL_SCALE: Partial<Record<CottageDecorationModelId, number>> = {
  "village-christmas-tree": 0.35,
};

function LoadedModel({
  url,
  position,
  rotation,
  scale,
}: {
  url: string;
  position?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: number;
}) {
  const { scene } = useGLTF(url);
  return (
    <group
      {...(position
        ? { position: [...position] as [number, number, number] }
        : {})}
      {...(rotation
        ? { rotation: [...rotation] as [number, number, number] }
        : {})}
      {...(scale === undefined ? {} : { scale })}
    >
      <primitive object={scene.clone(true)} />
    </group>
  );
}

function LoadProgress({
  onProgress,
}: {
  onProgress: (progress: number) => void;
}) {
  const { progress } = useProgress();
  useEffect(() => {
    onProgress(Math.round(progress));
  }, [onProgress, progress]);
  return null;
}

function CottageWorld({
  configuration,
  catalogue,
  onProgress,
  onLoaded,
}: {
  configuration: CottageConfiguration;
  catalogue: ItemCatalogueEntry[];
  onProgress: (progress: number) => void;
  onLoaded: () => void;
}) {
  const house = useGLTF(`${KIT_PATH}${COTTAGE_HOUSE_MODEL_ID}.glb`);
  const items = new Map(catalogue.map((item) => [item.id, item]));

  useEffect(() => {
    onLoaded();
  }, [configuration.anchors, house.scene, onLoaded]);

  return (
    <>
      <LoadProgress onProgress={onProgress} />
      <color attach="background" args={["#d7eaf3"]} />
      <ambientLight intensity={1.7} />
      <directionalLight position={[7, 12, 8]} intensity={2.2} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.035, 0]}
        receiveShadow
      >
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial color="#eaf4f5" roughness={0.92} />
      </mesh>
      <primitive object={house.scene.clone(true)} />
      {COTTAGE_MANIFEST.anchors
        .filter(
          (anchor) => anchor.scene === "exterior" && anchor.modelTransform,
        )
        .map((anchor) => {
          const itemId = configuration.anchors[anchor.id];
          const modelAssetId = itemId
            ? items.get(itemId)?.modelAssetId
            : undefined;
          if (!modelAssetId || !anchor.modelTransform) return null;
          return (
            <LoadedModel
              key={anchor.id}
              url={`${KIT_PATH}${MODEL_FILES[modelAssetId]}`}
              position={anchor.modelTransform.position}
              rotation={anchor.modelTransform.rotation}
              scale={
                anchor.modelTransform.scale * (MODEL_SCALE[modelAssetId] ?? 1)
              }
            />
          );
        })}
      <OrbitControls
        makeDefault
        target={[0, 3.2, 0]}
        enablePan={false}
        minDistance={7}
        maxDistance={24}
        maxPolarAngle={Math.PI / 2.05}
      />
    </>
  );
}

export function CottageModelPreview({
  configuration,
  catalogue,
  onProgress,
  onLoaded,
}: {
  configuration: CottageConfiguration;
  catalogue: ItemCatalogueEntry[];
  onProgress: (progress: number) => void;
  onLoaded: () => void;
}) {
  return (
    <Canvas
      camera={{ position: [12, 9, 15], fov: 40 }}
      dpr={[1, 1.5]}
      shadows
      gl={{ antialias: true, outputColorSpace: THREE.SRGBColorSpace }}
      aria-label="Interactive 3D preview of your fixed Polyfork cottage"
    >
      <Suspense fallback={null}>
        <CottageWorld
          configuration={configuration}
          catalogue={catalogue}
          onProgress={onProgress}
          onLoaded={onLoaded}
        />
      </Suspense>
    </Canvas>
  );
}
