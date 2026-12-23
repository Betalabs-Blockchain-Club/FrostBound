import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BoxGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from "three";
import { glowLevel } from "../atmosphere/glow.js";
import { BRIDGE, ROADS } from "../townPlan.js";
import {
  flagPosts,
  gatewaySite,
  stageSite,
  streetBanners,
  treeBannerSites,
} from "./sites.js";
import {
  BANNER_SIZE,
  fabricTexture,
  woodBoardTexture,
  type BannerName,
  type BannerShape,
} from "./signs.js";

const WOOD = "#4a2e16";
const GOLD = "#d9a93d";

interface Kit {
  group: Group;
  /** Street banners with the rank at which each appears. */
  banners: { group: Group; rank: number }[];
  signs: MeshStandardMaterial[];
  /** The big structures (gateway, festival stage) the camera must not enter. */
  solids: Group[];
  count: number;
  dispose: () => void;
}

/** A lit sign face: the picture, plus enough self-light to read at night. */
function lit(
  map: Texture,
  extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {},
) {
  return new MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: new Color("#ffd890"),
    emissiveIntensity: 0.15,
    roughness: 0.75,
    ...extra,
  });
}

function build(
  stage: number,
  posts: readonly { x: number; z: number; rank: number }[],
  open: (x: number, z: number) => boolean,
  groundY: (x: number, z: number) => number,
): Kit {
  const group = new Group();
  group.name = "brand-signs";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const signs: MeshStandardMaterial[] = [];
  const geo = <T extends BufferGeometry>(g: T) => (geometries.push(g), g);
  const mat = <T extends Material>(m: T) => (materials.push(m), m);
  const tex = <T extends Texture>(t: T) => (textures.push(t), t);
  const sign = (m: MeshStandardMaterial) => (signs.push(m), mat(m));
  const wood = mat(new MeshStandardMaterial({ color: WOOD, roughness: 0.85 }));
  const gold = mat(
    new MeshStandardMaterial({ color: GOLD, roughness: 0.35, metalness: 0.55 }),
  );
  const snow = mat(
    new MeshStandardMaterial({ color: "#f2f6ff", roughness: 0.95 }),
  );
  const green = mat(
    new MeshStandardMaterial({
      color: "#1f6a3f",
      roughness: 0.9,
      flatShading: true,
    }),
  );
  const red = mat(
    new MeshStandardMaterial({ color: "#b3262f", roughness: 0.6 }),
  );
  const grand = stage >= 4;
  const avoid = posts.map((p) => [p.x, p.z] as const);
  const festive = stage >= 3;
  const put = (mesh: Mesh, x: number, y: number, z: number, parent: Group) => {
    mesh.position.set(x, y, z);
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  };

  // ---- The entrance gateway, over the avenue into the square.
  const site = gatewaySite(open);
  const gate = new Group();
  const base = groundY(site.x, site.z);
  gate.position.set(site.x, base, site.z);
  const scale = grand ? 1.3 : stage >= 3 ? 1.1 : 0.9;
  const half = site.half;
  const postHeight = 6.2 * (grand ? 1.12 : 1);
  const boardW = half * 2 + 0.9;
  const boardH = 2.2 * scale;
  const boardY = postHeight - boardH / 2 - 0.35;
  const post = geo(new BoxGeometry(0.55, postHeight, 0.55));
  for (const side of [-1, 1]) {
    put(new Mesh(post, wood), side * half, postHeight / 2, 0, gate);
    put(
      new Mesh(geo(new BoxGeometry(0.8, 0.18, 0.8)), gold),
      side * half,
      postHeight + 0.02,
      0,
      gate,
    );
    put(
      new Mesh(geo(new BoxGeometry(0.72, 0.14, 0.72)), snow),
      side * half,
      postHeight + 0.18,
      0,
      gate,
    );
  }
  const face = sign(lit(tex(woodBoardTexture(boardW / boardH, grand))));
  const board = new Mesh(geo(new BoxGeometry(boardW, boardH, 0.3)), [
    wood,
    wood,
    wood,
    wood,
    face,
    face,
  ]);
  put(board, 0, boardY, 0, gate);
  // Gold trim round the board; grander at the last stage.
  const trim = (w: number, h: number, t: number) => {
    const bar = geo(new BoxGeometry(w, t, 0.36));
    const side = geo(new BoxGeometry(t, h, 0.36));
    put(new Mesh(bar, gold), 0, boardY + h / 2, 0, gate);
    put(new Mesh(bar, gold), 0, boardY - h / 2, 0, gate);
    put(new Mesh(side, gold), -w / 2, boardY, 0, gate);
    put(new Mesh(side, gold), w / 2, boardY, 0, gate);
  };
  trim(boardW + 0.06, boardH + 0.06, grand ? 0.14 : 0.08);
  put(
    new Mesh(geo(new BoxGeometry(boardW + 0.4, 0.2, 0.7)), snow),
    0,
    boardY + boardH / 2 + 0.2,
    0,
    gate,
  );
  if (festive) {
    // Garland swung under the board, with red bows at the posts.
    const swag = (drop: number, y: number, r: number) => {
      const curve = new CatmullRomCurve3([
        new Vector3(-half, y, 0.35),
        new Vector3(-half / 2, y - drop * 0.8, 0.4),
        new Vector3(0, y - drop, 0.4),
        new Vector3(half / 2, y - drop * 0.8, 0.4),
        new Vector3(half, y, 0.35),
      ]);
      put(
        new Mesh(geo(new TubeGeometry(curve, 28, r, 6, false)), green),
        0,
        0,
        0,
        gate,
      );
    };
    swag(0.8, boardY - boardH / 2 - 0.1, 0.16);
    for (const side of [-1, 1])
      put(
        new Mesh(geo(new IcosahedronGeometry(0.28, 0)), red),
        side * half,
        boardY - boardH / 2 - 0.12,
        0.4,
        gate,
      );
  }
  if (grand) {
    swag2(gate, half, boardY, boardH, geo, green, put);
    // Lanterns on the posts, a star over the board, wreaths on the posts.
    const lantern = mat(
      new MeshStandardMaterial({
        color: "#ffcf86",
        emissive: new Color("#ffb85a"),
        emissiveIntensity: 1.2,
      }),
    );
    for (const side of [-1, 1]) {
      put(
        new Mesh(geo(new CylinderGeometry(0.28, 0.2, 0.62, 6)), lantern),
        side * half,
        postHeight + 0.62,
        0,
        gate,
      );
      put(
        new Mesh(geo(new CylinderGeometry(0.08, 0.36, 0.32, 6)), red),
        side * half,
        postHeight + 1.08,
        0,
        gate,
      );
    }
    const star = mat(
      new MeshStandardMaterial({
        color: "#ffd88a",
        emissive: new Color("#ffb440"),
        emissiveIntensity: 1.1,
      }),
    );
    put(
      new Mesh(geo(new IcosahedronGeometry(0.5, 0)), star),
      0,
      boardY + boardH / 2 + 0.85,
      0,
      gate,
    );
    for (const side of [-1, 1])
      for (const z of [-1, 1]) {
        const ring = put(
          new Mesh(geo(new CylinderGeometry(0.42, 0.42, 0.14, 14)), green),
          side * half,
          postHeight * 0.45,
          z * 0.34,
          gate,
        );
        ring.rotation.x = Math.PI / 2;
      }
  }
  group.add(gate);
  const solids: Group[] = [gate];

  // ---- Fabric of each kind, made once and shared.
  const cloths = new Map<string, MeshStandardMaterial>();
  const cloth = (
    name: BannerName,
    tone: "green" | "burgundy",
    shape: BannerShape,
  ) => {
    const key = `${name}-${tone}-${shape}`;
    let m = cloths.get(key);
    if (!m) {
      m = sign(lit(tex(fabricTexture(name, tone, shape)), { alphaTest: 0.5 }));
      cloths.set(key, m);
    }
    return m;
  };
  const planeOf = (shape: BannerShape, width: number) => {
    const [w, h] = BANNER_SIZE[shape];
    return geo(new PlaneGeometry(width, (width * h) / w));
  };

  // ---- Banners round the square and the Common Tree, facing the tree: the
  // first and third carry the institute, the second the club.
  const squares = treeBannerSites(open, ROADS, avoid);
  squares.forEach((s, i) => {
    const g = new Group();
    g.position.set(s.x, groundY(s.x, s.z), s.z);
    g.rotation.y = Math.atan2(s.nx, s.nz);
    const k = grand ? 1.2 : 1;
    const half = s.half * k;
    const h = i === 0 ? 5.2 : 4.6;
    for (const side of [-1, 1]) {
      put(
        new Mesh(geo(new BoxGeometry(0.2, h, 0.2)), wood),
        side * half,
        h / 2,
        0,
        g,
      );
      put(
        new Mesh(geo(new IcosahedronGeometry(0.2, 0)), gold),
        side * half,
        h + 0.14,
        0,
        g,
      );
    }
    const rod = new Mesh(
      geo(new CylinderGeometry(0.07, 0.07, half * 2, 8)),
      gold,
    );
    rod.rotation.z = Math.PI / 2;
    put(rod, 0, h - 0.5, 0, g);
    const name: BannerName = i === 1 ? "club" : "institute";
    const fabric = cloth(
      name,
      i === 1 ? "burgundy" : i === 0 ? "green" : "burgundy",
      "wide",
    );
    const w = half * 2 - 0.3;
    const plane = planeOf("wide", w);
    const drop = (w * BANNER_SIZE.wide[1]) / BANNER_SIZE.wide[0];
    const front = new Mesh(plane, fabric);
    put(front, 0, h - 0.55 - drop / 2, 0.03, g);
    const back = new Mesh(plane, fabric);
    back.rotation.y = Math.PI;
    put(back, 0, h - 0.55 - drop / 2, -0.03, g);
    if (grand || i === 0) {
      const bauble = geo(new SphereGeometry(0.09, 6, 4));
      for (let n = 0; n <= 14; n++)
        put(
          new Mesh(bauble, gold),
          -w / 2 + (n / 14) * w,
          h - 0.55 - drop - 0.05,
          0.04,
          g,
        );
    }
    group.add(g);
  });

  // ---- Small banners on lantern posts along the streets.
  const banners: Kit["banners"] = [];
  const tallPlane = planeOf("tall", 0.8);
  const arm = geo(new BoxGeometry(1, 0.06, 0.06));
  const streets = streetBanners(posts, ROADS);
  streets.forEach((b, i) => {
    const g = new Group();
    g.position.set(b.x, groundY(b.x, b.z), b.z);
    const yaw = Math.atan2(b.along[0], b.along[1]);
    const mount = new Group();
    mount.position.set(b.across[0] * 0.5, 0, b.across[1] * 0.5);
    const armMesh = new Mesh(arm, gold);
    armMesh.rotation.y = Math.atan2(-b.across[1], b.across[0]);
    armMesh.scale.set(0.95, 1, 1);
    put(armMesh, 0, 3.56, 0, mount);
    const fabric = cloth(b.kind, i % 2 ? "burgundy" : "green", "tall");
    const front = new Mesh(tallPlane, fabric);
    front.rotation.y = yaw;
    put(front, 0, 2.78, 0, mount);
    const back = new Mesh(tallPlane, fabric);
    back.rotation.y = yaw + Math.PI;
    put(back, 0, 2.78, 0, mount);
    g.add(mount);
    g.visible = false;
    group.add(g);
    banners.push({ group: g, rank: b.rank });
  });

  // ---- Institute flags on lantern posts, and at both ends of the bridge.
  const flagPlane = planeOf("flag", 0.95);
  const flagRod = geo(new BoxGeometry(1.1, 0.04, 0.04));
  const flags = flagPosts(posts, ROADS, BRIDGE);
  flags.forEach((f, i) => {
    const g = new Group();
    g.position.set(f.x, groundY(f.x, f.z), f.z);
    const fabric = cloth("institute", i % 2 ? "burgundy" : "green", "flag");
    const yaw = Math.atan2(f.across[0], f.across[1]);
    const mount = new Group();
    mount.position.set(f.along[0] * 0.58, 0, f.along[1] * 0.58);
    const rod = new Mesh(flagRod, gold);
    rod.rotation.y = Math.atan2(-f.along[1], f.along[0]);
    put(rod, 0, 3.3, 0, mount);
    const front = new Mesh(flagPlane, fabric);
    front.rotation.y = yaw;
    put(front, 0, 3.3 - 0.29, 0, mount);
    const back = new Mesh(flagPlane, fabric);
    back.rotation.y = yaw + Math.PI;
    put(back, 0, 3.3 - 0.29, 0, mount);
    g.add(mount);
    g.visible = false;
    group.add(g);
    banners.push({ group: g, rank: f.rank });
  });

  // ---- The festival stage: both names, large, on a backdrop over a plank floor.
  const spot = stageSite(
    open,
    ROADS,
    avoid,
    squares.map((q) => [q.x, q.z] as const),
  );
  if (spot) {
    const g = new Group();
    g.name = "festival-stage";
    g.position.set(spot.x, groundY(spot.x, spot.z), spot.z);
    g.rotation.y = Math.atan2(spot.nx, spot.nz);
    const hw = spot.halfW * (grand ? 1.1 : 1);
    const d = spot.depth;
    const floor = mat(
      new MeshStandardMaterial({ color: "#8a5a2b", roughness: 0.9 }),
    );
    put(
      new Mesh(geo(new BoxGeometry(hw * 2, 0.07, d)), floor),
      0,
      0.04,
      -d / 2,
      g,
    );
    const bh = grand ? 3.3 : 2.8;
    const backdrop = sign(lit(tex(woodBoardTexture((hw * 2) / bh, grand))));
    put(
      new Mesh(geo(new BoxGeometry(hw * 2, bh, 0.25)), [
        wood,
        wood,
        wood,
        wood,
        backdrop,
        wood,
      ]),
      0,
      bh / 2 + 0.9,
      -d,
      g,
    );
    for (const side of [-1, 1]) {
      put(
        new Mesh(geo(new BoxGeometry(0.4, 5.4, 0.4)), wood),
        side * hw,
        2.7,
        -0.2,
        g,
      );
      put(
        new Mesh(geo(new BoxGeometry(0.4, 4.6, 0.4)), wood),
        side * hw,
        2.3,
        -d,
        g,
      );
      // Burgundy curtains hung at each side of the backdrop.
      put(
        new Mesh(
          geo(new BoxGeometry(1.2, 3.6, 0.1)),
          mat(new MeshStandardMaterial({ color: "#6e1429", roughness: 0.9 })),
        ),
        side * (hw - 0.9),
        2.6,
        -d + 0.5,
        g,
      );
    }
    // Header beam with snow and gold trim.
    put(
      new Mesh(
        geo(new BoxGeometry(hw * 2 + 0.8, 0.7, 0.34)),
        mat(new MeshStandardMaterial({ color: "#6e1429", roughness: 0.9 })),
      ),
      0,
      5.1,
      -0.2,
      g,
    );
    put(
      new Mesh(geo(new BoxGeometry(hw * 2 + 0.9, 0.08, 0.4)), gold),
      0,
      4.74,
      -0.2,
      g,
    );
    put(
      new Mesh(geo(new BoxGeometry(hw * 2 + 1.1, 0.2, 0.6)), snow),
      0,
      5.55,
      -0.2,
      g,
    );
    if (festive) {
      const swagCurve = new CatmullRomCurve3([
        new Vector3(-hw, 4.7, -0.05),
        new Vector3(-hw / 2, 4.25, 0),
        new Vector3(0, 4.15, 0),
        new Vector3(hw / 2, 4.25, 0),
        new Vector3(hw, 4.7, -0.05),
      ]);
      put(
        new Mesh(geo(new TubeGeometry(swagCurve, 28, 0.14, 6, false)), green),
        0,
        0,
        0,
        g,
      );
      const warm = mat(
        new MeshStandardMaterial({
          color: "#ffd890",
          emissive: new Color("#ffb85a"),
          emissiveIntensity: 1.1,
        }),
      );
      const bulb = geo(new IcosahedronGeometry(0.1, 0));
      for (let n = 1; n < 14; n++) {
        const p = swagCurve.getPoint(n / 14);
        put(new Mesh(bulb, warm), p.x, p.y - 0.12, 0.1, g);
      }
    }
    if (grand) {
      const star = mat(
        new MeshStandardMaterial({
          color: "#ffd88a",
          emissive: new Color("#ffb440"),
          emissiveIntensity: 1.1,
        }),
      );
      put(
        new Mesh(geo(new IcosahedronGeometry(0.5, 0)), star),
        0,
        6.15,
        -0.2,
        g,
      );
      // The institute again, on either side of the proscenium.
      for (const side of [-1, 1]) {
        const f = cloth("institute", side < 0 ? "green" : "burgundy", "tall");
        const m = new Mesh(planeOf("tall", 1.1), f);
        put(m, side * (hw + 0.85), 3.0, 0.0, g);
        const back = new Mesh(planeOf("tall", 1.1), f);
        back.rotation.y = Math.PI;
        put(back, side * (hw + 0.85), 3.0, -0.03, g);
      }
    }
    group.add(g);
    solids.push(g);
  }

  return {
    group,
    banners,
    signs,
    solids,
    count: 1 + squares.length + streets.length + flags.length + (spot ? 1 : 0),
    dispose() {
      group.removeFromParent();
      geometries.forEach((x) => x.dispose());
      materials.forEach((x) => x.dispose());
      textures.forEach((x) => x.dispose());
    },
  };
}

/** A second, fuller garland over the first, for the last stage. */
function swag2(
  gate: Group,
  half: number,
  boardY: number,
  boardH: number,
  geo: <T extends BufferGeometry>(g: T) => T,
  green: Material,
  put: (m: Mesh, x: number, y: number, z: number, p: Group) => Mesh,
) {
  const y = boardY + boardH / 2 + 0.35;
  const curve = new CatmullRomCurve3([
    new Vector3(-half, y, 0.5),
    new Vector3(-half / 2, y + 0.35, 0.55),
    new Vector3(0, y + 0.5, 0.55),
    new Vector3(half / 2, y + 0.35, 0.55),
    new Vector3(half, y, 0.5),
  ]);
  put(
    new Mesh(geo(new TubeGeometry(curve, 28, 0.13, 6, false)), green),
    0,
    0,
    0,
    gate,
  );
}

/**
 * The village's attribution, in the world: a gateway over the main avenue,
 * festive banners by the Common Tree, and small banners on the street posts.
 * Subtle in the early stages, grander at the last. Paint and wood only; no UI.
 */
export function BrandSigns({
  stage,
  progress,
  posts,
  open,
  groundY,
  visible,
  onSolids,
}: {
  stage: number;
  progress: number;
  posts: readonly { x: number; z: number; rank: number }[];
  open: (x: number, z: number) => boolean;
  groundY: (x: number, z: number) => number;
  visible: boolean;
  /** Told which structures are solid, so the camera can keep clear of them. */
  onSolids?: (solids: Group[]) => void;
}) {
  const kit = useRef<Kit | null>(null);
  const holder = useRef<Group>(null);
  const built = useMemo(() => {
    if (typeof document === "undefined") return null;
    return build(stage, posts, open, groundY);
  }, [stage, posts, open, groundY]);
  useEffect(() => {
    kit.current = built;
    const parent = holder.current;
    if (built && parent) parent.add(built.group);
    onSolids?.(built?.solids ?? []);
    if (import.meta.env.DEV) (window as { __brand?: unknown }).__brand = built;
    return () => {
      onSolids?.([]);
      built?.dispose();
    };
    // `onSolids` only reports; a new function must not rebuild the signs.
  }, [built]);
  useFrame(() => {
    const k = kit.current;
    if (!k) return;
    // Self-light follows the night: readable under the lanterns, never glaring.
    const emissive = 0.15 + 0.5 * glowLevel.value;
    for (const m of k.signs) m.emissiveIntensity = emissive;
    for (const b of k.banners) b.group.visible = progress >= b.rank;
  });
  return <group ref={holder} visible={visible} />;
}
