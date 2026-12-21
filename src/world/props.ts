// Sprout Hollow town kit: hand-modelled GLBs from blender-pipeline (models/critter_vale/town.py),
// placed around the existing gameplay layout. Positions follow BUILDINGS, HEALER and the Warden
// NPCs in overworld.ts, so gameplay is unchanged. Every model's front faces +Z.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type PropKind =
  | "home" | "lab" | "trading-post" | "lantern" | "fence" | "shrine" | "gate-ember"
  | "gate-aqua" | "gate-leaf" | "pond-rim" | "signpost" | "bench" | "well" | "arch";

export interface Placement {
  kind: PropKind;
  x: number;
  z: number;
  /** Yaw in radians; 0 = front faces +Z (toward the camera). */
  rot?: number;
  scale?: number;
}

const loader = new GLTFLoader();
const GLOW_CAP = 0.7;
const cache = new Map<PropKind, Promise<THREE.Object3D>>();

function load(kind: PropKind): Promise<THREE.Object3D> {
  let p = cache.get(kind);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/world/${kind}.glb`).then((g) => g.scene);
    cache.set(kind, p);
  }
  return p;
}

/** Turns on shadows, and puts emissive parts (windows, lanterns, braziers) on the bloom layer. */
function prepare(root: THREE.Object3D, bloomLayer: number): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const glows = !!mat.emissiveMap || mat.emissive.getHex() !== 0;
    mesh.castShadow = !glows;
    mesh.receiveShadow = true;
    if (glows) {
      // Blender exports emissive strength 3-6 for its own renders; the game's bloom pass needs far less.
      // The healing pool is a wide disc, so it reads as a glare at the cap the small lamps use.
      const cap = mat.name === "glow_heal" ? GLOW_CAP * 0.4 : GLOW_CAP;
      mat.emissiveIntensity = Math.min(mat.emissiveIntensity, cap);
      mesh.layers.enable(bloomLayer);
    }
  });
}

/**
 * Loads and places every prop. Resolves with the kinds that failed to load, so the caller can
 * keep its procedural stand-in for those (a missing file must never leave a hole in the town).
 */
export async function placeProps(
  scene: THREE.Scene,
  placements: Placement[],
  bloomLayer: number,
): Promise<{ placed: Set<PropKind>; failed: Set<PropKind> }> {
  const kinds = [...new Set(placements.map((p) => p.kind))];
  const loaded = await Promise.allSettled(kinds.map(load));
  const sources = new Map<PropKind, THREE.Object3D>();
  const failed = new Set<PropKind>();
  kinds.forEach((k, i) => {
    const r = loaded[i];
    if (r.status === "fulfilled") {
      prepare(r.value, bloomLayer);
      sources.set(k, r.value);
    } else failed.add(k);
  });
  for (const p of placements) {
    const src = sources.get(p.kind);
    if (!src) continue;
    const obj = src.clone();
    obj.position.set(p.x, 0, p.z);
    obj.rotation.y = p.rot ?? 0;
    if (p.scale) obj.scale.setScalar(p.scale);
    scene.add(obj);
  }
  return { placed: new Set(sources.keys()), failed };
}

/** Yaw that turns a model's +Z front toward a point. */
export function facing(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}
