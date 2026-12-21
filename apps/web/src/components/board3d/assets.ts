/**
 * Model loading for the 3D board. Models are KayKit (CC0), trimmed and
 * meshopt-compressed, served from /models. Each file loads once; pieces are
 * instanced, miniatures are cloned with their skeletons.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const cache = new Map<string, Promise<GLTF>>();
const base = () => new URL("./models/", document.baseURI).href;

export function loadModel(path: string): Promise<GLTF> {
  let p = cache.get(path);
  if (!p) {
    p = loader.loadAsync(base() + path);
    cache.set(path, p);
    p.catch(() => cache.delete(path));
  }
  return p;
}

export const piece = (name: string) => loadModel(`dungeon/${name}.glb`);
export const mini = (name: string) => loadModel(`minis/${name}.glb`);

/** The meshes of a static piece, with their transforms baked relative to the piece. */
export interface PiecePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  matrix: THREE.Matrix4;
}
export async function pieceParts(name: string): Promise<PiecePart[]> {
  const g = await piece(name);
  g.scene.updateMatrixWorld(true);
  const parts: PiecePart[] = [];
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh)
      parts.push({ geometry: m.geometry, material: m.material, matrix: m.matrixWorld.clone() });
  });
  return parts;
}

export { heroModel, foeModel } from "./logic";

/** Weapons and props in each mini that are optional: show only the ones listed. */
export const KIT: Record<string, string[]> = {
  Knight: ["Knight_Helmet", "1H_Sword", "Round_Shield", "Knight_Cape"],
  Mage: ["Mage_Hat", "2H_Staff", "Mage_Cape"],
  Rogue: ["Rogue_Cape", "1H_Crossbow", "Knife"],
  Rogue_Hooded: ["Rogue_Cape", "Knife", "Knife_Offhand"],
  Barbarian: ["Barbarian_Hat", "2H_Axe", "Barbarian_Cape"],
  Skeleton_Warrior: ["Skeleton_Warrior_Helmet", "Skeleton_Blade", "Skeleton_Shield_Small_A"],
  Skeleton_Mage: ["Skeleton_Mage_Hat", "Skeleton_Staff"],
  Skeleton_Minion: ["Skeleton_Axe"],
  Skeleton_Rogue: ["Skeleton_Rogue_Hood", "Skeleton_Crossbow", "Skeleton_Dagger"],
};
export const OPTIONAL =
  /Shield|Sword|Axe|Staff|Wand|Spellbook|Knife|Crossbow|Throwable|Mug|Blade|Offhand|Dagger|Hood$|Hat$|Helmet$|Cape$/;
