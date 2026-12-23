import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AnimationMixer,
  type Box3,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  SkinnedMesh,
  Sphere,
  Vector3,
  type AnimationAction,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { environmentNow } from "../atmosphere/Atmosphere.js";
import { polyforkAssetUrl } from "../focusedEnvironments.js";
import { canOccupy } from "../navigation.js";
import type { Point } from "../townPlan.js";
import {
  createPopulation,
  type Agent,
  type CrowdLevel,
  type Role,
} from "./population.js";
import { CROWD_CEILING } from "./crowd.js";
import { createLightCrowd, type Figure } from "./lightCrowd.js";
import {
  HAT_KINDS,
  SCARF_COLOURS,
  TINTS,
  accessoryMaterial,
  accessoryScale,
  hatColour,
  hatGeometry,
  headY,
  neckY,
  scarfGeometry,
} from "./looks.js";
import { type Pose, type Prop } from "./activities.js";
import {
  applyPose,
  findPart,
  findRig,
  keepClip,
  poseTargets,
  resetRig,
  restoreClip,
  type Rig,
} from "./poses.js";
import {
  createCast,
  overBoards,
  type CastMember,
  type CastModel,
} from "./cast.js";
import { createProp } from "./props.js";
import { createSetPieces } from "./setPieces.js";
import {
  allowsActivity,
  allowsZone,
  hasGroup,
  type VillageStage,
} from "../stages/stages.js";

const MODEL_URLS: Record<Role, string> = {
  resident: polyforkAssetUrl("suburban-resident.glb"),
  child: polyforkAssetUrl("neighborhood-child.glb"),
  caroler: polyforkAssetUrl("caroler.glb"),
  elf: polyforkAssetUrl("elf-toymaker.glb"),
};
const ROLES = Object.keys(MODEL_URLS) as Role[];
/**
 * The files the crowd asks for, in the order it asks for them. The loading
 * screen preloads these exact lists so both share one cache entry each.
 */
export const VILLAGER_URLS = ROLES.map((role) => MODEL_URLS[role]);
/** Where the standing figures of the kit scene get their walk from. */
const CAST_URLS: Record<CastModel, string> = {
  caroler: MODEL_URLS.caroler,
  kid: polyforkAssetUrl("puffy-coat-kid.glb"),
};
export const CAST_MODEL_URLS = Object.values(CAST_URLS);

/** `?crowd=festive&seed=4` previews a moment. Development builds only. */
const preview = new URLSearchParams(
  import.meta.env.DEV && typeof window !== "undefined"
    ? window.location.search
    : "",
);
const previewCrowd = (["quiet", "normal", "festive"] as const).find(
  (level): level is CrowdLevel => level === preview.get("crowd"),
);
const previewSeed = preview.get("seed");

/**
 * The kit dresses each character in about ten meshes on one skeleton. Joining
 * them makes a villager one draw call.
 */
function joinMeshes(scene: Object3D): Object3D {
  const copy = clone(scene);
  const meshes: SkinnedMesh[] = [];
  copy.traverse((object) => {
    if (object instanceof SkinnedMesh) meshes.push(object);
  });
  const [first, ...rest] = meshes;
  if (!first) return copy;
  const alike = rest.every(
    (mesh) =>
      mesh.material === first.material &&
      mesh.bindMatrix.equals(first.bindMatrix) &&
      mesh.skeleton.bones.length === first.skeleton.bones.length &&
      mesh.skeleton.bones.every(
        (bone, i) =>
          bone === first.skeleton.bones[i] &&
          mesh.skeleton.boneInverses[i]!.equals(
            first.skeleton.boneInverses[i]!,
          ),
      ),
  );
  if (!alike) return copy;
  const geometry = mergeGeometries(meshes.map((mesh) => mesh.geometry));
  if (!geometry) return copy;
  first.geometry = geometry;
  rest.forEach((mesh) => mesh.removeFromParent());
  return copy;
}

interface Body {
  role: Role;
  root: Group;
  mixer: AnimationMixer;
  idle: AnimationAction | undefined;
  walk: AnimationAction | undefined;
  materials: Material[];
  /** 0 standing to 1 walking: the weight of the walk clip. */
  stride: number;
  /** Animation time not yet applied, for villagers far away. */
  owed: number;
  rig: Rig;
  /** The gesture being eased in or out. */
  pose: Pose;
  blend: number;
  held: Map<Prop, Object3D>;
  /** Hat and scarf, on a villager who has them; shared geometry and materials. */
  hat?: Mesh;
  scarf?: Mesh;
  height?: number;
}

/**
 * Skinned, fully animated villagers near the camera; everyone else is drawn
 * by the light crowd. The cost of the first is what this caps.
 */
export const FULL_BODIES = { desktop: 24, mobile: 8 } as const;
/** Nobody is fully animated beyond this, however few are near. */
const FULL_RANGE = 36;

export function Villagers({
  stage,
  figures,
  nav,
  doors,
  goal,
  playerPosition,
  mobile,
  visible,
  reducedMotion,
}: {
  stage: VillageStage | null;
  /** Villagers the community has earned; `null` before it is known. */
  goal: number | null;
  /** The kit scene's standing figures, in `CAST` order. */
  figures: readonly Object3D[];
  nav: { bounds: Box3; obstacles: readonly Box3[] };
  doors: readonly Point[];
  playerPosition: RefObject<Vector3>;
  mobile: boolean;
  visible: boolean;
  reducedMotion: boolean;
}) {
  const models = useGLTF(VILLAGER_URLS);
  const templates = useMemo(
    () =>
      Object.fromEntries(
        ROLES.map((role, i) => [
          role,
          {
            scene: joinMeshes(models[i]!.scene),
            clips: models[i]!.animations,
          },
        ]),
      ) as Record<
        Role,
        { scene: Object3D; clips: (typeof models)[0]["animations"] }
      >,
    [models],
  );
  // The villagers outlive a stage change: the ground and the goal move under
  // them, so that nobody is created twice or vanishes with the old stage.
  const latest = useRef({ nav, doors, stage, goal });
  latest.current = { nav, doors, stage, goal };
  const legacy = mobile ? 8 : 18;
  const population = useMemo(
    () =>
      createPopulation({
        open: (x, z) =>
          canOccupy(
            new Vector3(x, 0, z),
            latest.current.nav.bounds,
            latest.current.nav.obstacles,
          ),
        doors: latest.current.doors,
        keepClear: latest.current.doors,
        seed: previewSeed === null ? Date.now() : Number(previewSeed),
        maximum: CROWD_CEILING[mobile ? "mobile" : "desktop"],
        goal: latest.current.goal ?? legacy,
        crowd: previewCrowd,
        zones: (zone) => allowsZone(latest.current.stage, zone),
        venues: (venue) => allowsActivity(latest.current.stage, venue),
      }),
    [mobile],
  );
  const built = useRef({ nav, doors });
  useEffect(() => {
    if (built.current.nav === nav && built.current.doors === doors) return;
    built.current = { nav, doors };
    population.rebuild({
      open: (x, z) =>
        canOccupy(new Vector3(x, 0, z), nav.bounds, nav.obstacles),
      doors,
    });
  }, [population, nav, doors]);
  useEffect(() => {
    population.setGoal(goal ?? legacy);
  }, [population, goal, legacy]);

  const lightCrowd = useMemo(
    () =>
      createLightCrowd(templates, CROWD_CEILING[mobile ? "mobile" : "desktop"]),
    [templates, mobile],
  );
  useEffect(() => () => lightCrowd.dispose(), [lightCrowd]);
  const lod = useRef({ at: -1, full: new Set<number>() });
  const crowdFigures = useRef<Figure[]>([]);
  const counts = useRef({ full: 0, light: 0, seen: 0, present: 0 });

  const castModels = useGLTF(CAST_MODEL_URLS);
  const cast = useMemo(createCast, [figures]);
  const castBodies = useRef(new Map<number, Body>());

  const root = useMemo(() => new Group(), []);
  const active = useRef(new Map<number, Body>());
  const spare = useRef<Body[]>([]);
  const environment = useRef({ at: -1, hour: 12, snow: 0 });
  const frame = useRef(0);
  const scratch = useMemo(
    () => ({
      frustum: new Frustum(),
      matrix: new Matrix4(),
      sphere: new Sphere(new Vector3(), 1.5),
      hand: new Vector3(),
    }),
    [],
  );

  useEffect(() => {
    const bodies = active.current;
    const pool = spare.current;
    return () => {
      for (const body of [...bodies.values(), ...pool]) {
        body.mixer.stopAllAction();
        body.materials.forEach((material) => material.dispose());
        body.root.removeFromParent();
      }
      bodies.clear();
      pool.length = 0;
    };
  }, [population]);

  useEffect(() => {
    const bodies = castBodies.current;
    return () => {
      for (const body of bodies.values()) {
        body.mixer.stopAllAction();
        body.held.forEach((object) => object.removeFromParent());
      }
      bodies.clear();
    };
  }, [cast]);

  const createBody = (role: Role): Body => {
    const template = templates[role];
    const object = clone(template.scene);
    const materials: Material[] = [];
    object.traverse((child) => {
      if (!(child instanceof SkinnedMesh)) return;
      // Its own copy, so that one villager can fade without the others.
      const material = (child.material as Material).clone();
      child.material = material;
      materials.push(material);
      // Never in the way of a tap on a hotspot or on Frosty.
      child.raycast = () => {};
      // Skinned bounds lag behind the walk; the group is culled by distance.
      child.frustumCulled = false;
    });
    const group = new Group();
    group.add(object);
    root.add(group);
    const mixer = new AnimationMixer(object);
    const action = (name: string) => {
      const clip = template.clips.find((c) => c.name === name);
      return clip && mixer.clipAction(clip);
    };
    const height = lightCrowd.heights[role] ?? 1.75;
    const fit = accessoryScale(height);
    const hat = new Mesh(hatGeometry(0), accessoryMaterial("#ffffff"));
    const scarf = new Mesh(scarfGeometry(), accessoryMaterial("#ffffff"));
    for (const piece of [hat, scarf]) {
      piece.raycast = () => {};
      piece.scale.setScalar(fit);
      piece.visible = false;
      group.add(piece);
    }
    hat.position.y = headY(height);
    scarf.position.y = neckY(height);
    return {
      hat,
      scarf,
      height,
      role,
      root: group,
      mixer,
      idle: action("Idle"),
      walk: action("Walk"),
      materials,
      stride: 0,
      owed: 0,
      rig: findRig(object),
      pose: "none",
      blend: 0,
      held: new Map(),
    };
  };

  /** Drives a figure that is already in the scene, where it stands. */
  const adoptBody = (agent: CastMember, figure: Object3D): Body => {
    figure.traverse((child) => {
      if (!(child instanceof SkinnedMesh)) return;
      child.raycast = () => {};
      child.frustumCulled = false;
    });
    const mixer = new AnimationMixer(figure);
    const clips =
      castModels[Object.keys(CAST_URLS).indexOf(agent.model)]!.animations;
    const action = (name: string) => {
      const clip = clips.find((c) => c.name === name)?.clone();
      if (!clip) return undefined;
      // The clip names bones as in its own file; point each at this figure's.
      for (const track of clip.tracks) {
        const dot = track.name.lastIndexOf(".");
        const bone = findPart(figure, track.name.slice(0, dot));
        if (bone) track.name = bone.uuid + track.name.slice(dot);
      }
      return mixer.clipAction(clip);
    };
    const body: Body = {
      role: agent.model === "caroler" ? "caroler" : "child",
      root: figure as Group,
      mixer,
      idle: action("Idle"),
      walk: action("Walk"),
      materials: [],
      stride: 0,
      owed: 0,
      rig: findRig(figure),
      pose: "none",
      blend: 0,
      held: new Map(),
    };
    dress(body, agent);
    return body;
  };

  const takeBody = (agent: Agent): Body => {
    const index = spare.current.findIndex((b) => b.role === agent.role);
    const body =
      index < 0 ? createBody(agent.role) : spare.current.splice(index, 1)[0]!;
    dress(body, agent);
    return body;
  };

  /** A pooled body must not remember whoever wore it last. */
  const dress = (body: Body, agent: Agent | CastMember) => {
    resetRig(body.rig);
    body.pose = "none";
    body.blend = 0;
    body.owed = 0;
    body.stride = agent.moving ? 1 : 0;
    body.held.forEach((object) => (object.visible = false));
    body.root.rotation.set(0, agent.heading, 0, "YXZ");
    if ("look" in agent) wear(body, agent);
    // Both clips run all the time and are only reweighted, so that a walk
    // never restarts from its first frame. Out of step with each other.
    for (const [clip, weight] of [
      [body.idle, 1 - body.stride],
      [body.walk, body.stride],
    ] as const) {
      clip?.reset().setEffectiveWeight(weight).play();
      if (clip) clip.time = (agent.id % 7) * 0.19;
    }
    body.mixer.update(0);
    keepClip(body.rig);
  };

  /** Outfit, size and accessories, so that no two neighbours are alike. */
  const wear = (body: Body, agent: Agent) => {
    const { look } = agent;
    body.root.scale.setScalar(look.scale);
    const tint = TINTS[look.tint] ?? TINTS[0];
    for (const material of body.materials)
      (material as MeshStandardMaterial).color?.set(tint);
    body.idle?.setEffectiveTimeScale(look.tempo);
    const { hat, scarf } = body;
    if (hat) {
      hat.visible = look.hat >= 0;
      if (hat.visible) {
        const kind = look.hat % HAT_KINDS;
        hat.geometry = hatGeometry(kind);
        hat.material = accessoryMaterial(hatColour(kind, agent.id + look.hat));
      }
    }
    if (scarf) {
      scarf.visible = look.scarf >= 0;
      if (scarf.visible)
        scarf.material = accessoryMaterial(
          SCARF_COLOURS[look.scarf % SCARF_COLOURS.length]!,
        );
    }
  };

  const pieces = useMemo(createSetPieces, [stage]);

  /** Puts the prop in the villager's hands, upright and in front. */
  const hold = (body: Body, agent: Agent | CastMember) => {
    for (const [name, object] of body.held)
      object.visible = name === agent.prop;
    if (!agent.prop) return;
    let object = body.held.get(agent.prop);
    if (!object) {
      object = createProp(agent.prop);
      body.held.set(agent.prop, object);
      body.root.add(object);
    }
    const { rightHand, leftHand } = body.rig;
    if (!rightHand || !leftHand) return;
    body.root.updateWorldMatrix(true, true);
    rightHand.getWorldPosition(object.position);
    const twoHanded = ["gift", "log", "songbook", "camera", "hay"].includes(
      agent.prop,
    );
    if (twoHanded)
      object.position
        .add(leftHand.getWorldPosition(scratch.hand))
        .divideScalar(2);
    body.root.worldToLocal(object.position);
  };

  const cost = useRef(0);
  const stepCost = useRef(0);
  useFrame((state, delta) => {
    if (!visible) return;
    const began = import.meta.env.DEV ? performance.now() : 0;
    // Slow frames must not slow the villagers down; long pauses are dropped.
    const dt = Math.min(delta, 0.5);
    const now = state.clock.elapsedTime;
    if (now - environment.current.at > 1) {
      const { hour, weather } = environmentNow();
      environment.current = { at: now, hour, snow: weather.snow };
    }
    const { camera } = state;
    scratch.matrix.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    scratch.frustum.setFromProjectionMatrix(scratch.matrix);
    const hidden = (x: number, z: number) => {
      scratch.sphere.center.set(x, 1, z);
      return !scratch.frustum.intersectsSphere(scratch.sphere);
    };
    const player = playerPosition.current;
    const stepped = import.meta.env.DEV ? performance.now() : 0;
    // With reduced motion the village is populated once and then holds still.
    if (!reducedMotion || population.agents.length === 0) {
      const steps = Math.max(1, Math.ceil(dt / 0.1));
      for (let i = 0; i < steps; i++) {
        population.step(dt / steps, {
          hour: environment.current.hour,
          snow: environment.current.snow,
          player: player && [player.x, player.z],
          hidden,
        });
        if (!reducedMotion) cast.step(dt / steps);
      }
    }

    if (import.meta.env.DEV)
      stepCost.current +=
        (performance.now() - stepped - stepCost.current) * 0.1;
    frame.current += 1;
    const animate = (agent: Agent | CastMember, body: Body, seen: boolean) => {
      body.root.visible = seen;
      body.owed += reducedMotion ? 0 : dt;
      if (!body.root.visible) return;

      const lift = overBoards(agent.x, agent.z);
      body.root.position.set(agent.x, 0.04 + agent.y + lift, agent.z);
      // Angels and tumbles lie on their backs; everyone else stands.
      const lying = agent.pose === "angel" || agent.pose === "fall";
      body.root.rotation.order = "YXZ";
      body.root.rotation.x +=
        ((lying ? -Math.PI / 2 : 0) - body.root.rotation.x) *
        Math.min(1, dt * 5);
      if (lying) body.root.position.y = 0.3;
      if (agent.pose === "sit" || agent.pose === "sitEat")
        body.root.position.y -= 0.22;
      const turn = agent.heading - body.root.rotation.y;
      body.root.rotation.y +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
      for (const material of body.materials) {
        material.transparent = agent.alpha < 1;
        material.opacity = agent.alpha;
      }
      body.walk?.setEffectiveTimeScale((agent.speed * agent.pace) / 1.2);
      // What the browser is really showing, for tests and development.
      if (import.meta.env.DEV)
        Object.assign(body.root.userData, { id: agent.id, pose: agent.pose });
      // Beyond conversation distance a third of the frame rate looks the same,
      // and well beyond it a quarter does.
      const away = camera.position.distanceToSquared(body.root.position);
      const every = away > 2500 ? 4 : away > 600 ? 3 : 1;
      if ((frame.current + agent.id) % every === 0) {
        const ease = (agent.moving ? 1 : -1) * body.owed * 4;
        body.stride = Math.max(0, Math.min(1, body.stride + ease));
        body.idle?.setEffectiveWeight(1 - body.stride);
        body.walk?.setEffectiveWeight(body.stride);
        restoreClip(body.rig);
        body.mixer.update(body.owed);
        keepClip(body.rig);
        body.owed = 0;
        // Ease out of one gesture before easing into the next.
        const changing = agent.pose !== body.pose;
        body.blend += (changing ? -1 : 1) * dt * 5;
        body.blend = Math.max(0, Math.min(1, body.blend));
        if (changing && body.blend === 0) body.pose = agent.pose;
        // Choir members share the clock, so they move as one.
        const beat = body.pose === "sing" ? now : now + agent.id * 0.7;
        applyPose(body.rig, poseTargets(body.pose, beat), body.blend);
        hold(body, agent);
      }
    };
    // Who is worth a skeleton: the nearest villagers on screen. Re-decided a
    // few times a second, and sticky so that nobody flickers between forms.
    const present = new Set<number>();
    const eye = camera.position;
    const limit = FULL_BODIES[mobile ? "mobile" : "desktop"];
    if (now - lod.current.at > 0.2) {
      lod.current.at = now;
      // Whoever already has a skeleton counts as a little closer, so that two
      // villagers at much the same distance never keep trading places.
      const near = population.agents
        .filter((a) => a.alpha > 0 && !hidden(a.x, a.z))
        .map((a) => ({
          a,
          d:
            ((a.x - eye.x) ** 2 + (a.z - eye.z) ** 2) *
            (lod.current.full.has(a.id) ? 0.7 : 1),
        }))
        .sort((p, q) => p.d - q.d);
      const keep = new Set<number>();
      // Distance is across the ground, so a high camera does not demote
      // everyone: what matters is how big they are on screen.
      const reach = (FULL_RANGE + eye.y * 0.6) ** 2;
      for (const { a, d } of near) {
        if (keep.size >= limit || d > reach) break;
        keep.add(a.id);
      }
      lod.current.full = keep;
    }
    const crowd = crowdFigures.current;
    crowd.length = 0;
    let seen = 0;
    for (const agent of population.agents) {
      if (agent.alpha <= 0) continue;
      const inView = !hidden(agent.x, agent.z);
      if (inView) seen++;
      if (lod.current.full.has(agent.id) && inView) {
        present.add(agent.id);
        let body = active.current.get(agent.id);
        if (!body) {
          body = takeBody(agent);
          active.current.set(agent.id, body);
        }
        animate(agent, body, true);
      } else if (inView) crowd.push(agent);
    }
    lightCrowd.update(crowd, reducedMotion ? 0 : now);
    counts.current = {
      full: present.size,
      light: crowd.length,
      seen,
      present: population.agents.length,
    };
    cast.agents.forEach((agent, i) => {
      const group = agent.model === "kid" ? "figures.kids" : "figures.carolers";
      if (!hasGroup(stage, group)) return;
      let body = castBodies.current.get(agent.id);
      if (!body) {
        body = adoptBody(agent, figures[i]!);
        castBodies.current.set(agent.id, body);
      }
      // Part of the scene, so never taken out of it.
      animate(agent, body, true);
    });
    for (const [id, body] of active.current) {
      if (present.has(id)) continue;
      body.root.visible = false;
      body.mixer.stopAllAction();
      spare.current.push(body);
      active.current.delete(id);
    }

    const running = new Map(
      population.groups.flatMap((g) =>
        g.act && g.act.time > 0 ? [[g.act.venue.id, g] as const] : [],
      ),
    );
    pieces.update(running, now);
    // At the quietest stage only the woodpile is out; the stalls are bare.
    for (const piece of pieces.group.children)
      if (stage === 1) piece.visible = piece.position.z > 33;

    const canvas = state.gl.domElement;
    if (import.meta.env.DEV)
      (window as { __villagers?: () => unknown }).__villagers = () =>
        [...active.current, ...castBodies.current].flatMap(([id, body]) =>
          body.root.visible
            ? [
                {
                  id,
                  role: body.role,
                  cast: cast.agents[-1 - id]?.key,
                  task: cast.agents[-1 - id]?.task,
                  x: body.root.position.x,
                  z: body.root.position.z,
                  pose: body.pose,
                  walking: body.stride > 0.5,
                  thigh: body.rig.bones.LeftUpLeg?.[0].quaternion.toArray(),
                  arm: body.rig.bones.RightArm?.[0].quaternion.toArray(),
                },
              ]
            : [],
        );
    const c = counts.current;
    const summary = `${c.present}`;
    canvas.dataset.activities = [...running.keys()].join(" ");
    canvas.dataset.crowdFull = `${c.full}`;
    canvas.dataset.crowdLight = `${c.light}`;
    canvas.dataset.crowdSeen = `${c.seen}`;
    canvas.dataset.crowdGoal = `${population.goal ?? ""}`;
    if (canvas.dataset.villagers !== summary) {
      canvas.dataset.villagers = summary;
      canvas.dataset.crowd = population.level;
    }
    if (import.meta.env.DEV) {
      // What the villagers cost the main thread each frame, smoothed.
      cost.current += (performance.now() - began - cost.current) * 0.1;
      canvas.dataset.crowdMs = cost.current.toFixed(2);
      canvas.dataset.crowdStepMs = stepCost.current.toFixed(2);
      (window as { __population?: unknown }).__population = population;
      (window as { __crowdRoots?: unknown }).__crowdRoots = [
        root,
        lightCrowd.group,
        pieces.group,
      ];
    }
  });

  return (
    <group visible={visible}>
      <primitive object={root} dispose={null} />
      <primitive object={lightCrowd.group} dispose={null} />
      <primitive object={pieces.group} dispose={null} />
    </group>
  );
}
