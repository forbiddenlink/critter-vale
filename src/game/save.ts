// localStorage persistence: team, caught critters, player position.
import type { CustomSpecies } from "./customSpecies";
import type { Bag } from "./items";
import type { QuirkId } from "./traits";
import type { Element } from "./critters";
import { SPECIES } from "./critters";
import { QUIRKS } from "./traits";
import { ITEMS } from "./items";

export interface SavedCritter {
  id: string;
  level: number;
  xp: number;
  hp: number;
  quirk?: QuirkId; // per-individual trait (optional for pre-quirk saves)
}
export interface SaveData {
  team: SavedCritter[];
  caught: string[]; // caught names (HUD)
  pos: { x: number; z: number };
  seen?: string[]; // species ids encountered (dex)
  caughtIds?: string[]; // species ids ever caught/owned (dex)
  custom?: CustomSpecies[]; // summoned critters (full defs, re-registered on load)
  sprigs?: number; // currency
  bag?: Bag; // item inventory
  crests?: Element[]; // Warden crests earned
  champion?: boolean; // beat the Champion
  beaten?: string[]; // trainer/warden names already defeated
}

const KEY = "critter-vale-save-v1";

export type SaveLoad = { status: "none" } | { status: "ok"; data: SaveData } | { status: "corrupt" };

const ELEMENTS: readonly string[] = ["Ember", "Aqua", "Leaf", "Normal"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

// Summoned critters are rendered through innerHTML, so a save edited by hand must not carry markup.
// These shapes match what customId / the Summon Lab name filter / ELEMENT_PALETTE produce.
const CUSTOM_ID = /^custom-[a-z0-9-]{1,40}$/;
// \p{Cs}: fused names made before code-point slicing can hold a lone surrogate. Harmless text.
const SAFE_NAME = /^[\p{L}\p{N}\p{Cs} '-]{1,40}$/u;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** https image (Spiral output) or a same-origin path; nothing that can break out of an attribute. */
function safeImageUrl(v: unknown): boolean {
  if (typeof v !== "string" || /["'<>\s]/.test(v)) return false;
  if (v.startsWith("/") && !v.startsWith("//")) return true;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
}

function validCustom(c: unknown): boolean {
  if (!isObj(c)) return false;
  const move = (m: unknown) =>
    isObj(m) && typeof m.name === "string" && SAFE_NAME.test(m.name) && isNum(m.power) && ELEMENTS.includes(m.element as string);
  return (
    typeof c.id === "string" &&
    CUSTOM_ID.test(c.id) &&
    typeof c.name === "string" &&
    SAFE_NAME.test(c.name) &&
    ELEMENTS.includes(c.element as string) &&
    isNum(c.baseHp) &&
    isNum(c.baseAtk) &&
    isNum(c.baseDef) &&
    isNum(c.catchRate) &&
    typeof c.color === "string" &&
    HEX_COLOR.test(c.color) &&
    typeof c.accent === "string" &&
    HEX_COLOR.test(c.accent) &&
    safeImageUrl(c.imageUrl) &&
    Array.isArray(c.moves) &&
    c.moves.length === 2 &&
    c.moves.every(move)
  );
}

/**
 * Shape + reference check of untrusted save JSON. Returns the data when every field the game
 * dereferences on resume is sound, else null. Species ids must exist in the built-in table or
 * in the save's own summoned list, because makeCritter throws on an unknown id.
 */
export function validateSave(raw: unknown): SaveData | null {
  if (!isObj(raw)) return null;
  const { team, caught, pos, seen, caughtIds, custom, sprigs, bag, crests, champion, beaten } = raw;

  if (custom !== undefined && !(Array.isArray(custom) && custom.every(validCustom))) return null;
  const customIds = new Set((custom as { id: string }[] | undefined)?.map((c) => c.id));

  if (!Array.isArray(team) || team.length < 1 || team.length > 6) return null;
  for (const m of team) {
    if (!isObj(m)) return null;
    if (typeof m.id !== "string" || !(Object.hasOwn(SPECIES, m.id) || customIds.has(m.id))) return null;
    if (!isNum(m.level) || !Number.isInteger(m.level) || m.level < 1 || m.level > 100) return null;
    if (!isNum(m.xp) || m.xp < 0) return null;
    if (m.hp !== undefined && !isNum(m.hp)) return null;
  }

  if (!isStrArr(caught)) return null;
  if (!isObj(pos) || !isNum(pos.x) || !isNum(pos.z)) return null;
  if (seen !== undefined && !isStrArr(seen)) return null;
  if (caughtIds !== undefined && !isStrArr(caughtIds)) return null;
  if (beaten !== undefined && !isStrArr(beaten)) return null;
  if (sprigs !== undefined && !(isNum(sprigs) && sprigs >= 0)) return null;
  if (champion !== undefined && typeof champion !== "boolean") return null;
  if (crests !== undefined && !(Array.isArray(crests) && crests.every((c) => ELEMENTS.includes(c as string)))) return null;
  let cleanBag: Record<string, number> | undefined;
  if (bag !== undefined) {
    if (!isObj(bag)) return null;
    cleanBag = {};
    for (const [k, v] of Object.entries(bag)) {
      if (!Object.hasOwn(ITEMS, k)) continue; // an item this build does not know (a newer save): drop it, keep the save
      if (!isNum(v) || v < 0) return null;
      cleanBag[k] = v;
    }
  }
  // Same for quirks: an unknown one is dropped rather than losing the whole save over it.
  const cleanTeam = (team as Record<string, unknown>[]).map((m) =>
    m.quirk === undefined || (typeof m.quirk === "string" && Object.hasOwn(QUIRKS, m.quirk)) ? m : { ...m, quirk: undefined }
  );
  return { ...(raw as unknown as SaveData), team: cleanTeam as unknown as SavedCritter[], ...(cleanBag ? { bag: cleanBag as Bag } : {}) };
}

/**
 * Saves from before the Dreamkeepers rename store display names, not ids: trainer names in
 * `beaten` and species names in `caught`. Map the old names to the new ones so a beaten Warden
 * stays beaten and the HUD shows current names. Ids never changed, so nothing else moves.
 */
const LEGACY_TRAINERS: Record<string, string> = {
  "Warden Pyra": "Keeper Pyra",
  "Warden Marlow": "Keeper Marlow",
  "Warden Fern": "Keeper Fern",
  "Champion Sol": "Sol, the Waking Dreamer",
};

export function migrateLegacyNames(data: SaveData): SaveData {
  // Old built-in names were the species id with a capital letter (Emberpup = emberpup).
  const speciesName = (name: string): string => {
    const id = name.toLowerCase();
    return Object.hasOwn(SPECIES, id) ? SPECIES[id].name : name;
  };
  const caught = [...new Set(data.caught.map(speciesName))];
  const beaten = data.beaten && [...new Set(data.beaten.map((n) => LEGACY_TRAINERS[n] ?? n))];
  return { ...data, caught, ...(beaten ? { beaten } : {}) };
}

/** Distinguishes "no save yet" from "a save exists but cannot be used". */
export function readSave(): SaveLoad {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return { status: "none" }; // storage disabled: behave like a first visit
  }
  if (!raw) return { status: "none" };
  try {
    const data = validateSave(JSON.parse(raw));
    return data ? { status: "ok", data: migrateLegacyNames(data) } : { status: "corrupt" };
  } catch {
    return { status: "corrupt" };
  }
}

export function loadSave(): SaveData | null {
  const r = readSave();
  return r.status === "ok" ? r.data : null;
}

/** Returns false when storage is full or disabled, so the caller can tell the player once. */
export function writeSave(data: SaveData): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const SAVE_KEY = KEY;
const BACKUP_KEY = `${KEY}.bak`;

/**
 * Keep the raw text of a save the game cannot use before it gets overwritten by a fresh start,
 * so progress is recoverable (e.g. after a fix ships). Never replaces an existing backup.
 */
export function backupUnreadableSave(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw || localStorage.getItem(BACKUP_KEY) !== null) return false;
    localStorage.setItem(BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
