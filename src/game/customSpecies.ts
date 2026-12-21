// Runtime "summoned" critters: species that don't exist at build time but are
// generated live in the Summon Lab, registered into the game, and persisted.
import { SPECIES } from "./critters";
import type { Species, Element } from "./critters";
import { MOVESETS } from "./battle";
import type { Move, Critter } from "./battle";
import { idbStore, loadOrCache, pickSpriteSource, pruneSprites } from "./spriteCache";

// --- sprite URL resolver (custom critters load from IndexedDB, then a remote URL, not /sprites) ---
const spriteUrls = new Map<string, string>();
const cachedObjectUrls = new Map<string, string>();
export function registerSpriteUrl(id: string, url: string) {
  spriteUrls.set(id, url);
}
/** Sprite source for a species id: cached bytes, else the registered remote URL, else the bundled PNG. */
export function spriteUrl(id: string): string {
  return pickSpriteSource(id, cachedObjectUrls.get(id), spriteUrls.get(id));
}

/** Fired when a cached sprite becomes available after the remote URL may already have been rendered. */
export const spriteEvents = new EventTarget();
export interface SpriteReadyDetail {
  id: string;
  /** The URL that was in use before the switch (an <img> still showing it needs refreshing). */
  previous: string;
  next: string;
}

/** Copy a summoned critter's image into IndexedDB and serve it from there. Safe to call on every
 *  load: it reads the store first, only fetches when missing, and never throws. */
export async function cacheCustomSprite(c: Pick<CustomSpecies, "id" | "imageUrl">): Promise<void> {
  if (typeof indexedDB === "undefined" || typeof fetch === "undefined") return;
  const blob = await loadOrCache(c.id, c.imageUrl, { store: idbStore, fetchImpl: fetch.bind(globalThis) });
  if (!blob || cachedObjectUrls.has(c.id)) return;
  const previous = c.imageUrl; // what an <img> rendered before the cache landed is showing
  const next = URL.createObjectURL(blob);
  cachedObjectUrls.set(c.id, next);
  spriteEvents.dispatchEvent(new CustomEvent<SpriteReadyDetail>("sprite-ready", { detail: { id: c.id, previous, next } }));
}

/** Drop cached sprites for species not in `keepIds` (New Game, or records orphaned by an older save). */
export async function pruneCustomSprites(keepIds: Iterable<string>): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const keep = new Set(keepIds);
  try {
    await pruneSprites(keep, idbStore);
  } catch {
    /* storage unavailable: nothing to prune */
  }
  for (const [id, url] of cachedObjectUrls) {
    if (keep.has(id)) continue;
    URL.revokeObjectURL(url);
    cachedObjectUrls.delete(id);
  }
}

export interface CustomSpecies {
  id: string;
  name: string;
  element: Element;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  catchRate: number;
  color: string;
  accent: string;
  imageUrl: string;
  moves: [Move, Move];
}

const ELEMENT_PALETTE: Record<Element, { color: string; accent: string }> = {
  Ember: { color: "#f2a93b", accent: "#ffe2a6" },
  Aqua: { color: "#2fb3c9", accent: "#bff1f7" },
  Leaf: { color: "#a77cf2", accent: "#e3d4ff" },
  Normal: { color: "#c9b8a6", accent: "#efe6dc" },
};

/** A url-safe, unique-ish id from the chosen name. */
export function customId(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || "critter";
  const suffix = Math.random().toString(36).slice(2, 6);
  return `custom-${base}-${suffix}`;
}

/** Roll a balanced custom species in the wild-base stat band. */
export function rollCustom(id: string, name: string, element: Element, imageUrl: string): CustomSpecies {
  const r = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
  const pal = ELEMENT_PALETTE[element];
  const stab: Move = {
    name: element === "Ember" ? "Dawn Burst" : element === "Aqua" ? "Deep Burst" : "Dusk Burst",
    power: 30,
    element,
  };
  const filler: Move = { name: "Nuzzle", power: 24, element: "Normal" };
  return {
    id,
    name,
    element,
    baseHp: r(22, 28),
    baseAtk: r(9, 13),
    baseDef: r(8, 12),
    catchRate: 1,
    color: pal.color,
    accent: pal.accent,
    imageUrl,
    moves: [stab, filler],
  };
}

/** Blend two critters' names: front half of one + back half of the other. */
function fuseName(a: string, b: string): string {
  const clean = (s: string) => s.replace(/[^\p{L}]/gu, "");
  // Code points, not UTF-16 units: slicing a non-BMP letter in half leaves a lone surrogate.
  const A = Array.from(clean(a));
  const B = Array.from(clean(b));
  const blended = [...A.slice(0, Math.ceil(A.length / 2)), ...B.slice(Math.floor(B.length / 2))];
  return (blended.length ? blended : Array.from("Hybrid")).slice(0, 16).join("");
}

/** Fuse two critters into a hybrid species (Wellspring Fusion). Parent A's element dominates;
 *  base stats are the averaged pair with a small synergy bonus. Sprite comes from the AI gen. */
export function fuseSpecies(a: Critter, b: Critter, imageUrl: string): CustomSpecies {
  const element = a.species.element; // parent A is dominant
  const pal = ELEMENT_PALETTE[element];
  const blend = (x: number, y: number) => Math.max(1, Math.round(((x + y) / 2) * 1.1));
  const name = fuseName(a.species.name, b.species.name);
  const stab: Move = {
    name: element === "Ember" ? "Dawn Burst" : element === "Aqua" ? "Deep Burst" : "Dusk Burst",
    power: 32,
    element,
  };
  const filler: Move = { name: "Nuzzle", power: 24, element: "Normal" };
  return {
    id: customId(name),
    name,
    element,
    baseHp: blend(a.species.baseHp, b.species.baseHp),
    baseAtk: blend(a.species.baseAtk, b.species.baseAtk),
    baseDef: blend(a.species.baseDef, b.species.baseDef),
    catchRate: 1,
    color: pal.color,
    accent: pal.accent,
    imageUrl,
    moves: [stab, filler],
  };
}

/** Register a custom species into the live game (SPECIES, MOVESETS, sprite URL). Idempotent. */
export function registerCustom(c: CustomSpecies) {
  const sp: Species = {
    id: c.id,
    name: c.name,
    element: c.element,
    baseHp: c.baseHp,
    baseAtk: c.baseAtk,
    baseDef: c.baseDef,
    catchRate: c.catchRate,
    color: c.color,
    accent: c.accent,
  };
  SPECIES[c.id] = sp;
  MOVESETS[c.id] = c.moves;
  registerSpriteUrl(c.id, c.imageUrl);
}
