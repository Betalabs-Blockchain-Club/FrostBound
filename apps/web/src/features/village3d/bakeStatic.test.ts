import { describe, expect, it } from "vitest";
import {
  AnimationClip,
  BufferAttribute,
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Bone,
  VectorKeyframeTrack,
} from "three";
import { animatedNodeNames, bakeStatic, unhideBaked } from "./bakeStatic.js";

const tris = (mesh: Mesh) =>
  (mesh.geometry.index?.count ?? mesh.geometry.getAttribute("position").count) /
  3;
const box = (material: MeshBasicMaterial, x: number, z = 0) => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.position.set(x, 0, z);
  return mesh;
};

describe("bakeStatic", () => {
  it("folds meshes that share a material into one without changing triangles", () => {
    const wood = new MeshBasicMaterial();
    const root = new Group();
    for (let i = 0; i < 10; i++) root.add(box(wood, i));
    const before = root.children.reduce((n, m) => n + tris(m as Mesh), 0);
    const baked = bakeStatic([root]);
    expect(baked.produced).toBe(1);
    expect(baked.merged).toBe(10);
    const merged = baked.group.children[0] as Mesh;
    expect(tris(merged)).toBe(before);
    expect(root.children.every((child) => !child.visible)).toBe(true);
  });

  it("keeps world positions, including parent transforms", () => {
    const m = new MeshBasicMaterial();
    const root = new Group();
    const parent = new Group();
    parent.position.set(100, 0, 0);
    parent.add(box(m, 1), box(m, 2));
    root.add(parent);
    const baked = bakeStatic([root]);
    const geometry = (baked.group.children[0] as Mesh).geometry;
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.x).toBeCloseTo(100.5);
    expect(geometry.boundingBox!.max.x).toBeCloseTo(102.5);
  });

  it("separates materials and far-apart cells so culling still works", () => {
    const a = new MeshBasicMaterial();
    const b = new MeshBasicMaterial();
    const root = new Group();
    root.add(
      box(a, 0),
      box(a, 1),
      box(b, 0),
      box(b, 1),
      box(a, 500),
      box(a, 501),
    );
    const baked = bakeStatic([root]);
    expect(baked.produced).toBe(3);
  });

  it("leaves skinned, instanced, transparent, hidden, animated and skipped meshes alone", () => {
    const m = new MeshBasicMaterial();
    const glass = new MeshBasicMaterial({ transparent: true, opacity: 0.5 });
    const root = new Group();
    root.add(box(m, 0), box(m, 1));
    const instanced = new InstancedMesh(new BoxGeometry(), m, 2);
    const bone = new Bone();
    const skinned = new SkinnedMesh(new BoxGeometry(), m);
    skinned.bind(new Skeleton([bone]));
    const hidden = box(m, 2);
    hidden.visible = false;
    const moving = new Object3D();
    moving.name = "door";
    moving.add(box(m, 3));
    const skipped = new Group();
    skipped.name = "villager";
    skipped.add(box(m, 4));
    root.add(
      instanced,
      skinned,
      hidden,
      moving,
      skipped,
      box(glass, 5),
      box(glass, 6),
    );
    const clip = new AnimationClip("open", 1, [
      new VectorKeyframeTrack("door.position", [0, 1], [0, 0, 0, 1, 0, 0]),
    ]);
    const baked = bakeStatic(
      [root],
      (node) =>
        animatedNodeNames([clip]).has(node.name) || node.name === "villager",
    );
    expect(baked.merged).toBe(2);
    expect(instanced.visible && skinned.visible && moving.visible).toBe(true);
    expect(skipped.visible).toBe(true);
    expect(moving.children[0]!.visible).toBe(true);
    expect(skipped.children[0]!.visible).toBe(true);
  });

  it("keeps front faces front when a transform mirrors the mesh", () => {
    const m = new MeshBasicMaterial();
    const root = new Group();
    const mirrored = box(m, 0);
    mirrored.scale.x = -1;
    root.add(mirrored, box(m, 3));
    const baked = bakeStatic([root]);
    const geometry = (baked.group.children[0] as Mesh).geometry;
    geometry.computeVertexNormals();
    // Every triangle of the mirrored box must still face away from its centre.
    const position = geometry.getAttribute("position");
    const index = geometry.index!;
    for (let i = 0; i < 36; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k));
      const p = (n: number) =>
        [position.getX(n), position.getY(n), position.getZ(n)] as const;
      const [pa, pb, pc] = [p(a!), p(b!), p(c!)];
      const e1 = pb.map((v, k) => v - pa[k]!);
      const e2 = pc.map((v, k) => v - pa[k]!);
      const n = [
        e1[1]! * e2[2]! - e1[2]! * e2[1]!,
        e1[2]! * e2[0]! - e1[0]! * e2[2]!,
        e1[0]! * e2[1]! - e1[1]! * e2[0]!,
      ];
      const outward = n[0]! * pa[0]! + n[1]! * pa[1]! + n[2]! * pa[2]!;
      expect(outward).toBeGreaterThan(0);
    }
  });

  it("merges compressed models whose attributes are normalised integers", () => {
    const m = new MeshBasicMaterial();
    const root = new Group();
    const quantized = (x: number) => {
      const geometry = new BoxGeometry(1, 1, 1);
      const position = geometry.getAttribute("position");
      const ints = new Int16Array(position.count * 3);
      for (let i = 0; i < ints.length; i++)
        ints[i] = Math.round(position.array[i]! * 2 * 32767);
      // Half-unit box stored in the full signed range, scaled back by the node.
      geometry.setAttribute("position", new BufferAttribute(ints, 3, true));
      const mesh = new Mesh(geometry, m);
      mesh.position.set(x, 0, 0);
      mesh.scale.setScalar(0.5);
      return mesh;
    };
    root.add(quantized(0), quantized(3), box(m, 6));
    const baked = bakeStatic([root]);
    expect(baked.merged).toBe(3);
    const merged = baked.group.children[0] as Mesh;
    const position = merged.geometry.getAttribute("position");
    expect(position.array).toBeInstanceOf(Float32Array);
    merged.geometry.computeBoundingBox();
    // The second mesh is centred on x=3, a unit box (half-size 0.5).
    expect(merged.geometry.boundingBox!.min.x).toBeCloseTo(-0.5, 1);
    expect(merged.geometry.boundingBox!.max.x).toBeCloseTo(6.5, 1);
  });

  it("shows hidden originals again and frees geometry", () => {
    const m = new MeshBasicMaterial();
    const root = new Group();
    root.add(box(m, 0), box(m, 1));
    const baked = bakeStatic([root]);
    baked.release();
    expect(baked.group.children).toHaveLength(0);
    unhideBaked(root);
    expect(root.children.every((child) => child.visible)).toBe(true);
  });

  it("does not bake a single lonely mesh", () => {
    const root = new Group();
    root.add(box(new MeshBasicMaterial(), 0));
    expect(bakeStatic([root]).produced).toBe(0);
    expect(root.children[0]!.visible).toBe(true);
  });
});
