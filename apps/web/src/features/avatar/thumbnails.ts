/**
 * Pictures of wardrobe items, drawn from the same meshes the avatar wears, on
 * one small off-screen renderer.
 */
import { useEffect, useState } from "react";
import {
  AmbientLight,
  Box3,
  BoxGeometry,
  DirectionalLight,
  Mesh,
  type Object3D,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  wardrobeItem,
  type AvatarAppearance,
  type AvatarBody,
  type AvatarSlot,
} from "@frostbound/contracts";
import { buildFigure, decodePiece, load, pieceGeometry } from "./assets.js";

/** Small things are shown on the figure, so it is clear where they go. */
const ON_BODY = new Set<AvatarSlot>(["hair", "eyes", "face", "neck", "hands"]);
const cache = new Map<string, Promise<string>>();
let renderer: WebGLRenderer | null = null;
const material = new MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
});

function snapshot(scene: Scene, subject: Object3D, atLeast: number) {
  scene.add(new AmbientLight(0xffffff, 1.8));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 3, 4);
  scene.add(sun);
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(subject);
  const centre = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const half = Math.max(size.x, size.y, atLeast) * 0.56;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 20);
  camera.position.set(centre.x, centre.y, 10);
  renderer ??= new WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(128, 128, false);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL();
}

/** A whole outfit, on the figure. */
async function drawOutfit(look: AvatarAppearance): Promise<string> {
  const figure = await buildFigure(look);
  const scene = new Scene();
  scene.add(figure.group);
  // Arms down, as in the idle pose.
  for (const [bone, angle] of [
    ["LeftArm", -1.35],
    ["RightArm", 1.35],
  ] as const)
    figure.bones[bone]!.rotation.z = angle;
  figure.group.rotation.y = 0.35;
  const half = figure.height;
  const marker = new Mesh(new BoxGeometry(0.01, half, 0.01));
  marker.position.y = half / 2;
  marker.visible = false;
  scene.add(marker);
  return snapshot(scene, marker, half);
}

async function draw(id: string, body: AvatarBody): Promise<string> {
  const slot = wardrobeItem(id)!.slot;
  const piece = async (file: string) =>
    pieceGeometry(
      decodePiece(
        await load<ArrayBuffer>(`${body}/${file}.bin`, "arrayBuffer"),
      ),
      0,
    );
  const item = await piece(id);
  const scene = new Scene();
  const mesh = new Mesh(item, material);
  scene.add(mesh);
  const under = ON_BODY.has(slot) ? await piece("body") : null;
  if (under) scene.add(new Mesh(under, material));
  // Backpacks face away; most things read best slightly turned.
  scene.rotation.y = slot === "back" ? Math.PI * 0.8 : 0.45;
  const url = snapshot(scene, mesh, under ? 0.34 : 0.12);
  item.dispose();
  under?.dispose();
  return url;
}

function usePicture(key: string, make: () => Promise<string>): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    let found = cache.get(key);
    if (!found) {
      found = make();
      // Without WebGL the tile keeps its name only.
      found.catch(() => cache.delete(key));
      cache.set(key, found);
    }
    found.then(
      (next) => live && setUrl(next),
      () => {},
    );
    return () => void (live = false);
    // The key says everything the picture depends on.
  }, [key]);
  return url;
}

export const useThumbnail = (id: string, body: AvatarBody) =>
  usePicture(`${body}/${id}`, () => draw(id, body));

export const useOutfitThumbnail = (look: AvatarAppearance) =>
  usePicture(JSON.stringify(look), () => drawOutfit(look));
