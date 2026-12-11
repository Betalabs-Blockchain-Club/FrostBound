import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ErrorInfo,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  OrbitControls,
  useAnimations,
  useGLTF,
  useProgress,
} from "@react-three/drei";
import {
  Box3,
  Color,
  NoToneMapping,
  Raycaster,
  SRGBColorSpace,
  type Object3D,
  Vector3,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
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
  resolveVillageLocations,
  villageLocationInteractionReducer,
  type ResolvedVillageLocation,
  type VillageLocation,
  type VillageLocationId,
  type VillageLocationPath,
} from "./locations.js";
import "./village-3d.css";

const SCENE_URL = `${import.meta.env.BASE_URL}assets/polyfork/kit-christmas-village-fbc27a/scene.glb`;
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

function createNavigationData(scene: Object3D): NavigationData {
  scene.updateMatrixWorld(true);
  const terrain = scene.getObjectByName("christmas-village-terrain");
  if (!terrain)
    throw new Error("The original scene has no named terrain mesh.");

  const bounds = new Box3().setFromObject(terrain);
  if (bounds.isEmpty()) throw new Error("The original scene terrain is empty.");

  const composition = scene.getObjectByName("kit-composition");
  if (!composition) {
    throw new Error("The original scene composition root is missing.");
  }
  const obstacles = composition.children
    .filter((child) => child !== terrain)
    .map((child) => new Box3().setFromObject(child))
    .filter((box) => {
      if (box.isEmpty()) return false;
      const height = box.max.y - box.min.y;
      return height > 0.55;
    });

  return { terrain, bounds, obstacles, raycaster: new Raycaster() };
}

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
  const candidates: readonly [number, number][] = [
    [4, 2],
    [4, 5],
    [0, 3],
    [7, 2],
    [-4, 2],
    [0, -4],
    [6, 8],
    [-5, 8],
    [10, 4],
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
  focusedLocationId,
  onNearbyLocationChange,
  hotspotElements,
}: {
  focusedLocationId: VillageLocationId | null;
  onNearbyLocationChange: (id: VillageLocationId | null) => void;
  hotspotElements: { current: HotspotElements };
}) {
  const { scene, animations } = useGLTF(SCENE_URL);
  const { actions } = useAnimations(animations, scene);
  const nav = useMemo(() => createNavigationData(scene), [scene]);
  const composition = scene.getObjectByName("kit-composition");
  if (!composition) {
    throw new Error("The original scene composition root is missing.");
  }
  const locations = useMemo(
    () => resolveVillageLocations(composition),
    [composition],
  );
  const spawn = useMemo(() => chooseSpawn(nav), [nav]);
  const controls = useRef<OrbitControlsImpl>(null);
  const position = useRef(spawn.clone());
  const nearbyLocationId = useRef<VillageLocationId | null>(null);
  const desiredTarget = useRef(new Vector3());
  const targetShift = useRef(new Vector3());
  const { camera } = useThree();
  const focusLocation = locations.find(
    ({ location }) => location.id === focusedLocationId,
  );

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
    const offset = new Vector3(30, 22, 30);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
  }, [camera, spawn]);

  useFrame((state, delta) => {
    const current = position.current;
    if (!focusLocation) {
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

    const nearby = findNearbyVillageLocation(current, locations);
    if (nearby !== nearbyLocationId.current) {
      nearbyLocationId.current = nearby;
      onNearbyLocationChange(nearby);
    }

    if (controls.current) {
      const target = focusLocation
        ? focusLocation.focusPoint
        : desiredTarget.current.set(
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
      <hemisphereLight args={["#e8f2ff", "#687386", 1.7]} />
      <directionalLight
        color="#fff0d6"
        intensity={2.2}
        position={[-12, 26, 18]}
      />
      <directionalLight
        color="#c5dcff"
        intensity={0.75}
        position={[24, 15, -20]}
      />
      <primitive object={scene} dispose={null} />
      <LocationHotspotProjector
        locations={locations}
        hotspotElements={hotspotElements}
      />
      <OrbitControls
        ref={controls}
        enableDamping
        dampingFactor={0.08}
        enablePan={false}
        minDistance={4}
        maxDistance={68}
        minPolarAngle={0.12}
        maxPolarAngle={Math.PI / 2.03}
        rotateSpeed={0.55}
        zoomSpeed={0.8}
        screenSpacePanning={false}
      />
      <NavigationSurface />
    </>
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
  onSelect,
}: {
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
      {VILLAGE_LOCATIONS.filter(
        (
          location,
        ): location is Extract<VillageLocation, { kind: "physical" }> =>
          location.kind === "physical",
      ).map((location) => (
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
          ]
            .filter(Boolean)
            .join(" ")}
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

function LocationContextPanel({
  location,
  onClose,
  onOpen,
}: {
  location: VillageLocation;
  onClose: () => void;
  onOpen: (id: VillageLocationId) => void;
}) {
  return (
    <aside
      className="fb-3d-location-panel"
      aria-label={`${location.title} location panel`}
      aria-live="polite"
    >
      <button
        type="button"
        className="fb-3d-location-panel__close"
        aria-label="Close location details"
        onClick={onClose}
      >
        ×
      </button>
      <p className="fb-eyebrow">Village location</p>
      <h2>{location.title}</h2>
      <p>{location.description}</p>
      {location.kind === "contextual" && (
        <p className="fb-3d-location-panel__note">
          This feature has no physical building in the original scene.
        </p>
      )}
      <div className="fb-3d-location-panel__actions">
        <button
          type="button"
          className="fb-btn-primary"
          onClick={() => onOpen(location.id)}
        >
          {location.featureLabel}
        </button>
        <button type="button" className="secondary" onClick={onClose}>
          Keep exploring
        </button>
      </div>
    </aside>
  );
}

function NavigationSurface() {
  const { gl } = useThree();
  useEffect(() => {
    gl.domElement.setAttribute(
      "aria-label",
      "3D village. Use WASD or arrow keys to walk, drag to look around, and the touch pad on phones.",
    );
    gl.domElement.dataset.moveForward = "0";
    gl.domElement.dataset.moveBackward = "0";
    gl.domElement.dataset.moveLeft = "0";
    gl.domElement.dataset.moveRight = "0";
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
          <strong>The village could not be loaded.</strong>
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
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const update = useCallback(
    (event: PointerEvent<HTMLButtonElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const radius = Math.max(1, rect.width * 0.34);
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const length = Math.hypot(dx, dy);
      const scale = length > radius ? radius / length : 1;
      const x = (dx * scale) / radius;
      const y = (dy * scale) / radius;
      setOffset({ x, y });
      onChange(x, y);
    },
    [onChange],
  );

  const stop = useCallback(() => {
    setOffset({ x: 0, y: 0 });
    onChange(0, 0);
  }, [onChange]);

  return (
    <button
      type="button"
      className="fb-3d-joystick"
      aria-label="Touch movement control"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          update(event);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
    >
      <span
        className="fb-3d-joystick__thumb"
        style={{
          transform: `translate(${offset.x * 26}px, ${offset.y * 26}px)`,
        }}
      />
    </button>
  );
}

export function Village3DScreen({
  onExit,
  onNavigate,
}: {
  onExit: () => void;
  onNavigate: (path: VillageLocationPath) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [locationState, dispatchLocation] = useReducer(
    villageLocationInteractionReducer,
    INITIAL_VILLAGE_LOCATION_INTERACTION_STATE,
  );
  const inputRef = useRef<MovementInput & { backward: number; left: number }>({
    forward: 0,
    strafe: 0,
    backward: 0,
    left: 0,
  });
  const containerRef = useRef<HTMLElement>(null);
  const joystick = useRef({ x: 0, y: 0 });
  const nearbyLocationId = useRef(locationState.nearbyLocationId);
  nearbyLocationId.current = locationState.nearbyLocationId;
  const hotspotElements = useRef<HotspotElements>({});
  const selectedLocation = VILLAGE_LOCATIONS.find(
    ({ id }) => id === locationState.selectedLocationId,
  );

  const updateCanvasInputs = useCallback(() => {
    const canvas = containerRef.current?.querySelector("canvas");
    if (!canvas) return;
    canvas.dataset.moveForward = String(
      Math.max(inputRef.current.forward, -joystick.current.y),
    );
    canvas.dataset.moveBackward = String(inputRef.current.backward);
    canvas.dataset.moveLeft = String(inputRef.current.left);
    canvas.dataset.moveRight = String(
      Math.max(inputRef.current.strafe, joystick.current.x),
    );
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent, pressed: boolean) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName))
      ) {
        return;
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (
        pressed &&
        key === "e" &&
        activateNearbyVillageLocation(nearbyLocationId.current, (id) =>
          dispatchLocation({ type: "select", locationId: id }),
        )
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
  }, [updateCanvasInputs]);

  const moveTouch = useCallback(
    (x: number, y: number) => {
      joystick.current = { x, y };
      updateCanvasInputs();
    },
    [updateCanvasInputs],
  );

  const updateNearbyLocation = useCallback(
    (locationId: VillageLocationId | null) =>
      dispatchLocation({ type: "approach", locationId }),
    [],
  );
  const selectLocation = useCallback(
    (locationId: VillageLocationId) =>
      dispatchLocation({ type: "select", locationId }),
    [],
  );
  const dismissLocation = useCallback(
    () => dispatchLocation({ type: "dismiss" }),
    [],
  );
  const openLocation = useCallback(
    (locationId: VillageLocationId) =>
      navigateToVillageLocation(locationId, onNavigate),
    [onNavigate],
  );

  const retry = useCallback(() => {
    useGLTF.clear(SCENE_URL);
    setAttempt((value) => value + 1);
  }, []);

  return (
    <section
      ref={containerRef}
      className="fb-page fb-3d-page"
      aria-labelledby="fb-3d-title"
    >
      <header className="fb-3d-header">
        <div>
          <p className="fb-eyebrow">Original Polyfork scene · Phase 2</p>
          <h1 id="fb-3d-title" className="fb-page-title">
            Explore the Village
          </h1>
          <p className="fb-page-description">
            Walk the original, fixed winter village. Buildings and terrain
            remain exactly as authored.
          </p>
        </div>
        <button type="button" className="secondary" onClick={onExit}>
          Return to 2D map
        </button>
      </header>

      <div
        className="fb-3d-world"
        tabIndex={0}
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
            dpr={[1, 1.5]}
            camera={{ fov: 42, near: 0.1, far: 240, position: [30, 22, 30] }}
            gl={{ antialias: false, powerPreference: "high-performance" }}
            onCreated={({ gl }) => {
              gl.outputColorSpace = SRGBColorSpace;
              gl.toneMapping = NoToneMapping;
              gl.setClearColor(new Color("#9fb6c9"));
            }}
          >
            <Suspense fallback={null}>
              <OriginalScene
                focusedLocationId={locationState.selectedLocationId}
                onNearbyLocationChange={updateNearbyLocation}
                hotspotElements={hotspotElements}
              />
            </Suspense>
          </Canvas>
          <SceneLoading />
        </SceneErrorBoundary>
        <LocationHotspots
          hotspotElements={hotspotElements}
          nearbyLocationId={locationState.nearbyLocationId}
          selectedLocationId={locationState.selectedLocationId}
          onSelect={selectLocation}
        />
        {locationState.nearbyLocationId && !selectedLocation && (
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
                  selectLocation,
                )
              }
            >
              Interact
            </button>
          </div>
        )}
        {selectedLocation && (
          <LocationContextPanel
            location={selectedLocation}
            onClose={dismissLocation}
            onOpen={openLocation}
          />
        )}
        <button
          type="button"
          className="fb-3d-cottage-access"
          onClick={() => selectLocation("your-cottage")}
        >
          Your Cottage
        </button>
        <TouchJoystick onChange={moveTouch} />
        <div className="fb-3d-compass" aria-hidden="true">
          Drag to look · scroll/pinch to zoom
        </div>
      </div>

      <p id="fb-3d-help" className="fb-3d-help">
        <span>
          <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys to
          walk
        </span>
        <span>
          Approach a marked location and press <kbd>E</kbd> to interact
        </span>
        <span>
          Drag to look around · scroll or pinch to zoom · mobile joystick to
          move
        </span>
        <span>
          Movement stays on the terrain and stops at buildings, trees, and the
          world edge.
        </span>
      </p>
    </section>
  );
}

useGLTF.preload(SCENE_URL);
