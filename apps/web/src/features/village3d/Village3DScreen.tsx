import { TrophyShowcase } from "../leaderboard/TrophyShowcase.js";
import { VillageProgress } from "./VillageProgress.js";
import type { TreeState } from "@frostbound/contracts";
import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ErrorInfo,
  type PointerEvent,
  type ReactNode,
  lazy,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  PerformanceMonitor,
  useAnimations,
  useGLTF,
  useProgress,
  useTexture,
} from "@react-three/drei";
import {
  Box3,
  Group,
  Color,
  Mesh,
  NoToneMapping,
  Raycaster,
  SRGBColorSpace,
  type InstancedMesh,
  type Object3D,
  type PerspectiveCamera,
  Vector3,
} from "three";
import type {
  LeaderboardSnapshot,
  PlayerInventorySnapshot,
  ResourceBalance,
} from "@frostbound/contracts";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  FOCUSED_ENVIRONMENT_ASSETS,
  isFocusedLocation,
  locationAssetUrls,
  polyforkAssetUrl,
  type FocusedLocationId,
} from "./focusedEnvironments.js";
import {
  WISH_SUBMITTED_EVENT,
  environmentForFeaturePath,
  environmentKey,
  featureSurfaceForPath,
  type RoomEnvironmentId,
  type SceneEnvironment,
} from "./environments.js";
import { FeatureSurface } from "./FeatureSurface.js";
import { PlayerIdRow } from "./PlayerIdRow.js";
import { PlayerRing } from "./PlayerRing.js";
import {
  RoomEnvironment,
  WorldHotspotProjector,
  useReducedMotion,
  type WorldHotspotSpec,
  type InventoryDisplayItem,
  type RoomWorldData,
} from "./RoomEnvironment.js";
import { ROOM_COMPOSITIONS, roomAssetUrls } from "./roomCompositions.js";
import { ADDITION_URLS } from "./villageAdditions.js";
import {
  PROP_MODEL_URLS,
  PROP_URLS,
  SCENE_URL,
  buildTown,
} from "./townScene.js";
import {
  animatedNodeNames,
  bakeStatic,
  unhideBaked,
  type Baked,
} from "./bakeStatic.js";
import { Villagers } from "./npc/Villagers.js";
import { FrostyActor, FROSTY_URL, FROSTY_SPOT } from "../frosty/FrostyActor.js";
import { FrostyGuide } from "../frosty/FrostyGuide.js";
import { FrostyMailButton } from "../frosty/FrostyNews.js";
import { useFrosty } from "../frosty/useFrosty.js";
import {
  Atmosphere,
  type AtmosphereListener,
  type LampSpot,
} from "./atmosphere/Atmosphere.js";
import { villageFraming, villageOffset } from "./atmosphere/framing.js";
import { ensureMoveInputs } from "./moveInput.js";
import { addNightGlow } from "./atmosphere/glow.js";
import { Landscape, measureRim } from "./atmosphere/Landscape.js";
import { avatarLook } from "../profile/avatars.js";
import {
  FOCUSED_ENVIRONMENT_COMPOSITIONS,
  type EnvironmentPlacement,
} from "./environmentCompositions.js";
import type { ActivitiesApi } from "../activities/api.js";
import {
  IdleReindeer,
  PASTIMES,
  PastimeHud,
  PastimeScene,
  preloadPastime,
  type Session,
} from "../pastimes/index.js";
import { shopFor } from "../shops/products.js";
import { ShopPanel } from "../shops/ShopPanel.js";
import { ShopScene } from "../shops/ShopScene.js";
import { createShopStore, type ShopState } from "../shops/store.js";
import { useStore, type Store } from "../pastimes/store.js";
import type { QuestApi } from "../quests/api.js";
import { QuestBoard } from "../quests/QuestBoard.js";
import { LocationBanner } from "./LocationBanner.js";
import {
  setGraphicsPreference,
  stepGraphicsDown,
  useGraphics,
  type GraphicsPreference,
} from "./graphics.js";
import { localityFor } from "../quests/localities.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import {
  canOccupy,
  movementDirection,
  type MovementInput,
} from "./navigation.js";
import {
  INITIAL_VILLAGE_LOCATION_INTERACTION_STATE,
  VILLAGE_LOCATIONS,
  activateNearbyVillageLocation,
  findNearbyVillageLocation,
  navigateToVillageLocation,
  villageLocationInteractionReducer,
  type ResolvedVillageLocation,
  type VillageLocationId,
} from "./locations.js";
import { guideEntries, type Destination } from "./destinations.js";
import {
  GLOW,
  UNAVAILABLE_MESSAGE,
  isLocationLocked,
  hotspotState,
  showsProp,
  type HotspotState,
  type VillageStage,
} from "./stages/stages.js";
import {
  closedBoards,
  darken,
  dressTree,
  siteMarker,
} from "./stages/stageScene.js";
import { Finale } from "./stages/Finale.js";
import { DecorationLayer } from "./decor/DecorationLayer.js";
import { Searchlights } from "./decor/Searchlights.js";
import { BrandSigns } from "./branding/BrandSigns.js";
import { buildLayout } from "./decor/layout.js";
import { layoutInput } from "./decor/input.js";
import { decorProgress } from "./decor/progress.js";
import { crowdFor, progressOf, type CommunityProgress } from "./npc/crowd.js";
import { initialStage } from "./stages/StageSwitcher.js";
import { stageGlow } from "./atmosphere/glow.js";
import { MusicMenu } from "../music/MusicMenu.js";
import { music } from "../music/music.js";
import "./village-3d.css";
import {
  ProfileRoomAvatar,
  SceneAvatar,
  WalkingAvatar,
} from "../avatar/SceneAvatar.js";
import { CottageFraming, CottageHud } from "../cottage/CottageHud.js";
import { ExteriorSlots } from "../cottage/ExteriorSlots.js";
import InteriorScene from "../cottage/InteriorScene.js";
import { cottageStore } from "../cottage/store.js";
import { appearanceStore } from "../avatar/store.js";
import { readJoystick } from "./joystick.js";
import {
  isPhoneNow,
  releaseLandscapeLock,
  requestLandscapeLock,
  useMobileLayout,
} from "./mobileLayout.js";
import { RotateDeviceOverlay } from "./RotateDeviceOverlay.js";

const DressingRoom = lazy(() => import("../avatar/DressingRoom.js"));

const EYE_HEIGHT = 1.55;
const MOVEMENT_SPEED = 4;
const KEY_MOVEMENT: Record<string, keyof MovementInput | "backward" | "left"> =
  {
    w: "forward",
    ArrowUp: "forward",
    s: "backward",
    ArrowDown: "backward",
    a: "left",
    ArrowLeft: "left",
    d: "strafe",
    ArrowRight: "strafe",
  };

interface NavigationData {
  terrain: Object3D;
  bounds: Box3;
  obstacles: Box3[];
  raycaster: Raycaster;
}

type HotspotElements = Partial<
  Record<VillageLocationId, HTMLButtonElement | null>
>;

function groundHeight(
  data: NavigationData,
  x: number,
  z: number,
): number | null {
  if (
    x < data.bounds.min.x ||
    x > data.bounds.max.x ||
    z < data.bounds.min.z ||
    z > data.bounds.max.z
  ) {
    return null;
  }
  data.raycaster.set(
    new Vector3(x, data.bounds.max.y + 24, z),
    new Vector3(0, -1, 0),
  );
  const hit = data.raycaster.intersectObject(data.terrain, true)[0];
  return hit?.point.y ?? null;
}

function chooseSpawn(data: NavigationData): Vector3 {
  // `?at=x,z` starts somewhere else, for previews. Development builds only.
  const at = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get("at")?.split(",")
    : undefined;
  const candidates: readonly [number, number][] = [
    ...(at ? [[Number(at[0]), Number(at[1])] as [number, number]] : []),
    [3, 9],
    [0, 9],
    [6, 6],
    [-3, 9],
    [0, 14],
    [9, 0],
  ];
  for (const [x, z] of candidates) {
    const y = groundHeight(data, x, z);
    if (y === null) continue;
    const position = new Vector3(x, y, z);
    if (canOccupy(position, data.bounds, data.obstacles)) return position;
  }
  throw new Error(
    "No clear starting point could be found on the village terrain.",
  );
}

function OriginalScene({
  stage,
  crowdProgress,
  focused,
  onNearbyLocationChange,
  hotspotElements,
  frosty,
  reducedMotion,
  onAtmosphere,
}: {
  stage: VillageStage | null;
  /** How far the community has come; sets how many villagers there are. */
  crowdProgress: CommunityProgress | null;
  reducedMotion: boolean;
  onAtmosphere: AtmosphereListener;
  frosty: Omit<
    Parameters<typeof FrostyActor>[0],
    "groundY" | "playerPosition" | "target" | "visible"
  > & { enabled: boolean; targetId: VillageLocationId | null };
  focused: boolean;
  onNearbyLocationChange: (id: VillageLocationId | null) => void;
  hotspotElements: { current: HotspotElements };
}) {
  const { scene, animations } = useGLTF(SCENE_URL);
  const { actions } = useAnimations(animations, scene);
  const additionModels = useGLTF(ADDITION_URLS);
  const propModels = useGLTF(PROP_URLS);
  const town = useMemo(
    () =>
      buildTown(
        scene,
        additionModels.map((model) => model.scene),
        Object.fromEntries(
          Object.keys(PROP_MODEL_URLS).map((name, i) => [
            name,
            propModels[i]!.scene,
          ]),
        ),
        stage,
      ),
    [additionModels, propModels, scene, stage],
  );
  const { nav, additions, props, locations, cast, extras } = town;
  // Each stage builds its own ground; let the last one go.
  useEffect(
    () => () =>
      town.ground.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      }),
    [town],
  );
  const frostyY = useMemo(() => {
    const [x, z] = FROSTY_SPOT;
    const y = groundHeight(nav, x, z) ?? 0;
    nav.obstacles.push(
      new Box3(
        new Vector3(x - 0.6, y, z - 0.4),
        new Vector3(x + 0.6, y + 1.8, z + 0.4),
      ),
    );
    return y;
  }, [nav]);
  // Where the decorations go: the free ground this stage's village leaves.
  const decorLayout = useMemo(() => {
    const heights = new Map<string, number>();
    return buildLayout(
      layoutInput({
        obstacles: nav.obstacles,
        footprints: town.footprints,
        doors: town.doors,
        open: (x, z) =>
          canOccupy(new Vector3(x, 0, z), nav.bounds, nav.obstacles),
        groundY: (x, z) => {
          const key = `${Math.round(x)},${Math.round(z)}`;
          let y = heights.get(key);
          if (y === undefined) {
            y = groundHeight(nav, x, z) ?? 0;
            heights.set(key, y);
          }
          return y;
        },
      }),
    );
  }, [nav, town.doors]);
  // The same questions the decorations ask, for the signs: where may a post
  // stand, and how high is the ground there.
  const openAt = useMemo(
    () => (x: number, z: number) =>
      canOccupy(new Vector3(x, 0, z), nav.bounds, nav.obstacles),
    [nav],
  );
  const groundAt = useMemo(
    () => (x: number, z: number) => groundHeight(nav, x, z) ?? 0,
    [nav],
  );
  const { rim, lamps } = useMemo(() => {
    for (const root of [scene, additions, props, extras]) {
      addNightGlow(root);
      root.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
      });
    }
    const posts: LampSpot[] = props.children
      .filter((child) => child.name === "garland-lamp-post" && child.visible)
      .map((post) => post.getWorldPosition(new Vector3()));
    return { rim: measureRim(nav.terrain), lamps: posts };
  }, [additions, extras, nav, props, scene]);
  // Hundreds of static meshes become a few dozen draw calls. Figures that
  // walk or animate stay as they are. Baked in an effect, so a development
  // remount frees and rebuilds it instead of leaving it empty.
  const [baked, setBaked] = useState<Baked | null>(null);
  useLayoutEffect(() => {
    const moving = animatedNodeNames(animations);
    for (const root of [scene, additions, props]) unhideBaked(root);
    const next = bakeStatic(
      [scene, additions, props],
      (node) => moving.has(node.name) || node.userData.cast !== undefined,
    );
    setBaked(next);
    return () => next.release();
  }, [additions, animations, props, scene]);
  const spawn = useMemo(() => chooseSpawn(nav), [nav]);
  const controls = useRef<OrbitControlsImpl>(null);
  const position = useRef(spawn.clone());
  const nearbyLocationId = useRef<VillageLocationId | null>(null);
  const desiredTarget = useRef(new Vector3());
  const targetShift = useRef(new Vector3());
  const savedView = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const { camera, size } = useThree();
  // A phone is mobile in landscape too, where it is wider than 760 px.
  const mobile = size.width <= 760 || isPhoneNow();
  const { profile } = useGraphics();
  const framing = villageFraming();
  const framedDistance = useRef(framing.distance);
  useEffect(() => {
    const idle = actions.Idle;
    idle?.reset().fadeIn(0.35).play();
    return () => {
      idle?.fadeOut(0.2);
      idle?.stop();
    };
  }, [actions]);

  useEffect(() => {
    const target = spawn.clone().add(new Vector3(0, EYE_HEIGHT, 0));
    // `?zoom=18` previews a closer camera. Development builds only.
    const closer = import.meta.env.DEV
      ? Number(new URLSearchParams(window.location.search).get("zoom"))
      : 0;
    const offset = new Vector3(
      ...villageOffset(closer || framedDistance.current),
    );
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    // Same fixed view at every spawn (first load, and after a respawn).
  }, [camera, spawn]);

  // Development only: the same camera, over any spot, for comparing stages.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as { __view?: unknown }).__view = (
      x: number,
      z: number,
      distance = framedDistance.current,
    ) => {
      const target = new Vector3(x, EYE_HEIGHT, z);
      position.current.set(x, groundHeight(nav, x, z) ?? 0, z);
      camera.position.copy(target).add(new Vector3(...villageOffset(distance)));
      camera.lookAt(target);
      controls.current?.target.copy(target);
      controls.current?.update();
    };
  }, [camera, nav]);

  // Development only: where the camera is and where the player appears on
  // screen (-1 to 1 from the centre), so the framing can be checked.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as { __cameraState?: unknown }).__cameraState = () => {
      const head = position.current.clone();
      head.y += EYE_HEIGHT;
      head.project(camera);
      return {
        distance: camera.position.distanceTo(
          controls.current?.target ?? position.current,
        ),
        azimuth: Math.atan2(
          camera.position.x - (controls.current?.target.x ?? 0),
          camera.position.z - (controls.current?.target.z ?? 0),
        ),
        screen: [head.x, head.y],
        player: position.current.toArray(),
      };
    };
  }, [camera]);

  // Development only: any camera at all, for looking at the sky.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as { __camera?: unknown }).__camera = (
      from: [number, number, number],
      to: [number, number, number],
    ) => {
      if (controls.current) controls.current.enabled = false;
      camera.position.set(...from);
      camera.lookAt(...to);
    };
  }, [camera]);

  // Rotating a phone or resizing keeps the same share of the village in view.
  useEffect(() => {
    const ratio = framing.distance / framedDistance.current;
    framedDistance.current = framing.distance;
    const target = controls.current?.target;
    if (ratio === 1 || !target || savedView.current) return;
    camera.position.sub(target).multiplyScalar(ratio).add(target);
  }, [camera, framing.distance]);

  // Shift the lens up so the horizon shows without tilting the village away.
  useEffect(() => {
    const lens = camera as PerspectiveCamera;
    if (focused) return;
    const { width, height } = size;
    lens.setViewOffset(
      width,
      height,
      0,
      -height * framing.skyShift,
      width,
      height,
    );
    return () => lens.clearViewOffset();
  }, [camera, focused, framing.skyShift, size]);

  useEffect(() => {
    if (focused) {
      if (!savedView.current) {
        savedView.current = {
          position: camera.position.clone(),
          target: controls.current?.target.clone() ?? new Vector3(),
        };
      }
      if (controls.current) controls.current.enabled = false;
      return;
    }
    if (savedView.current) {
      camera.position.copy(savedView.current.position);
      camera.lookAt(savedView.current.target);
      if (controls.current) {
        controls.current.target.copy(savedView.current.target);
        controls.current.enabled = true;
        controls.current.update();
      }
      savedView.current = null;
    } else if (controls.current) {
      controls.current.enabled = true;
    }
  }, [camera, focused]);

  useFrame((state, delta) => {
    const current = position.current;
    if (!focused) {
      const input = state.gl.domElement.dataset;
      const forward =
        Number(input.moveForward ?? 0) - Number(input.moveBackward ?? 0);
      const strafe = Number(input.moveRight ?? 0) - Number(input.moveLeft ?? 0);
      if (forward || strafe) {
        const cameraDirection = new Vector3();
        camera.getWorldDirection(cameraDirection);
        const direction = movementDirection(cameraDirection, {
          forward: Math.max(-1, Math.min(1, forward)),
          strafe: Math.max(-1, Math.min(1, strafe)),
        });
        const step = Math.min(delta, 0.05) * MOVEMENT_SPEED;
        const tryMove = (x: number, z: number) => {
          const y = groundHeight(nav, x, z);
          if (y === null) return;
          const candidate = new Vector3(x, y, z);
          if (canOccupy(candidate, nav.bounds, nav.obstacles))
            current.copy(candidate);
        };
        tryMove(current.x + direction.x * step, current.z);
        tryMove(current.x, current.z + direction.z * step);
      }
    }

    if (!focused) {
      const nearby = findNearbyVillageLocation(current, locations);
      if (nearby !== nearbyLocationId.current) {
        nearbyLocationId.current = nearby;
        onNearbyLocationChange(nearby);
      }
    }

    if (!focused && controls.current) {
      const target = desiredTarget.current.set(
        current.x,
        current.y + EYE_HEIGHT,
        current.z,
      );
      const shift = targetShift.current
        .copy(target)
        .sub(controls.current.target);
      if (shift.lengthSq() > 0.000001) {
        shift.multiplyScalar(1 - Math.exp(-7 * Math.min(delta, 0.1)));
        controls.current.target.add(shift);
        camera.position.add(shift);
        controls.current.update();
      }
    }
  });

  return (
    <>
      {!focused && (
        <>
          <Atmosphere
            stage={stage ?? 1}
            reducedMotion={reducedMotion}
            mobile={mobile}
            shadowRadius={56}
            lamps={lamps}
            onChange={onAtmosphere}
          />
          <Landscape
            rim={rim}
            trees={Math.round((mobile ? 320 : 700) * profile.trees)}
          />
        </>
      )}
      <primitive object={town.ground} dispose={null} visible={!focused} />
      <primitive object={scene} dispose={null} visible={!focused} />
      <primitive object={additions} dispose={null} visible={!focused} />
      <primitive object={props} dispose={null} visible={!focused} />
      {baked && (
        <primitive object={baked.group} dispose={null} visible={!focused} />
      )}
      <primitive object={extras} dispose={null} visible={!focused} />
      <Suspense fallback={null}>
        <DecorationLayer
          layout={decorLayout}
          progress={decorProgress(stage, crowdProgress)}
          visible={!focused}
        />
      </Suspense>
      <BrandSigns
        stage={stage ?? 1}
        progress={decorProgress(stage, crowdProgress)}
        posts={decorLayout.posts}
        open={openAt}
        groundY={groundAt}
        visible={!focused}
      />
      <Searchlights
        lights={decorLayout.searchlights}
        progress={decorProgress(stage, crowdProgress)}
        visible={!focused}
        mobile={mobile}
        reducedMotion={reducedMotion}
      />
      {stage === 4 && !focused && (
        <Finale mobile={mobile} reducedMotion={reducedMotion} />
      )}
      <LocationHotspotProjector
        locations={locations}
        hotspotElements={hotspotElements}
      />
      <OrbitControls
        ref={controls}
        enabled={!focused}
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        minDistance={4}
        maxDistance={175}
        minPolarAngle={0.12}
        maxPolarAngle={Math.PI * 0.44}
        rotateSpeed={0.55}
        zoomSpeed={0.8}
        screenSpacePanning={false}
      />
      <NavigationSurface />
      <Suspense fallback={null}>
        <WalkingAvatar position={position} visible={!focused} />
        <PlayerRing
          position={position}
          groundAt={(x, z) => groundHeight(nav, x, z)}
          visible={!focused}
          reducedMotion={reducedMotion}
        />
        <Villagers
          figures={cast}
          stage={stage}
          goal={crowdProgress ? crowdFor(crowdProgress, mobile) : null}
          nav={nav}
          doors={town.doors}
          playerPosition={position}
          mobile={mobile}
          visible={!focused}
          reducedMotion={reducedMotion}
        />
      </Suspense>
      {frosty.enabled && (
        <Suspense fallback={null}>
          <FrostyActor
            {...frosty}
            groundY={frostyY}
            playerPosition={position}
            target={
              locations.find(
                ({ location }) => location.id === frosty.targetId,
              ) ?? null
            }
            visible={!focused}
          />
        </Suspense>
      )}
    </>
  );
}

function FramedPolyforkModel({
  locationId,
  children,
  frameRadius,
  targetY,
  reducedMotion,
  onAtmosphere,
  busy,
}: {
  /** An activity is running the camera. */
  busy: boolean;
  onAtmosphere: AtmosphereListener;
  locationId: FocusedLocationId;
  children: ReactNode;
  frameRadius: number;
  targetY: number;
  reducedMotion: boolean;
}) {
  const asset = FOCUSED_ENVIRONMENT_ASSETS[locationId];
  const camera = useThree((state) => state.camera);
  const controls = useRef<OrbitControlsImpl>(null);
  const transitionComplete = useRef(false);
  const destination = useMemo(
    // The rink is flat, so look down on it enough to see over the snow.
    () =>
      new Vector3(
        0,
        targetY + frameRadius * (locationId === "ice-rink" ? 1.3 : 0.42),
        frameRadius * (locationId === "ice-rink" ? 1.8 : 2.4),
      ),
    [frameRadius, targetY, locationId],
  );
  const target = useMemo(() => new Vector3(0, targetY, 0), [targetY]);

  useFrame((_, delta) => {
    if (busy) {
      // Re-frame the close-up once the activity ends.
      transitionComplete.current = false;
      return;
    }
    if (transitionComplete.current) return;
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-4.5 * Math.min(delta, 0.1));
    camera.position.lerp(destination, alpha);
    if (controls.current) {
      controls.current.target.lerp(target, alpha);
      controls.current.update();
    }
    if (
      camera.position.distanceToSquared(destination) < 0.0025 &&
      (!controls.current ||
        controls.current.target.distanceToSquared(target) < 0.0025)
    ) {
      transitionComplete.current = true;
    }
  });

  return (
    <>
      <FocusedSurroundings
        reducedMotion={reducedMotion}
        onAtmosphere={onAtmosphere}
      />
      <group
        name={`focused-environment-${locationId}`}
        userData={{ asset: asset.file }}
      >
        {children}
      </group>
      {!busy && (
        <OrbitControls
          ref={controls}
          makeDefault
          enableDamping
          dampingFactor={0.08}
          enablePan
          minDistance={Math.max(2, frameRadius * 0.7)}
          maxDistance={Math.max(32, frameRadius * 6)}
          maxPolarAngle={Math.PI / 1.95}
        />
      )}
    </>
  );
}

/** Sky and snowfields around a close-up, fitted to its terrain tile. */
function FocusedSurroundings({
  reducedMotion,
  onAtmosphere,
}: {
  reducedMotion: boolean;
  onAtmosphere: AtmosphereListener;
}) {
  const { scene } = useGLTF(polyforkAssetUrl("terrain.glb"));
  // A phone is mobile in landscape too, where it is wider than 760 px.
  const narrow = useThree((state) => state.size.width <= 760);
  const mobile = narrow || isPhoneNow();
  const { profile } = useGraphics();
  const rim = useMemo(() => {
    const tile = scene.clone(true);
    tile.position.set(0.4, -0.35, 0);
    tile.scale.setScalar(0.36);
    return measureRim(tile);
  }, [scene]);
  return (
    <>
      <Atmosphere
        reducedMotion={reducedMotion}
        mobile={mobile}
        shadowRadius={14}
        onChange={onAtmosphere}
      />
      <Landscape
        rim={rim}
        trees={Math.round((mobile ? 120 : 240) * profile.trees)}
        openFront
      />
    </>
  );
}

function FocusedEnvironmentPlacement({
  placement,
  state = "open",
  stage,
}: {
  placement: EnvironmentPlacement;
  /** The hotspot's state at this stage; only for the building itself. */
  state?: HotspotState;
  stage: VillageStage | null;
}) {
  const { scene } = useGLTF(polyforkAssetUrl(placement.file));
  const model = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    addNightGlow(clone);
    if (placement.file === "village-christmas-tree.glb" && state === "open")
      clone.add(dressTree(clone, stage));
    if (state !== "closed" && state !== "site") return clone;
    const holder = new Group();
    clone.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(clone);
    const door: [number, number] = [0, bounds.max.z + 1];
    if (state === "site") return holder.add(siteMarker(bounds, door));
    darken(clone);
    return holder.add(clone, closedBoards(bounds, door));
  }, [scene, state, stage, placement.file]);
  const rotation = (placement.rotation ?? [0, 0, 0]).map(
    (degrees) => (degrees * Math.PI) / 180,
  ) as [number, number, number];
  return (
    <primitive
      object={model}
      position={placement.position}
      rotation={rotation}
      scale={placement.scale ?? 1}
      dispose={null}
    />
  );
}

const noSubscription = () => () => {};

function FocusedEnvironment({
  shopStore,
  session,
  onStart,
  locationId,
  stage,
  reducedMotion,
  onAtmosphere,
}: {
  /** Set when this close-up is a shop. */
  shopStore: Store<ShopState> | null;
  /** The free activity in progress here, if any. */
  session: Session | null;
  onStart: () => void;
  locationId: FocusedLocationId;
  stage: VillageStage | null;
  reducedMotion: boolean;
  onAtmosphere: AtmosphereListener;
}) {
  const shop = shopFor(locationId);
  const browsing = useSyncExternalStore(
    shopStore?.subscribe ?? noSubscription,
    () => shopStore?.get().open ?? false,
    () => false,
  );
  const composition = FOCUSED_ENVIRONMENT_COMPOSITIONS[locationId];
  const placements = [
    {
      ...FOCUSED_ENVIRONMENT_ASSETS[locationId],
      position: [0, 0, 0] as const,
      scale: composition.mainScale ?? 1,
    },
    ...composition.placements.filter(
      ({ file }) =>
        showsProp(stage, file) &&
        // The stable's reindeer are drawn alive instead of as still copies.
        !(locationId === "reindeer-stable" && file === "reindeer.glb"),
    ),
  ];
  return (
    <FramedPolyforkModel
      locationId={locationId}
      frameRadius={composition.frameRadius}
      targetY={composition.targetY}
      reducedMotion={reducedMotion}
      onAtmosphere={onAtmosphere}
      busy={session !== null || browsing}
    >
      {session && <PastimeScene session={session} />}
      {locationId === "your-cottage" && <ExteriorSlots />}
      {/* The rink draws the player as the skater itself. */}
      {!browsing && !(session && locationId === "ice-rink") && (
        <SceneAvatar
          position={[
            composition.frameRadius * 0.3,
            locationId === "reindeer-stable" ? 0.65 : 0,
            composition.frameRadius *
              // In front of the rink boards rather than among them.
              (locationId === "ice-rink" ? 0.7 : 0.42),
          ]}
        />
      )}
      {shop && shopStore && <ShopScene shop={shop} store={shopStore} />}
      {!session &&
        locationId === "reindeer-stable" &&
        showsProp(stage, "reindeer") && <IdleReindeer />}
      {placements.map((placement, index) => {
        const model = (
          <FocusedEnvironmentPlacement
            key={`${placement.file}-${index}`}
            placement={placement}
            stage={stage}
            {...(index === 0 ? { state: hotspotState(stage, locationId) } : {})}
          />
        );
        // Only the place's own building answers a tap, and only where a tap
        // starts something: a shop is entered with its "Browse the shop"
        // button alone, and props and scenery around it never take clicks.
        if (index !== 0 || shop || session || browsing) return model;
        if (!PASTIMES[locationId] && locationId !== "your-cottage")
          return model;
        return (
          <group
            key={`${placement.file}-${index}`}
            onClick={(event) => {
              if (event.delta > 6) return;
              event.stopPropagation();
              onStart();
            }}
          >
            {model}
          </group>
        );
      })}
    </FramedPolyforkModel>
  );
}

function LocationHotspotProjector({
  locations,
  hotspotElements,
}: {
  locations: readonly ResolvedVillageLocation[];
  hotspotElements: { current: HotspotElements };
}) {
  const { camera, size } = useThree();
  const projected = useRef(new Vector3());

  useFrame(() => {
    for (const { location, labelPoint } of locations) {
      const element = hotspotElements.current[location.id];
      if (!element) continue;
      const point = projected.current.copy(labelPoint).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const visible =
        point.z >= -1 &&
        point.z <= 1 &&
        x >= 0 &&
        x <= size.width &&
        y >= 0 &&
        y <= size.height;
      element.style.visibility = visible ? "visible" : "hidden";
      if (visible) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
        element.style.zIndex = String(Math.round((1 - point.z) * 100));
      }
    }
  });

  return null;
}

function LocationHotspots({
  hotspotElements,
  nearbyLocationId,
  selectedLocationId,
  guidedLocationId,
  onSelect,
}: {
  guidedLocationId: VillageLocationId | null;
  hotspotElements: { current: HotspotElements };
  nearbyLocationId: VillageLocationId | null;
  selectedLocationId: VillageLocationId | null;
  onSelect: (id: VillageLocationId) => void;
}) {
  return (
    <div
      className="fb-3d-hotspots"
      role="group"
      aria-label="Village location hotspots"
    >
      {VILLAGE_LOCATIONS.map((location) => (
        <button
          key={location.id}
          ref={(element) => {
            hotspotElements.current[location.id] = element;
          }}
          type="button"
          className={[
            "fb-3d-hotspot",
            nearbyLocationId === location.id ? "is-nearby" : "",
            selectedLocationId === location.id ? "is-selected" : "",
            guidedLocationId === location.id ? "is-guided" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          data-location-id={location.id}
          aria-pressed={selectedLocationId === location.id}
          aria-label={`${location.label}: ${location.description}`}
          onClick={() => onSelect(location.id)}
        >
          <span className="fb-3d-hotspot__marker" aria-hidden="true">
            ✦
          </span>
          <span className="fb-3d-hotspot__label">{location.label}</span>
        </button>
      ))}
    </div>
  );
}

export function VillageGameplayTools({
  spacesApi,
  activitiesApi,
  onNavigate,
  onInventory,
  onOpen,
  isStaff,
  isLocked,
}: {
  spacesApi: PlayerSpacesApi;
  activitiesApi: ActivitiesApi;
  onNavigate: (path: string) => void;
  onInventory: () => void;
  onOpen: (locationId: VillageLocationId) => void;
  isStaff?: boolean;
  /** Places that cannot be entered yet are marked in the guide. */
  isLocked?: (locationId: string) => boolean;
}) {
  const [balances, setBalances] = useState<ResourceBalance[] | null>(null);
  const [inventory, setInventory] = useState<PlayerInventorySnapshot | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const guide = useRef<HTMLDetailsElement>(null);
  const travel = (destination: Destination) => {
    if (guide.current) guide.current.open = false;
    // A place is entered exactly as its hotspot on the map enters it.
    if (destination.hotspot) onOpen(destination.hotspot);
    else onNavigate(destination.path);
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [activityList, owned] = await Promise.all([
          activitiesApi.listActivities(),
          spacesApi.getInventory(),
        ]);
        if (!active) return;
        setBalances(activityList.balances);
        setInventory(owned);
        setError(null);
      } catch (cause) {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Your village account summary could not be loaded.",
          );
      }
    };
    void load();
    const reload = () => setRefresh((value) => value + 1);
    const timer = window.setInterval(reload, 30_000);
    // A quest reward shows in the counters straight away.
    window.addEventListener("fb:rewards", reload);
    return () => {
      window.removeEventListener("fb:rewards", reload);
      active = false;
      window.clearInterval(timer);
    };
  }, [activitiesApi, refresh, spacesApi]);

  const snowflakes =
    balances === null
      ? null
      : (balances.find((balance) => balance.resource === "snowflakes")
          ?.quantity ?? 0);
  const ownedItemCount = inventory?.ownedItems.reduce(
    (total, item) => total + item.quantity,
    0,
  );

  return (
    <div className="fb-3d-gameplay-tools">
      <div
        className="fb-3d-account-summary"
        role="group"
        aria-label="Your village account"
      >
        <span aria-live="polite">
          ❄ <span className="fb-hud-word">Snowflakes:</span>{" "}
          {snowflakes === null
            ? error
              ? "Unavailable"
              : "Loading…"
            : snowflakes}
        </span>
        <button
          type="button"
          onClick={onInventory}
          aria-label={`Inventory: ${
            ownedItemCount === undefined
              ? error
                ? "Unavailable"
                : "Loading…"
              : ownedItemCount
          }`}
        >
          <span aria-hidden="true">🎁</span>{" "}
          <span className="fb-hud-word">Inventory:</span>{" "}
          {ownedItemCount === undefined
            ? error
              ? "Unavailable"
              : "Loading…"
            : ownedItemCount}
        </button>
      </div>
      {error && (
        <p className="fb-3d-gameplay-error" role="status">
          Account summary unavailable. {error}
        </p>
      )}
      <details ref={guide} className="fb-3d-inworld-menu" data-menu>
        <summary>Village guide</summary>
        <nav className="fb-3d-feature-nav" aria-label="Village features">
          {guideEntries({ isStaff: !!isStaff }).map((destination) => (
            <button
              type="button"
              key={destination.id}
              data-destination={destination.id}
              {...(destination.hotspot && isLocked?.(destination.hotspot)
                ? { "data-locked": "true", "aria-disabled": true }
                : {})}
              onClick={() => travel(destination)}
            >
              {destination.hotspot && isLocked?.(destination.hotspot)
                ? `🔒 ${destination.name}`
                : destination.name}
            </button>
          ))}
        </nav>
      </details>
    </div>
  );
}

function NavigationSurface() {
  const { gl } = useThree();
  useEffect(() => {
    gl.domElement.setAttribute(
      "aria-label",
      "3D village. Use WASD or arrow keys to walk, drag to look around, and the touch pad on phones.",
    );
    ensureMoveInputs(gl.domElement.dataset);
  }, [gl]);
  return null;
}

function SceneLoading() {
  const { active, progress, loaded, total } = useProgress();
  if (!active) return null;
  return (
    <div className="fb-3d-status" role="status" aria-live="polite">
      <span className="fb-3d-status__spinner" aria-hidden="true" />
      <strong>
        {active ? "Unpacking the village…" : "Preparing the world…"}
      </strong>
      <span>
        {Math.round(progress)}%
        {total > 0 ? ` · ${loaded} of ${total} files` : ""}
      </span>
    </div>
  );
}

class SceneErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Failed to load the original village scene.", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fb-3d-error" role="alert">
          <strong>The 3D view could not be loaded.</strong>
          <span>{this.state.error.message}</span>
          <button type="button" onClick={this.props.onRetry}>
            Retry loading
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function TouchJoystick({
  onChange,
}: {
  onChange: (x: number, y: number) => void;
}) {
  const [thumb, setThumb] = useState({ x: 0, y: 0 });
  // The one finger that owns the stick; any other touch is ignored.
  const active = useRef<number | null>(null);

  const update = useCallback(
    (event: PointerEvent<HTMLButtonElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      // The thumb is 45% of the base, so the travel that keeps it inside is
      // 27.5% of the base on each side of the centre.
      const radius = Math.max(1, rect.width * 0.275);
      const reading = readJoystick(
        event.clientX - (rect.left + rect.width / 2),
        event.clientY - (rect.top + rect.height / 2),
        radius,
      );
      setThumb({ x: reading.thumbX * radius, y: reading.thumbY * radius });
      onChange(reading.x, reading.y);
    },
    [onChange],
  );

  const stop = useCallback(() => {
    active.current = null;
    setThumb({ x: 0, y: 0 });
    onChange(0, 0);
  }, [onChange]);

  // A finger that vanishes without a pointer-up (focus lost, tab hidden, the
  // phone rotated, the stick removed) must not leave the player walking.
  useEffect(() => {
    const release = () => {
      if (active.current !== null) stop();
    };
    const hidden = () => {
      if (document.hidden) release();
    };
    const portrait = window.matchMedia?.("(orientation: portrait)");
    window.addEventListener("blur", release);
    window.addEventListener("orientationchange", release);
    document.addEventListener("visibilitychange", hidden);
    portrait?.addEventListener("change", release);
    return () => {
      window.removeEventListener("blur", release);
      window.removeEventListener("orientationchange", release);
      document.removeEventListener("visibilitychange", hidden);
      portrait?.removeEventListener("change", release);
      onChange(0, 0);
    };
  }, [onChange, stop]);

  const own = (event: PointerEvent<HTMLButtonElement>) =>
    event.pointerId === active.current;

  return (
    <button
      type="button"
      className="fb-3d-joystick"
      aria-label="Touch movement control"
      data-active={thumb.x !== 0 || thumb.y !== 0 ? "true" : undefined}
      onPointerDown={(event) => {
        // Never let a stick touch reach the scene or its camera controls.
        event.preventDefault();
        event.stopPropagation();
        if (active.current !== null) return;
        active.current = event.pointerId;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          active.current = null;
          return;
        }
        update(event);
      }}
      onPointerMove={(event) => {
        if (!own(event)) return;
        event.stopPropagation();
        update(event);
      }}
      onPointerUp={(event) => {
        if (own(event)) stop();
      }}
      onPointerCancel={(event) => {
        if (own(event)) stop();
      }}
      onLostPointerCapture={(event) => {
        if (own(event)) stop();
      }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span
        className="fb-3d-joystick__thumb"
        style={{ transform: `translate(${thumb.x}px, ${thumb.y}px)` }}
      />
    </button>
  );
}

export interface VillageWorldApi {
  getLeaderboard(): Promise<LeaderboardSnapshot>;
}

function errorFree<T>(promise: Promise<T>): Promise<T | null> {
  return promise.catch(() => null);
}

/** Live data shown as objects in the active room (read-only dressing). */
function useRoomWorldData({
  room,
  refreshKey,
  avatarId,
  spacesApi,
  activitiesApi,
  worldApi,
}: {
  room: RoomEnvironmentId | null;
  refreshKey: number;
  avatarId: string;
  spacesApi: PlayerSpacesApi | undefined;
  activitiesApi: ActivitiesApi | undefined;
  worldApi: VillageWorldApi | undefined;
}): RoomWorldData {
  const [leaderboard, setLeaderboard] = useState<LeaderboardSnapshot | null>(
    null,
  );
  const [inventory, setInventory] = useState<InventoryDisplayItem[] | null>(
    null,
  );
  const [publicWishes, setPublicWishes] = useState<string[] | null>(null);
  const [wishCount, setWishCount] = useState(0);
  const [wishBurst, setWishBurst] = useState(0);
  const [snowflakes, setSnowflakes] = useState<number | null>(null);
  const [wishRefresh, setWishRefresh] = useState(0);

  useEffect(() => {
    const onWish = () => {
      setWishBurst((value) => value + 1);
      setWishRefresh((value) => value + 1);
    };
    window.addEventListener(WISH_SUBMITTED_EVENT, onWish);
    return () => window.removeEventListener(WISH_SUBMITTED_EVENT, onWish);
  }, []);

  useEffect(() => {
    let active = true;
    if (room === "leaderboard" && worldApi) {
      void errorFree(worldApi.getLeaderboard()).then((snapshot) => {
        if (active && snapshot) setLeaderboard(snapshot);
      });
    }
    if (room === "inventory" && spacesApi) {
      void errorFree(
        Promise.all([spacesApi.getInventory(), spacesApi.getCatalogue()]),
      ).then((result) => {
        if (!active || !result) return;
        const [owned, catalogue] = result;
        setInventory(
          owned.ownedItems.map((item) => ({
            id: item.itemId,
            name:
              catalogue.find((entry) => entry.id === item.itemId)?.name ??
              item.itemId,
            quantity: item.quantity,
          })),
        );
      });
    }
    if ((room === "wishing-well" || room === "community") && spacesApi) {
      void errorFree(
        Promise.all([
          spacesApi.getPublicWishes(),
          room === "wishing-well"
            ? spacesApi.getMyWishes()
            : Promise.resolve([]),
        ]),
      ).then((result) => {
        if (!active || !result) return;
        const [shared, mine] = result;
        setPublicWishes(shared.map((wish) => wish.content));
        setWishCount(
          shared.length +
            mine.filter((wish) => wish.visibility === "private").length,
        );
      });
    }
    if (room === "treasury" && activitiesApi) {
      void errorFree(activitiesApi.listActivities()).then((result) => {
        if (!active || !result) return;
        setSnowflakes(
          result.balances.find((balance) => balance.resource === "snowflakes")
            ?.quantity ?? 0,
        );
      });
    }
    return () => {
      active = false;
    };
  }, [activitiesApi, refreshKey, room, spacesApi, wishRefresh, worldApi]);

  return {
    leaderboard,
    inventory,
    publicWishes,
    wishCount,
    wishBurst,
    snowflakes,
    avatarId,
  };
}

function preloadEnvironment(environment: SceneEnvironment | null) {
  if (!environment) return;
  if (environment.kind === "room") {
    const { models, textures } = roomAssetUrls(environment.id);
    for (const url of models) useGLTF.preload(url);
    for (const url of textures) useTexture.preload(url);
  } else {
    for (const url of locationAssetUrls(environment.id)) useGLTF.preload(url);
  }
}

export function Village3DScreen({
  playerId,
  playerName,
  avatarId = "avatar_01",
  onExit,
  onNavigate,
  featurePath,
  featurePanel,
  notices,
  onSignOut,
  spacesApi,
  activitiesApi,
  questApi,
  worldApi,
  isStaff = false,
  isAdmin = false,
}: {
  /** Enables Frosty and remembers this player's onboarding. */
  playerId?: string;
  playerName: string;
  avatarId?: string;
  onExit: () => void;
  onNavigate: (path: string) => void;
  featurePath: string;
  featurePanel: ReactNode | null;
  notices?: ReactNode;
  onSignOut: () => void;
  spacesApi?: PlayerSpacesApi;
  activitiesApi?: ActivitiesApi;
  questApi?: QuestApi;
  worldApi?: VillageWorldApi;
  isStaff?: boolean;
  /** Confirmed by the server; allows the stage preview. */
  isAdmin?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [locationState, dispatchLocation] = useReducer(
    villageLocationInteractionReducer,
    INITIAL_VILLAGE_LOCATION_INTERACTION_STATE,
  );
  const [surfaceOpen, setSurfaceOpen] = useState(false);
  const [visited, setVisited] = useState<{
    id: VillageLocationId;
    path: string;
  } | null>(null);
  const [worldRefresh, setWorldRefresh] = useState(0);
  // A look at a stage for development; production has none yet.
  // `?previewStage=` is the administrator's look at a stage. It is ignored for
  // everyone the server has not confirmed as an admin, and only changes what
  // this browser draws: applying a stage is a separate, admin-only call.
  const [search, setSearch] = useState(() =>
    typeof window === "undefined" ? "" : window.location.search,
  );
  useEffect(() => {
    const read = () => setSearch(window.location.search);
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const asked = isAdmin
    ? new URLSearchParams(search).get("previewStage")
    : null;
  const preview = asked ? initialStage(`?stage=${asked}`) : null;
  // Before the scene renders, so that the first frame already has it.
  stageGlow.value = preview ? GLOW[preview] : 1;
  const reducedMotion = useReducedMotion();
  const frosty = useFrosty(playerId);
  const frostyMarker = useRef<HTMLButtonElement>(null);
  const frostyCompass = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const showAtmosphere = useCallback(
    (state: Parameters<AtmosphereListener>[0]) => {
      Object.assign(worldRef.current?.dataset ?? {}, {
        dayPhase: state.phase,
        snowfall: state.snow,
        streetlights: state.streetlights,
      });
    },
    [],
  );
  const locationSelectionRoute = useRef<string | null>(null);
  const inputRef = useRef<MovementInput & { backward: number; left: number }>({
    forward: 0,
    strafe: 0,
    backward: 0,
    left: 0,
  });
  const containerRef = useRef<HTMLElement>(null);
  const joystick = useRef({ x: 0, y: 0 });
  // A phone held upright cannot play: the rotate overlay covers the village,
  // input is cleared and ignored, and rendering stops until it is turned.
  const layout = useMobileLayout();
  const rotateBlocked = layout.phone && layout.portrait;
  const rotateBlockedRef = useRef(false);
  rotateBlockedRef.current = rotateBlocked;
  const nearbyLocationId = useRef(locationState.nearbyLocationId);
  nearbyLocationId.current = locationState.nearbyLocationId;
  const hotspotElements = useRef<HotspotElements>({});
  const graphics = useGraphics();
  const worldHotspotElements = useRef<Record<string, HTMLButtonElement | null>>(
    {},
  );
  const selectedId = locationState.selectedLocationId;
  const selectedFocusId =
    selectedId && isFocusedLocation(selectedId) ? selectedId : null;
  const selectedLocation = VILLAGE_LOCATIONS.find(
    ({ id }) => id === selectedFocusId,
  );
  const routeEnvironment = environmentForFeaturePath(featurePath);
  const surfaceMeta = featureSurfaceForPath(featurePath);
  const featureLocation =
    routeEnvironment?.kind === "village-location" ? routeEnvironment.id : null;
  const activeRoom =
    routeEnvironment?.kind === "room" ? routeEnvironment.id : null;
  const activeEnvironment: SceneEnvironment | null = activeRoom
    ? { kind: "room", id: activeRoom }
    : selectedLocation
      ? { kind: "village-location", id: selectedFocusId! }
      : null;
  const activeKey = environmentKey(activeEnvironment);
  // Which close-up is up, and the activity running in it.
  const closeUpId =
    activeEnvironment && !activeRoom ? (selectedFocusId ?? null) : null;
  const [session, setSession] = useState<{
    at: string;
    value: Session;
  } | null>(null);
  const playing = session && session.at === closeUpId ? session.value : null;
  const shop = shopFor(closeUpId);
  // A fresh shop for each visit: its own selection and light settings.
  const shopStore = useMemo(
    () => (shopFor(closeUpId) ? createShopStore() : null),
    [closeUpId],
  );
  const [noShop] = useState(createShopStore);
  const browsingShop = useStore(shopStore ?? noShop).open;
  const startActivity = useCallback(() => {
    if (shopStore) {
      setSurfaceOpen(false);
      shopStore.set({ open: true });
      return;
    }
    const pastime = closeUpId ? PASTIMES[closeUpId] : undefined;
    if (!pastime) return;
    setSurfaceOpen(false);
    setSession({ at: closeUpId!, value: pastime.open() });
  }, [closeUpId, shopStore]);
  // Panels start below the header, wherever it wraps to at this width: the
  // header's real bottom edge is shared as --fb-hud-clear, so a panel never
  // covers the Village Guide or any other control in it.
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".fb-3d-hud--top");
    const world = header?.closest<HTMLElement>(".fb-3d-world");
    if (!header || !world) return;
    const measure = () => {
      // The banner's ribbon hangs below the header's own box, so take the
      // lowest visible thing inside it.
      let lowest = header.getBoundingClientRect().bottom;
      for (const child of header.querySelectorAll("*")) {
        // A closed menu's items report a box but are not on screen.
        if (child.closest("details:not([open])") && !child.closest("summary"))
          if (child.tagName !== "SUMMARY") continue;
        const box = child.getBoundingClientRect();
        if (box.width > 0 && box.height > 0)
          lowest = Math.max(lowest, box.bottom);
      }
      const bottom = lowest - world.getBoundingClientRect().top;
      world.style.setProperty("--fb-hud-clear", `${Math.ceil(bottom) + 8}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    // The header wraps differently as the world resizes, so watch both. The
    // variable only moves panels, never the world or the header, so this
    // cannot feed back into itself.
    observer.observe(header);
    observer.observe(world);
    return () => {
      observer.disconnect();
      world.style.removeProperty("--fb-hud-clear");
    };
  }, [activeEnvironment]);
  // The Village Guide is reachable from every place. Opening it closes the
  // panel, the shop or the activity that is open, so it is never hidden
  // behind one and never leaves one running underneath it.
  useEffect(() => {
    const onToggle = (event: Event) => {
      const menu = event.target;
      if (
        menu instanceof HTMLDetailsElement &&
        menu.open &&
        menu.querySelector(".fb-3d-feature-nav")
      ) {
        setSurfaceOpen(false);
        shopStore?.set({ open: false });
        setSession(null);
      }
    };
    // `toggle` does not bubble, so listen in the capture phase.
    document.addEventListener("toggle", onToggle, true);
    return () => document.removeEventListener("toggle", onToggle, true);
  }, [shopStore]);
  const startActivityRef = useRef(() => {});
  startActivityRef.current = startActivity;
  useEffect(() => {
    if (closeUpId) preloadPastime(closeUpId);
    else setSession(null);
  }, [closeUpId]);
  const locality = activeEnvironment
    ? localityFor(
        visited?.path === featurePath
          ? visited.id
          : locationState.selectedLocationId,
        featurePath,
      )
    : null;
  const worldData = useRoomWorldData({
    room: activeRoom,
    refreshKey: worldRefresh,
    avatarId,
    spacesApi,
    activitiesApi,
    worldApi,
  });

  useEffect(() => {
    if (!featureLocation) {
      locationSelectionRoute.current = null;
      dispatchLocation({ type: "dismiss" });
      return;
    }
    if (locationSelectionRoute.current === featurePath) {
      locationSelectionRoute.current = null;
      return;
    }
    locationSelectionRoute.current = null;
    dispatchLocation({ type: "select", locationId: featureLocation });
  }, [featureLocation, featurePath]);

  // Set by the HUD's Inventory button: open the panel on arrival.
  const panelWanted = useRef<string | null>(null);
  useEffect(() => {
    setSurfaceOpen(panelWanted.current === featurePath);
    panelWanted.current = null;
  }, [featurePath]);

  // Opening the place Frosty is leading to counts as arriving.
  const { arrive, target: frostyTarget } = frosty;
  useEffect(() => {
    const place = VILLAGE_LOCATIONS.find(({ id }) => id === frostyTarget);
    if (place?.path === featurePath) arrive();
  }, [arrive, featurePath, frostyTarget]);

  // Softer indoors and in the close-ups, full again out in the village.
  const indoors = activeEnvironment !== null;
  useEffect(() => {
    music.setQuiet(indoors);
    return () => music.setQuiet(false);
  }, [indoors]);
  const environmentToPreload = useRef(activeEnvironment);
  environmentToPreload.current = activeEnvironment;
  useEffect(() => {
    preloadEnvironment(environmentToPreload.current);
  }, [activeKey]);

  const cottage = useSyncExternalStore(
    cottageStore.subscribe,
    cottageStore.get,
    cottageStore.get,
  );
  const atCottage = featurePath === "/cottage" && !!spacesApi;
  const indoorsAtHome = atCottage && cottage.inside;
  const wasAtCottage = useRef(false);
  useEffect(() => {
    // Walking away forgets whose cottage was open and where you stood in it.
    if (wasAtCottage.current && !atCottage)
      cottageStore.set({
        config: null,
        owner: null,
        inside: false,
        decorating: false,
        slot: null,
        preview: null,
      });
    wasAtCottage.current = atCottage;
  }, [atCottage]);

  // The village looks as the players' levels have made it. The developer
  // preview, when chosen, only changes what is drawn here.
  const [liveStage, setLiveStage] = useState<VillageStage | null>(null);
  // The music follows the stage on show, an administrator's look included.
  const musicStage = preview ?? liveStage;
  useEffect(() => {
    if (musicStage) music.setStage(musicStage);
  }, [musicStage]);
  const [liveProgress, setLiveProgress] = useState<CommunityProgress | null>(
    null,
  );
  // An administrator's look at a stage shows that stage's own crowd.
  const crowdProgress: CommunityProgress | null = preview
    ? { stage: preview, manual: true, communityLevel: 0, thresholds: [] }
    : liveProgress;
  const [village, setVillage] = useState<TreeState | null>(null);
  useEffect(() => {
    if (!spacesApi) return;
    let live = true;
    const read = () =>
      void spacesApi.getCommunityLevel().then(
        (village) => {
          const stage = village?.currentStage;
          if (live && village) {
            setVillage(village);
            setLiveProgress(progressOf(village));
          }
          if (live && [1, 2, 3, 4].includes(stage))
            setLiveStage(stage as VillageStage);
        },
        () => undefined,
      );
    read();
    window.addEventListener("fb:rewards", read);
    // An administrator can change the stage while the village is open.
    const timer = window.setInterval(read, 20_000);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("fb:rewards", read);
    };
  }, [spacesApi]);

  const [trophyOpen, setTrophyOpen] = useState(false);
  useEffect(() => setTrophyOpen(false), [activeRoom]);
  const [wardrobeShut, setWardrobeShut] = useState(false);
  useEffect(() => setWardrobeShut(false), [activeRoom]);
  const wardrobeOpen =
    activeRoom === "profile" && !wardrobeShut && !surfaceOpen && !!spacesApi;

  // The rink and stable have no other panel: their marker starts the activity.
  const openSurface = useCallback(() => {
    if (/^\/(activities|reindeer-stable|market|shops\/)/.test(featurePath))
      startActivityRef.current();
    else if (featurePath === "/cottage") cottageStore.set({ inside: true });
    else if (featurePath === "/profile") {
      appearanceStore.set({ bed: "up" });
      setWardrobeShut(false);
    } else setSurfaceOpen(true);
  }, [featurePath]);
  const closeSurface = useCallback(() => {
    setSurfaceOpen(false);
    setWorldRefresh((value) => value + 1);
  }, []);

  const updateCanvasInputs = useCallback(() => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (!canvas) return;
    // Each stick direction feeds its own channel (the scene subtracts
    // backward from forward and left from right); the keys share them.
    const { x, y } = joystick.current;
    canvas.dataset.moveForward = String(
      Math.max(inputRef.current.forward, -y, 0),
    );
    canvas.dataset.moveBackward = String(
      Math.max(inputRef.current.backward, y, 0),
    );
    canvas.dataset.moveLeft = String(Math.max(inputRef.current.left, -x, 0));
    canvas.dataset.moveRight = String(Math.max(inputRef.current.strafe, x, 0));
  }, []);

  // Staff can enter everything; everyone else only what the village has built.
  const isLocked = useCallback(
    (locationId: string) => !isStaff && isLocationLocked(liveStage, locationId),
    [isStaff, liveStage],
  );
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!lockedNotice) return;
    const timer = window.setTimeout(() => setLockedNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [lockedNotice]);
  // A direct link to a place that is not open yet goes back to the village.
  useEffect(() => {
    const entered = VILLAGE_LOCATIONS.find(({ path }) => path === featurePath);
    if (!entered || !isLocked(entered.id)) return;
    setLockedNotice(entered.id);
    onNavigate("/village");
  }, [featurePath, isLocked, onNavigate]);

  const openLocation = useCallback(
    (locationId: VillageLocationId) => {
      const location = VILLAGE_LOCATIONS.find(({ id }) => id === locationId);
      if (!location) throw new Error(`Unknown village location: ${locationId}`);
      if (isLocked(locationId)) {
        setLockedNotice(locationId);
        return;
      }
      if (isFocusedLocation(locationId)) {
        locationSelectionRoute.current = location.path;
        dispatchLocation({ type: "select", locationId });
      }
      // Rooms are not "selected", but their quests still go by the hotspot.
      setVisited({ id: locationId, path: location.path });
      navigateToVillageLocation(locationId, onNavigate);
    },
    [onNavigate, isLocked],
  );
  const selectLocation = openLocation;
  const openInventory = useCallback(() => {
    if (featurePath === "/inventory") {
      setSurfaceOpen(true);
      return;
    }
    panelWanted.current = "/inventory";
    openLocation("inventory-shelf");
  }, [featurePath, openLocation]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent, pressed: boolean) => {
      if (rotateBlockedRef.current) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName) ||
          target.closest(".fb-surface, .fb-frosty-stage"))
      ) {
        return;
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (
        pressed &&
        key === "e" &&
        activateNearbyVillageLocation(nearbyLocationId.current, openLocation)
      ) {
        event.preventDefault();
        return;
      }
      const move = KEY_MOVEMENT[key];
      if (!move) return;
      event.preventDefault();
      if (move === "forward") inputRef.current.forward = Number(pressed);
      else if (move === "backward") inputRef.current.backward = Number(pressed);
      else if (move === "left") inputRef.current.left = Number(pressed);
      else inputRef.current.strafe = Number(pressed);
      updateCanvasInputs();
    };
    const keyDown = (event: globalThis.KeyboardEvent) => onKey(event, true);
    const keyUp = (event: globalThis.KeyboardEvent) => onKey(event, false);
    const clear = () => {
      inputRef.current = { forward: 0, strafe: 0, backward: 0, left: 0 };
      joystick.current = { x: 0, y: 0 };
      updateCanvasInputs();
    };
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, [openLocation, updateCanvasInputs]);

  const moveTouch = useCallback(
    (x: number, y: number) => {
      joystick.current = { x, y };
      updateCanvasInputs();
    },
    [updateCanvasInputs],
  );

  // Turning to portrait on a phone drops every held direction at once.
  useEffect(() => {
    if (!rotateBlocked) return;
    inputRef.current = { forward: 0, strafe: 0, backward: 0, left: 0 };
    joystick.current = { x: 0, y: 0 };
    updateCanvasInputs();
  }, [rotateBlocked, updateCanvasInputs]);

  // Landscape is requested on the first touch (browsers require a gesture) and
  // released on the way out. Refusals are normal: the overlay covers them.
  useEffect(() => {
    if (!layout.phone) return;
    const ask = () => void requestLandscapeLock();
    window.addEventListener("pointerdown", ask, { once: true });
    return () => {
      window.removeEventListener("pointerdown", ask);
      releaseLandscapeLock();
    };
  }, [layout.phone]);

  const updateNearbyLocation = useCallback(
    (locationId: VillageLocationId | null) =>
      dispatchLocation({ type: "approach", locationId }),
    [],
  );
  const retry = useCallback(() => {
    useGLTF.clear(SCENE_URL);
    if (activeRoom) {
      const { models, textures } = roomAssetUrls(activeRoom);
      for (const url of models) useGLTF.clear(url);
      for (const url of textures) useTexture.clear(url);
    } else if (selectedLocation) {
      for (const url of locationAssetUrls(selectedFocusId!)) useGLTF.clear(url);
    }
    setAttempt((value) => value + 1);
  }, [activeRoom, selectedLocation]);

  const placeLabel = activeRoom
    ? ROOM_COMPOSITIONS[activeRoom].label
    : selectedLocation?.title;
  const hotspotLabel = featurePanel && surfaceMeta ? surfaceMeta.action : null;
  const lostPath = Boolean(featurePanel) && !surfaceMeta;
  const primaryHotspotPosition = activeRoom
    ? null
    : selectedLocation
      ? FOCUSED_ENVIRONMENT_COMPOSITIONS[selectedFocusId!].hotspot
      : null;
  const worldHotspots = useMemo<WorldHotspotSpec[]>(() => {
    // Indoors the door itself is the way out.
    if (!hotspotLabel || indoorsAtHome) return [];
    if (activeRoom)
      return ROOM_COMPOSITIONS[activeRoom].hotspots.map((hotspot, index) => ({
        id: `${activeRoom}-${index}`,
        label: index === 0 ? hotspotLabel : hotspot.label,
        position: hotspot.position,
        primary: index === 0,
        opens: hotspot.opens,
      }));
    if (primaryHotspotPosition)
      return [
        {
          id: activeKey,
          label: hotspotLabel,
          position: primaryHotspotPosition,
          primary: true,
        },
      ];
    return [];
  }, [
    indoorsAtHome,
    activeKey,
    activeRoom,
    hotspotLabel,
    primaryHotspotPosition,
  ]);

  return (
    <section
      ref={containerRef}
      className="fb-3d-page"
      aria-labelledby="fb-3d-title"
    >
      <div
        ref={worldRef}
        className="fb-3d-world"
        inert={rotateBlocked || undefined}
        data-render-paused={rotateBlocked ? "true" : undefined}
        data-environment={activeKey}
        data-room-id={activeRoom ?? undefined}
        data-surface-open={surfaceOpen || lostPath ? "true" : undefined}
        data-village-stage={preview ?? liveStage ?? undefined}
        data-focused-location-id={
          activeRoom
            ? undefined
            : (locationState.selectedLocationId ?? undefined)
        }
        data-focused-asset={
          selectedLocation && !activeRoom
            ? FOCUSED_ENVIRONMENT_ASSETS[selectedFocusId!].file
            : undefined
        }
        data-focused-assets={
          selectedLocation && !activeRoom
            ? [
                FOCUSED_ENVIRONMENT_ASSETS[selectedFocusId!].file,
                ...FOCUSED_ENVIRONMENT_COMPOSITIONS[
                  selectedFocusId!
                ].placements.map(({ file }) => file),
              ].join(",")
            : undefined
        }
        tabIndex={0}
        role="group"
        aria-label="Village exploration controls"
        aria-describedby="fb-3d-help"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.focus({ preventScroll: true });
          }
        }}
      >
        <SceneErrorBoundary key={attempt} onRetry={retry}>
          <Canvas
            frameloop={rotateBlocked ? "never" : "always"}
            shadows={graphics.profile.shadows ? "percentage" : false}
            dpr={graphics.profile.dpr}
            camera={{ fov: 42, near: 0.5, far: 600, position: [30, 22, 30] }}
            gl={{ antialias: false, powerPreference: "high-performance" }}
            onCreated={({ gl, scene }) => {
              gl.outputColorSpace = SRGBColorSpace;
              gl.toneMapping = NoToneMapping;
              gl.setClearColor(new Color("#9fb6c9"));
              // The `fb:perf` local-storage flag exposes the renderer's counters to the profiling script
              // (e2e/perf.spec.ts); nothing is exposed otherwise.
              if (window.localStorage.getItem("fb:perf") === "1")
                (window as unknown as { __fbPerf?: () => unknown }).__fbPerf =
                  () => ({
                    calls: gl.info.render.calls,
                    triangles: gl.info.render.triangles,
                    points: gl.info.render.points,
                    geometries: gl.info.memory.geometries,
                    textures: gl.info.memory.textures,
                    programs: gl.info.programs?.length ?? 0,
                    scene: sceneBreakdown(scene),
                  });
            }}
          >
            <PerformanceMonitor
              ms={250}
              iterations={4}
              flipflops={3}
              onDecline={stepGraphicsDown}
            />
            <Suspense fallback={null}>
              <OriginalScene
                stage={preview ?? liveStage}
                crowdProgress={crowdProgress}
                focused={activeEnvironment !== null}
                onNearbyLocationChange={updateNearbyLocation}
                hotspotElements={hotspotElements}
                reducedMotion={reducedMotion}
                onAtmosphere={showAtmosphere}
                frosty={{
                  enabled: frosty.enabled,
                  targetId: frosty.target,
                  markerRef: frostyMarker,
                  compassRef: frostyCompass,
                  awaitWalk: Boolean(frosty.step?.walk) && frosty.exploring,
                  reducedMotion,
                  onArrive: frosty.arrive,
                  onTalk: () => frosty.setChatOpen(true),
                }}
              />
              {atCottage && <CottageFraming />}
              {indoorsAtHome && (
                <InteriorScene
                  onExit={() => cottageStore.set({ inside: false })}
                  onWardrobe={
                    cottage.owner ? null : () => onNavigate("/profile")
                  }
                />
              )}
              {selectedLocation && !activeRoom && !indoorsAtHome && (
                <FocusedEnvironment
                  shopStore={shopStore}
                  session={playing}
                  onStart={startActivity}
                  stage={preview ?? liveStage}
                  key={selectedFocusId}
                  locationId={selectedFocusId!}
                  reducedMotion={reducedMotion}
                  onAtmosphere={showAtmosphere}
                />
              )}
              {activeRoom &&
                (activeRoom === "profile" ? (
                  <ProfileRoomAvatar />
                ) : (
                  <SceneAvatar position={[1.2, 0, 0.9]} />
                ))}
              {activeRoom && (
                <RoomEnvironment
                  key={activeRoom}
                  stage={preview ?? liveStage}
                  id={activeRoom}
                  data={worldData}
                  reducedMotion={reducedMotion}
                  wardrobe={wardrobeOpen}
                />
              )}
              <WorldHotspotProjector
                hotspots={worldHotspots}
                elements={worldHotspotElements}
              />
            </Suspense>
          </Canvas>
          <SceneLoading />
        </SceneErrorBoundary>
        <div
          key={`${activeKey}-${indoorsAtHome}`}
          className="fb-3d-fade"
          aria-hidden="true"
        />
        {atCottage && !surfaceOpen && <CottageHud api={spacesApi} />}
        {worldHotspots.length > 0 && (
          <div
            className="fb-3d-world-hotspots"
            role="group"
            aria-label={`Things to use in the ${placeLabel ?? "village"}`}
          >
            {worldHotspots.map((hotspot) => (
              <button
                key={hotspot.id}
                ref={(element) => {
                  worldHotspotElements.current[hotspot.id] = element;
                }}
                type="button"
                className={`fb-3d-world-hotspot${hotspot.primary ? " is-primary" : ""}`}
                data-world-hotspot={hotspot.primary ? "primary" : "secondary"}
                aria-label={hotspot.label}
                onClick={() =>
                  hotspot.opens === "trophy"
                    ? setTrophyOpen(true)
                    : openSurface()
                }
              >
                <span
                  className="fb-3d-world-hotspot__marker"
                  aria-hidden="true"
                >
                  ✦
                </span>
                <span className="fb-3d-world-hotspot__label" aria-hidden="true">
                  {hotspot.label}
                </span>
              </button>
            ))}
          </div>
        )}
        {!activeEnvironment && (
          <LocationHotspots
            hotspotElements={hotspotElements}
            nearbyLocationId={locationState.nearbyLocationId}
            selectedLocationId={locationState.selectedLocationId}
            guidedLocationId={frosty.target}
            onSelect={selectLocation}
          />
        )}
        {frosty.enabled && !activeEnvironment && (
          <button
            ref={frostyMarker}
            type="button"
            className="fb-frosty-marker"
            aria-label="Talk to Frosty"
            onClick={() => frosty.setChatOpen(true)}
          >
            ✦ Frosty
          </button>
        )}
        {frosty.enabled && (
          <FrostyGuide
            frosty={frosty}
            playerName={playerName}
            featurePath={featurePath}
            inVillage={!activeEnvironment}
            surfaceOpen={surfaceOpen || lostPath}
            compassRef={frostyCompass}
            onBackToVillage={onExit}
            onFocusWorld={() =>
              containerRef.current
                ?.querySelector<HTMLElement>(".fb-3d-world")
                ?.focus({ preventScroll: true })
            }
          />
        )}
        {locationState.nearbyLocationId && !activeEnvironment && (
          <div className="fb-3d-approach" role="status" aria-live="polite">
            <span>
              <strong>
                {
                  VILLAGE_LOCATIONS.find(
                    ({ id }) => id === locationState.nearbyLocationId,
                  )?.label
                }
              </strong>{" "}
              nearby · press <kbd>E</kbd> or
            </span>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                activateNearbyVillageLocation(
                  locationState.nearbyLocationId,
                  openLocation,
                )
              }
            >
              Interact
            </button>
          </div>
        )}

        {preview && (
          <button
            type="button"
            className="fb-preview-banner"
            onClick={() => {
              history.pushState({}, "", "/admin");
              dispatchEvent(new PopStateEvent("popstate"));
            }}
          >
            Preview only · Stage {preview} · Back to Admin
          </button>
        )}
        {lockedNotice && (
          <p className="fb-3d-unavailable" role="status">
            {UNAVAILABLE_MESSAGE[hotspotState(liveStage, lockedNotice)] ??
              "This place is not open yet."}
          </p>
        )}
        {locationState.selectedLocationId &&
          UNAVAILABLE_MESSAGE[
            hotspotState(preview, locationState.selectedLocationId)
          ] && (
            <p className="fb-3d-unavailable" role="status">
              {
                UNAVAILABLE_MESSAGE[
                  hotspotState(preview, locationState.selectedLocationId)
                ]
              }
            </p>
          )}

        <div className="fb-3d-hud-layer">
          <header className="fb-3d-hud fb-3d-hud--top">
            <div className="fb-3d-hud__back">
              {village && !activeEnvironment && !preview && (
                <VillageProgress village={village} />
              )}
              {activeEnvironment && (
                <button
                  type="button"
                  className="fb-3d-back"
                  onClick={() => onExit()}
                >
                  ← Back to Village
                </button>
              )}
            </div>
            <LocationBanner
              titleId="fb-3d-title"
              title="Winter Village"
              place={placeLabel}
            />
            <div className="fb-3d-hud__tools">
              {spacesApi && activitiesApi && (
                <VillageGameplayTools
                  spacesApi={spacesApi}
                  activitiesApi={activitiesApi}
                  onNavigate={onNavigate}
                  onOpen={openLocation}
                  onInventory={openInventory}
                  isStaff={isStaff}
                  isLocked={isLocked}
                />
              )}
              <FrostyMailButton playerId={playerId} onNavigate={onNavigate} />
              <MusicMenu />
              <details className="fb-3d-player-menu" data-menu>
                <summary aria-label={`Player menu for ${playerName}`}>
                  <span aria-hidden="true">{avatarLook(avatarId).symbol}</span>
                  <span aria-label="Signed in player">{playerName}</span>
                </summary>
                <div className="fb-3d-player-menu__panel">
                  <label className="fb-3d-graphics">
                    <span>Graphics</span>
                    <select
                      value={graphics.preference}
                      onChange={(event) =>
                        setGraphicsPreference(
                          event.target.value as GraphicsPreference,
                        )
                      }
                    >
                      <option value="auto">
                        Auto ({graphics.profile.tier})
                      </option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  {playerId && <PlayerIdRow playerId={playerId} />}
                  <button type="button" onClick={onSignOut}>
                    Sign out
                  </button>
                </div>
              </details>
            </div>
          </header>
          <div className="fb-3d-hud-dock">
            {questApi &&
              locality &&
              !surfaceOpen &&
              !playing &&
              !browsingShop && (
                <QuestBoard
                  key={locality}
                  api={questApi}
                  locality={locality}
                  storyApi={activitiesApi}
                  onRewarded={() =>
                    window.dispatchEvent(new Event("fb:rewards"))
                  }
                />
              )}
          </div>
        </div>

        {notices && <div className="fb-3d-notices">{notices}</div>}

        {trophyOpen && spacesApi?.getAchievements && (
          <TrophyShowcase
            playerName={playerName}
            load={async () => {
              const [list, level] = await Promise.all([
                spacesApi.getAchievements!(),
                spacesApi.getLevel?.().catch(() => null),
              ]);
              return {
                achievements: list.achievements ?? [],
                level: level ?? null,
              };
            }}
            onClose={() => setTrophyOpen(false)}
          />
        )}
        {surfaceOpen && featurePanel && surfaceMeta && (
          <FeatureSurface
            title={surfaceMeta.title}
            theme={surfaceMeta.theme}
            onClose={closeSurface}
          >
            {featurePanel}
          </FeatureSurface>
        )}
        {wardrobeOpen && spacesApi && (
          <Suspense fallback={null}>
            <DressingRoom
              api={spacesApi}
              onProfile={() => setSurfaceOpen(true)}
              onClose={() => setWardrobeShut(true)}
            />
          </Suspense>
        )}
        {shop && shopStore && browsingShop && spacesApi && (
          <ShopPanel
            key={shop.id}
            shop={shop}
            store={shopStore}
            api={spacesApi}
            onClose={() => shopStore.set({ open: false })}
          />
        )}
        {shop && shopStore && !browsingShop && !surfaceOpen && (
          <div className="fb-pastime-start">
            <button type="button" onClick={startActivity}>
              Browse the shop
            </button>
          </div>
        )}
        {playing && (
          <PastimeHud session={playing} onExit={() => setSession(null)} />
        )}
        {!playing && !surfaceOpen && closeUpId && PASTIMES[closeUpId] && (
          <div className="fb-pastime-start">
            <button type="button" onClick={startActivity}>
              {PASTIMES[closeUpId].start}
            </button>
          </div>
        )}
        {lostPath && (
          <FeatureSurface
            title="Lost in the snow"
            theme="parchment"
            onClose={() => onExit()}
          >
            {featurePanel}
          </FeatureSurface>
        )}

        {layout.phone && !rotateBlocked && !activeEnvironment && (
          <TouchJoystick onChange={moveTouch} />
        )}
        <details className="fb-3d-help" data-menu>
          <summary aria-label="Controls help">?</summary>
          <div id="fb-3d-help" className="fb-3d-help__body">
            <span>
              <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys
              to walk
            </span>
            <span>
              Approach a marked location and press <kbd>E</kbd> to interact
            </span>
            <span>
              Drag to look around · scroll or pinch to zoom · mobile joystick to
              move
            </span>
            <span>
              Inside a place, select the glowing ✦ marker to use it; press{" "}
              <kbd>Esc</kbd> to close.
            </span>
            <span>
              3D art: Polyfork (CC BY 4.0); Quaternius, CreativeTrio and Kenney
              (CC0).{" "}
              <a
                href={`${import.meta.env.BASE_URL}assets/external/CREDITS.txt`}
                target="_blank"
                rel="noreferrer"
              >
                Full credits
              </a>
            </span>
          </div>
        </details>
      </div>
      {rotateBlocked && <RotateDeviceOverlay />}
    </section>
  );
}

useGLTF.preload(SCENE_URL);
useGLTF.preload(FROSTY_URL);
useGLTF.preload(PROP_URLS);

/** Visible meshes, materials and triangles per top-level scene group. */
function sceneBreakdown(scene: Object3D) {
  const rows: Record<
    string,
    { meshes: number; instanced: number; tris: number }
  > = {};
  const materials = new Set<unknown>();
  const geometries = new Set<unknown>();
  const label = (object: Object3D) => {
    let node: Object3D | null = object;
    while (node && node.parent && node.parent !== scene) node = node.parent;
    return node?.name || node?.type || "root";
  };
  scene.traverseVisible((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const row = (rows[label(object)] ??= { meshes: 0, instanced: 0, tris: 0 });
    row.meshes += 1;
    const count = (mesh as InstancedMesh).isInstancedMesh
      ? (mesh as InstancedMesh).count
      : 1;
    if (count > 1) row.instanced += 1;
    const index = mesh.geometry.index;
    const tris =
      (index ? index.count : (mesh.geometry.attributes.position?.count ?? 0)) /
      3;
    row.tris += Math.round(tris * count);
    geometries.add(mesh.geometry);
    for (const m of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material])
      materials.add(m);
  });
  return { rows, materials: materials.size, geometries: geometries.size };
}
