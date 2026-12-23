/* Loads the built wardrobe files and turns a look into one skinned figure. */
import {
  AnimationClip,
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  MeshStandardMaterial,
  QuaternionKeyframeTrack,
  SRGBColorSpace,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Uint16BufferAttribute,
  Vector3,
  VectorKeyframeTrack,
} from "three";
import {
  wardrobeItem,
  type AvatarAppearance,
  type AvatarSlot,
} from "@frostbound/contracts";

const ROOT = `${import.meta.env.BASE_URL}assets/avatar/`;

interface Manifest {
  zones: string[];
  variants: Record<
    string,
    {
      height: number;
      bones: { name: string; parent: number; position: number[] }[];
    }
  >;
  items: Record<string, { covers: number; alt: boolean; fits: string[] }>;
}
interface Clips {
  [id: string]: {
    duration: number;
    frames: number;
    rotations: Record<string, number[]>;
    hips: number[] | null;
  };
}

const cache = new Map<string, Promise<unknown>>();
export function load<T>(file: string, as: "json" | "arrayBuffer"): Promise<T> {
  let found = cache.get(file) as Promise<T> | undefined;
  if (!found) {
    found = fetch(ROOT + file).then((response) => {
      // A dev server that does not know the file answers with the app's page.
      if (
        !response.ok ||
        response.headers.get("content-type")?.includes("text/html")
      )
        throw new Error(`Avatar file ${file} is missing`);
      return response[as]() as Promise<T>;
    });
    // A failed download is retried next time.
    found.catch(() => cache.delete(file));
    cache.set(file, found);
  }
  return found;
}

export interface Piece {
  position: Int16Array;
  colour: Uint8Array;
  zone: Uint8Array;
  bone: Uint8Array;
  weight: Uint8Array;
  mask: Uint8Array;
}

export function decodePiece(buffer: ArrayBuffer): Piece {
  const n = new DataView(buffer).getUint32(0, true);
  const bytes = (at: number, length: number) =>
    new Uint8Array(buffer, at, length);
  return {
    position: new Int16Array(buffer, 4, n * 3),
    colour: bytes(4 + n * 6, n * 3),
    zone: bytes(4 + n * 9, n),
    bone: bytes(4 + n * 10, n * 2),
    weight: bytes(4 + n * 12, n * 2),
    mask: bytes(4 + n * 14, n),
  };
}

/** The zone a colour choice repaints: the main cloth. */
export function mainZone(piece: Piece): number {
  const counts = new Map<number, number>();
  for (const z of piece.zone)
    if (z !== 255) counts.set(z, (counts.get(z) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 255;
}

export function pieceGeometry(
  piece: Piece,
  covered: number,
  /** [zone, colour] pairs to repaint. */
  tints: readonly [number, string][] = [],
  /** Bones whose triangles another garment hides. */
  hidden: ReadonlySet<number> = new Set(),
): BufferGeometry {
  const keep: number[] = [];
  // Body triangles under a garment are left out so skin cannot poke through.
  for (let t = 0; t < piece.zone.length; t += 3)
    if (!(piece.mask[t]! & covered) && !hidden.has(piece.bone[t * 2]!))
      keep.push(t, t + 1, t + 2);
  const n = keep.length;
  const position = new Float32Array(n * 3);
  const colour = new Float32Array(n * 3);
  const indices = new Uint16Array(n * 4);
  const weights = new Float32Array(n * 4);
  const light = (v: number) =>
    0.3 * piece.colour[v * 3]! +
    0.6 * piece.colour[v * 3 + 1]! +
    0.1 * piece.colour[v * 3 + 2]!;
  // Each repainted zone keeps its own shading around its average.
  const repaint = new Map(
    tints.map(([zone, colour]) => {
      let base = 0;
      let count = 0;
      piece.zone.forEach((z, v) => {
        if (z !== zone) return;
        base += light(v);
        count++;
      });
      return [zone, { colour: new Color(colour), base: base / (count || 1) }];
    }),
  );
  const paint = new Color();
  keep.forEach((v, i) => {
    for (let k = 0; k < 3; k++)
      position[i * 3 + k] = piece.position[v * 3 + k]! / 4000;
    const tint = repaint.get(piece.zone[v]!);
    if (tint?.base)
      paint
        .copy(tint.colour)
        .multiplyScalar(Math.min(1.35, light(v) / tint.base));
    else
      paint.setRGB(
        piece.colour[v * 3]! / 255,
        piece.colour[v * 3 + 1]! / 255,
        piece.colour[v * 3 + 2]! / 255,
        SRGBColorSpace,
      );
    paint.toArray(colour, i * 3);
    for (let k = 0; k < 2; k++) {
      indices[i * 4 + k] = piece.bone[v * 2 + k]!;
      weights[i * 4 + k] = piece.weight[v * 2 + k]! / 255;
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("color", new BufferAttribute(colour, 3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(weights, 4));
  return geometry;
}

const material = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.85,
});

export interface Figure {
  group: Group;
  bones: Record<string, Bone>;
  clips: AnimationClip[];
  height: number;
  hipHeight: number;
}

export async function buildFigure(look: AvatarAppearance): Promise<Figure> {
  const [manifest, motion] = await Promise.all([
    load<Manifest>("manifest.json", "json"),
    load<Clips>("clips.json", "json"),
  ]);
  const variant = manifest.variants[look.body]!;
  const worn = Object.entries(look.wear).filter(([, id]) =>
    manifest.items[id]?.fits.includes(look.body),
  ) as [AvatarSlot, string][];
  const covered = worn.reduce(
    (bits, [, id]) => bits | manifest.items[id]!.covers,
    0,
  );
  const fetchPiece = async (file: string) =>
    decodePiece(
      await load<ArrayBuffer>(`${look.body}/${file}.bin`, "arrayBuffer"),
    );
  const [body, ...pieces] = await Promise.all([
    fetchPiece("body"),
    ...worn.map(([slot, id]) => {
      // Hair under a hat, and things over a coat, have their own fitting.
      const over =
        slot === "hair"
          ? Boolean(look.wear.hat) && !OPEN_HATS.has(look.wear.hat!)
          : Boolean(look.wear.coat);
      return fetchPiece(manifest.items[id]!.alt && over ? `${id}.alt` : id);
    }),
  ]);

  const list = variant.bones.map((spec) => {
    const bone = new Bone();
    bone.name = spec.name;
    bone.position.fromArray(spec.position);
    return bone;
  });
  const group = new Group();
  variant.bones.forEach((spec, i) =>
    (spec.parent >= 0 ? list[spec.parent]! : group).add(list[i]!),
  );
  group.updateMatrixWorld(true);
  const skeleton = new Skeleton(list);
  const add = (geometry: BufferGeometry, name: string) => {
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 2);
    group.add(mesh);
    mesh.bind(skeleton);
  };
  const bodyTints: [number, string][] = [];
  for (const [tint, zone] of [
    ["skin", "skin"],
    ["irises", "eye"],
  ] as const) {
    const colour = look.colours[tint];
    if (colour) bodyTints.push([manifest.zones.indexOf(zone), colour]);
  }
  add(pieceGeometry(body!, covered, bodyTints), "body");
  // A sleeved coat hides the sleeves of the shirt under it.
  const sleeves = new Set(
    look.wear.coat && !SLEEVELESS.has(look.wear.coat)
      ? variant.bones.flatMap((b, i) => (/Arm$/.test(b.name) ? [i] : []))
      : [],
  );
  worn.forEach(([slot, id], i) => {
    const colour = look.colours[slot];
    add(
      pieceGeometry(
        pieces[i]!,
        0,
        colour ? [[mainZone(pieces[i]!), colour]] : [],
        slot === "top" ? sleeves : undefined,
      ),
      `${slot}-${id}`,
    );
  });

  const bones = Object.fromEntries(list.map((bone) => [bone.name, bone]));
  const hipHeight = bones.Hips!.position.y;
  const clips = Object.entries(motion).map(([id, clip]) => {
    const times = Array.from(
      { length: clip.frames },
      (_, i) => (i / (clip.frames - 1)) * clip.duration,
    );
    return new AnimationClip(id, clip.duration, [
      ...Object.entries(clip.rotations).map(
        ([bone, values]) =>
          new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values),
      ),
      ...(clip.hips
        ? [
            new VectorKeyframeTrack(
              "Hips.position",
              times,
              clip.hips.map((v) => v * hipHeight),
            ),
          ]
        : []),
    ]);
  });
  return { group, bones, clips, height: variant.height, hipHeight };
}

/** Headwear that leaves the hair as it is. */
const OPEN_HATS = new Set(["earmuffs", "antlers", "headset"]);

const SLEEVELESS = new Set(["waistcoat", "apron", "long-skirt"]);

/** Coats and gowns that would stick through a seat or a mattress. */
export const LONG_GARMENTS = new Set([
  "coat",
  "long-coat",
  "frock-coat",
  "dress-coat",
  "tailcoat",
  "robe",
  "long-skirt",
  "apron",
  "gown",
]);

export function withoutLongGarments(look: AvatarAppearance): AvatarAppearance {
  const wear = Object.fromEntries(
    Object.entries(look.wear).filter(([, id]) => !LONG_GARMENTS.has(id)),
  ) as AvatarAppearance["wear"];
  if (look.wear.top === "gown") wear.top = "t-shirt";
  return { ...look, wear };
}

export const isWearable = (id: string) => Boolean(wardrobeItem(id));
