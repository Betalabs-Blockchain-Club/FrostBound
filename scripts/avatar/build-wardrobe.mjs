/*
 * Builds the avatar's mesh and animation files.
 *
 *   node scripts/avatar/build-wardrobe.mjs
 *
 * The Polyfork wardrobe module is licensed for use in games but not for
 * redistribution, so it stays in apps/web/polyfork-source and never reaches a
 * browser. This runs it here and writes only the meshes it produces.
 * Animation clips: vinish.dev (CC BY 4.0), resampled and renamed here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const sources = path.join(root, "apps/web/polyfork-source");
const out = path.join(root, "apps/web/public/assets/avatar");

export const ITEMS = {
  hair: "cropped-hair side-part buzz bob bun ponytail long-hair afro",
  eyes: "glasses aviators cateyes monocle",
  face: "full-beard moustache goatee stubble freckles blush",
  hat: "beanie cap flat-cap felt-hat wide-brim top-hat toque pirate-hat bonnet headscarf headwrap headset",
  top: "t-shirt shirt workshirt tunic gown jumpsuit",
  coat: "jumper hoodie coat long-coat frock-coat dress-coat tailcoat waistcoat shell-jacket robe apron long-skirt",
  bottom: "pants shorts pleated-skirt dungarees",
  feet: "sneakers ankle-boots tall-boots work-boots chelsea-boots low-shoes slides",
  hands: "work-gloves wristwatch bangles",
  belt: "belt sash",
  back: "backpack pack shoulder-bag tote-bag skis",
  neck: "scarf mantle stole pearls lanyard hoop-earrings",
};
const REGIONS = [
  "ears",
  "feet",
  "hair",
  "legs",
  "seat",
  "sleeves",
  "trunk",
  "waist",
];
const VARIANTS = {
  adult: { age: "adult", figure: "masculine" },
  "adult-fem": { age: "adult", figure: "feminine" },
  child: { age: "kid", figure: "masculine" },
};
/** Extra fittings for items whose shape depends on what else is worn. */
const ALT = {
  hair: { hat: "beanie" },
  neck: { coat: "coat" },
  back: { coat: "coat" },
  belt: { coat: "coat" },
};
const UNDER = {
  coat: { top: "shirt" },
  neck: { top: "shirt" },
  back: { top: "shirt" },
  belt: { top: "shirt", bottom: "pants" },
};

const moduleSource = fs.readFileSync(
  path.join(sources, "kit-christmas-village-fbc27a/suburban-resident.mjs"),
  "utf8",
);
const temporary = path.join(sources, ".build-wardrobe.tmp.mjs");
fs.writeFileSync(
  temporary,
  `${moduleSource}\nexport { createCharacter, WARDROBE, ZONE_DEFAULTS, PALETTE };\n`,
);

let engine;
try {
  engine = await import(temporary);
} finally {
  fs.rmSync(temporary);
}
const { createCharacter, WARDROBE, ZONE_DEFAULTS, PALETTE, palette } = engine;
for (const region of REGIONS)
  WARDROBE[`cover-${region}`] = { slot: "belt", covers: [region], build() {} };

const zoneNames = [
  ...new Set([
    ...Object.keys(PALETTE ?? {}),
    ...Object.keys(ZONE_DEFAULTS),
    ...Object.keys(palette),
  ]),
];

function build(variant, wear, colours = {}) {
  const spec = Object.fromEntries(
    Object.entries(wear).map(([slot, name]) => [slot, { name }]),
  );
  return createCharacter({
    ...VARIANTS[variant],
    build: 0.85,
    expression: "neutral",
    palette: { ...palette, ...colours },
    wear: spec,
  });
}

const meshNamed = (character, name) => {
  let found = null;
  character.traverse((node) => {
    if (node.isMesh && node.name === name) found = node;
  });
  return found;
};

const srgb = (v) =>
  Math.round(
    255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
  );
const attribute = (mesh, name) => mesh.geometry.attributes[name];
const triangleKey = (positions, t) => {
  let key = "";
  for (let i = t * 9; i < t * 9 + 9; i++) key += `${positions[i].toFixed(3)},`;
  return key;
};

/** Which palette zone painted each vertex: change one zone and see what moves. */
function zonesOf(variant, wear, meshName, base) {
  const colours = attribute(base, "color").array;
  const zones = new Uint8Array(colours.length / 3).fill(255);
  zoneNames.forEach((zone, z) => {
    const mesh = meshNamed(
      build(variant, wear, { [zone]: "#00ff00" }),
      meshName,
    );
    const changed = mesh && attribute(mesh, "color").array;
    if (!changed || changed.length !== colours.length) return;
    for (let v = 0; v < zones.length; v++)
      if (
        Math.abs(changed[v * 3] - colours[v * 3]) > 0.004 ||
        Math.abs(changed[v * 3 + 1] - colours[v * 3 + 1]) > 0.004
      )
        zones[v] = z;
  });
  return zones;
}

/**
 * u32 vertex count, then per vertex arrays: i16 position (quarter millimetres),
 * u8 rgb, u8 zone, u8×2 bone, u8×2 weight, u8 cover mask.
 */
function encode(mesh, zones, masks) {
  const position = attribute(mesh, "position").array;
  const colour = attribute(mesh, "color").array;
  const bone = attribute(mesh, "skinIndex");
  const weight = attribute(mesh, "skinWeight");
  const n = position.length / 3;
  const buffer = Buffer.alloc(4 + n * 15);
  buffer.writeUInt32LE(n, 0);
  let at = 4;
  for (let i = 0; i < n * 3; i++, at += 2)
    buffer.writeInt16LE(Math.round(position[i] * 4000), at);
  for (let i = 0; i < n * 3; i++) buffer[at++] = srgb(colour[i]);
  for (let v = 0; v < n; v++) buffer[at++] = zones[v];
  const pairs = Array.from({ length: n }, (_, v) =>
    [0, 1, 2, 3]
      .map((k) => [bone.array[v * 4 + k], weight.array[v * 4 + k]])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2),
  );
  for (const pair of pairs) for (const [index] of pair) buffer[at++] = index;
  for (const pair of pairs) {
    const total = pair[0][1] + pair[1][1] || 1;
    const first = Math.round((pair[0][1] / total) * 255);
    buffer[at++] = first;
    buffer[at++] = 255 - first;
  }
  for (let v = 0; v < n; v++) buffer[at++] = masks ? masks[v] : 0;
  return buffer;
}

fs.rmSync(out, { recursive: true, force: true });
const manifest = {
  zones: zoneNames,
  regions: REGIONS,
  variants: {},
  items: {},
};
const missing = [];

for (const variant of Object.keys(VARIANTS)) {
  fs.mkdirSync(path.join(out, variant), { recursive: true });
  const bare = build(variant, {});
  const body = meshNamed(bare, "body");
  const full = attribute(body, "position").array;
  const masks = new Uint8Array(full.length / 3);
  REGIONS.forEach((region, bit) => {
    const culled = attribute(
      meshNamed(build(variant, { belt: `cover-${region}` }), "body"),
      "position",
    ).array;
    const kept = new Set();
    for (let t = 0; t < culled.length / 9; t++)
      kept.add(triangleKey(culled, t));
    for (let t = 0; t < full.length / 9; t++)
      if (!kept.has(triangleKey(full, t)))
        for (let v = 0; v < 3; v++) masks[t * 3 + v] |= 1 << bit;
  });
  fs.writeFileSync(
    path.join(out, variant, "body.bin"),
    encode(body, zonesOf(variant, {}, "body", body), masks),
  );
  body.updateMatrixWorld(true);
  const bones = body.skeleton.bones;
  manifest.variants[variant] = {
    bones: bones.map((b) => ({
      name: b.name,
      parent: bones.indexOf(b.parent),
      position: b.position.toArray().map((v) => +v.toFixed(5)),
    })),
    height: +bare.userData.height.toFixed(3),
  };

  for (const [slot, list] of Object.entries(ITEMS))
    for (const name of list.split(" ")) {
      const definition = WARDROBE[name];
      if (!definition || definition.slot !== slot) {
        missing.push(`${slot}/${name}`);
        continue;
      }
      const record = (manifest.items[name] ??= {
        slot,
        covers: 0,
        fits: [],
        alt: Boolean(ALT[slot]),
      });
      for (const [suffix, extra] of [
        ["", {}],
        ...(ALT[slot] ? [[".alt", ALT[slot]]] : []),
      ]) {
        const wear = { ...UNDER[slot], ...extra, [slot]: name };
        const mesh = meshNamed(build(variant, wear), `attach-${slot}-mesh`);
        if (!mesh) continue;
        fs.writeFileSync(
          path.join(out, variant, `${name}${suffix}.bin`),
          encode(mesh, zonesOf(variant, wear, mesh.name, mesh)),
        );
        if (!suffix) record.fits.push(variant);
      }
      const covers =
        typeof definition.covers === "function"
          ? definition.covers({})
          : (definition.covers ?? []);
      record.covers = [...covers].reduce(
        (bits, region) => bits | (1 << REGIONS.indexOf(region)),
        record.covers,
      );
    }
  console.log(variant, "done");
}
/* ---- Original accessories the wardrobe has no garment for ---- */
const THREE = await import("three");

/** A head-bound mesh from coloured solids; `zone` 255 keeps its colour. */
function assemble(parts, headBone) {
  const position = [];
  const colour = [];
  const zones = [];
  for (const [geometry, hex, zone = 255] of parts) {
    const flat = geometry.toNonIndexed();
    const c = new THREE.Color(hex);
    const array = flat.attributes.position.array;
    for (let i = 0; i < array.length; i += 3) {
      position.push(array[i], array[i + 1], array[i + 2]);
      colour.push(c.r, c.g, c.b);
      zones.push(zone);
    }
  }
  const n = zones.length;
  const geometry = new THREE.BufferGeometry();
  const set = (name, data, size) =>
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  set("position", position, 3);
  set("color", colour, 3);
  set(
    "skinIndex",
    Array.from({ length: n }, () => [headBone, 0, 0, 0]).flat(),
    4,
  );
  set("skinWeight", Array.from({ length: n }, () => [1, 0, 0, 0]).flat(), 4);
  return [{ geometry }, Uint8Array.from(zones)];
}

const cloth = zoneNames.indexOf("skin") === 0 ? 1 : 0;
for (const variant of Object.keys(VARIANTS)) {
  const headBone = manifest.variants[variant].bones.findIndex(
    (b) => b.name === "Head",
  );
  const body = meshNamed(build(variant, {}), "body");
  const p = attribute(body, "position").array;
  const bone = attribute(body, "skinIndex");
  const box = new THREE.Box3();
  for (let v = 0; v < p.length / 3; v++)
    if (bone.getX(v) === headBone)
      box.expandByPoint(new THREE.Vector3().fromArray(p, v * 3));
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const r = size.x / 2;
  const top = box.max.y;
  const at = (geometry, x, y, z) => geometry.translate(mid.x + x, y, mid.z + z);
  const tube = (from, to, radius) => {
    const a = new THREE.Vector3(mid.x + from[0], from[1], mid.z + from[2]);
    const b = new THREE.Vector3(mid.x + to[0], to[1], mid.z + to[2]);
    const g = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 6);
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        b.clone().sub(a).normalize(),
      ),
    );
    return g.translate(...a.add(b).multiplyScalar(0.5).toArray());
  };
  const brim = top - size.y * 0.22;
  const made = {
    "santa-hat": [
      [
        at(
          new THREE.CylinderGeometry(r * 1.2, r * 1.2, size.y * 0.13, 10),
          0,
          brim,
          0,
        ),
        "#f4f1ea",
      ],
      [
        at(
          new THREE.ConeGeometry(r * 1.12, size.y * 0.85, 10).rotateZ(-0.22),
          r * 0.18,
          brim + size.y * 0.45,
          0,
        ),
        "#b8232c",
        cloth,
      ],
      [
        at(
          new THREE.IcosahedronGeometry(r * 0.3, 0),
          r * 0.62,
          brim + size.y * 0.84,
          0,
        ),
        "#f4f1ea",
      ],
    ],
    earmuffs: [
      [
        tube(
          [-r * 1.12, mid.y, 0],
          [-r * 0.75, top + size.y * 0.08, 0],
          r * 0.09,
        ),
        "#3a3f4c",
      ],
      [
        tube(
          [-r * 0.75, top + size.y * 0.08, 0],
          [r * 0.75, top + size.y * 0.08, 0],
          r * 0.09,
        ),
        "#3a3f4c",
      ],
      [
        tube(
          [r * 0.75, top + size.y * 0.08, 0],
          [r * 1.12, mid.y, 0],
          r * 0.09,
        ),
        "#3a3f4c",
      ],
      ...[-1, 1].map((s) => [
        tube([s * r * 0.98, mid.y, 0], [s * r * 1.38, mid.y, 0], r * 0.42),
        "#d9546a",
        cloth,
      ]),
    ],
    antlers: [
      [
        tube(
          [-r * 0.95, brim, 0],
          [-r * 0.45, top + size.y * 0.03, 0],
          r * 0.08,
        ),
        "#8d2f36",
      ],
      [
        tube(
          [-r * 0.45, top + size.y * 0.03, 0],
          [r * 0.45, top + size.y * 0.03, 0],
          r * 0.08,
        ),
        "#8d2f36",
      ],
      [
        tube([r * 0.45, top + size.y * 0.03, 0], [r * 0.95, brim, 0], r * 0.08),
        "#8d2f36",
      ],
      ...[-1, 1].flatMap((s) => [
        [
          tube(
            [s * r * 0.55, top, 0],
            [s * r * 0.95, top + size.y * 0.55, 0],
            r * 0.11,
          ),
          "#8a5a33",
          cloth,
        ],
        [
          tube(
            [s * r * 0.75, top + size.y * 0.27, 0],
            [s * r * 1.45, top + size.y * 0.42, 0],
            r * 0.085,
          ),
          "#8a5a33",
          cloth,
        ],
        [
          tube(
            [s * r * 0.86, top + size.y * 0.42, 0],
            [s * r * 0.55, top + size.y * 0.66, 0],
            r * 0.07,
          ),
          "#8a5a33",
          cloth,
        ],
      ]),
    ],
  };
  for (const [name, parts] of Object.entries(made)) {
    const [mesh, zones] = assemble(parts, headBone);
    fs.writeFileSync(
      path.join(out, variant, `${name}.bin`),
      encode(mesh, zones),
    );
    const record = (manifest.items[name] ??= {
      slot: "hat",
      covers: 0,
      fits: [],
      alt: false,
    });
    record.fits.push(variant);
  }
}
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest));

/* ---- animation clips ---- */
const glb = fs.readFileSync(
  path.join(root, "apps/web/avatar-source/vinish-mannequin-man.glb"),
);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength));
const binary = glb.subarray(28 + jsonLength);
const read = (index) => {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[accessor.type];
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? width * 4;
  return Array.from({ length: accessor.count }, (_, i) =>
    Array.from({ length: width }, (_, k) =>
      binary.readFloatLE(start + i * stride + k * 4),
    ),
  );
};
const BONES = manifest.variants.adult.bones.map((b) => b.name);
const WANTED = {
  idle: "Idle",
  walk: "Walk",
  sit: "Sitting Idle",
};
const hipsRest = gltf.nodes.find(
  (node) => node.name.replace(/^mixamorig:?/, "") === "Hips",
).translation[1];
const clips = {};
const FPS = 15;
for (const [id, source] of Object.entries(WANTED)) {
  const animation = gltf.animations.find((a) => a.name === source);
  const channels = animation.channels.map((channel) => ({
    bone: gltf.nodes[channel.target.node].name.replace(/^mixamorig:?/, ""),
    path: channel.target.path,
    times: read(animation.samplers[channel.sampler].input).map((t) => t[0]),
    values: read(animation.samplers[channel.sampler].output),
  }));
  const duration = Math.max(...channels.map((c) => c.times.at(-1)));
  const frames = Math.max(2, Math.round(duration * FPS) + 1);
  const sample = (channel, time) => {
    let i = channel.times.findIndex((t) => t >= time);
    if (i < 0) i = channel.times.length - 1;
    return channel.values[i];
  };
  const at = (channel, map) =>
    Array.from({ length: frames }, (_, f) =>
      map(sample(channel, (f / (frames - 1)) * duration)),
    ).flat();
  const rotations = {};
  let hips = null;
  for (const channel of channels) {
    if (!BONES.includes(channel.bone)) continue;
    if (channel.path === "rotation")
      rotations[channel.bone] = at(channel, (q) => q.map((v) => +v.toFixed(4)));
    else if (channel.path === "translation" && channel.bone === "Hips")
      // Relative to the rig's own hip height, so any body can use it.
      hips = at(channel, (p) => p.map((v) => +(v / hipsRest).toFixed(4)));
  }
  clips[id] = { duration: +duration.toFixed(3), frames, rotations, hips };
}
fs.writeFileSync(path.join(out, "clips.json"), JSON.stringify(clips));
console.log("zones", zoneNames.length, "missing", missing.join(" ") || "none");
