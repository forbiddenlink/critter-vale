// Dreamkeepers rules: the dream names for the stable type ids, the sky clock, and the hum
// (befriend) math. Pure and unit-tested; the battle UI and overworld read from here.
// Spec: docs/DREAMKEEPERS.md.
import type { Critter } from "./battle";
import { catchChance } from "./battle";
import type { Element } from "./critters";

export type DreamType = Exclude<Element, "Normal">;

/** Display names. Internal ids stay Ember/Leaf/Aqua/Normal so old saves load unchanged. */
const LABEL: Record<Element, string> = { Ember: "Dawn", Leaf: "Dusk", Aqua: "Deep", Normal: "Hum" };
export const ELEMENT_COLOR: Record<Element, string> = {
  Ember: "#f2a93b",
  Leaf: "#a77cf2",
  Aqua: "#2fb3c9",
  Normal: "#c9b8a6",
};

export function elementLabel(e: Element): string {
  return LABEL[e];
}

// --- sky clock -------------------------------------------------------------------------

/** One phase of the sky lasts three minutes of real time. */
export const PHASE_MS = 3 * 60 * 1000;
const ORDER: DreamType[] = ["Ember", "Leaf", "Aqua"];
const PHASE_BOOST = 1.25;

export interface SkyPhase {
  phase: DreamType;
  /** 0 at the start of the phase, approaching 1 at its end. */
  progress: number;
  msLeft: number;
}

/** The phase comes from the wall clock, so the sky keeps moving while the game is closed. */
export function skyPhase(now: number = Date.now()): SkyPhase {
  const t = ((now % (PHASE_MS * 3)) + PHASE_MS * 3) % (PHASE_MS * 3);
  const index = Math.floor(t / PHASE_MS);
  const into = t - index * PHASE_MS;
  return { phase: ORDER[index], progress: into / PHASE_MS, msLeft: PHASE_MS - into };
}

/** Damage multiplier for a move of this type during this phase. */
export function phaseBoost(moveType: Element, phase: DreamType): number {
  return moveType === phase ? PHASE_BOOST : 1;
}

// --- befriending (the hum) -------------------------------------------------------------

export type TapGrade = "perfect" | "good" | "miss";
const PERFECT_MS = 90;
const GOOD_MS = 180;
const MIN_GAP_MS = 380;

/** Small deterministic hash so each species keeps the same song. */
function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Beat times in ms from the start of the hum. Four to six notes; the rhythm is the species'
 * own, and the base gap shrinks as the level rises so stronger dreamlings hum faster.
 */
export function humPattern(speciesId: string, level: number): number[] {
  let s = seedOf(speciesId);
  const next = (): number => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return s / 4294967296;
  };
  const notes = 4 + Math.floor(next() * 3);
  const gap = Math.max(MIN_GAP_MS + 140, 760 - Math.min(level, 50) * 5);
  const beats: number[] = [0];
  for (let i = 1; i < notes; i++) {
    // Each step is a half, whole or one-and-a-half gap, never below the playable minimum.
    const step = Math.max(MIN_GAP_MS, gap * [0.5, 1, 1, 1.5][Math.floor(next() * 4)]);
    beats.push(Math.round(beats[i - 1] + step));
  }
  return beats;
}

/** Grade a tap by its offset from the beat. A Star Chime passes widen = 1.5. */
export function judgeTap(offsetMs: number, widen = 1): TapGrade {
  const d = Math.abs(offsetMs);
  if (d <= PERFECT_MS * widen) return "perfect";
  if (d <= GOOD_MS * widen) return "good";
  return "miss";
}

export function humAccuracy(grades: TapGrade[]): number {
  if (!grades.length) return 0;
  const score = grades.reduce((sum, g) => sum + (g === "perfect" ? 1 : g === "good" ? 0.6 : 0), 0);
  return score / grades.length;
}

/** Chance the dreamling joins you: base (rises as it tires) x chime x (0.5 + accuracy), max 1. */
export function befriendChance(target: Critter, chimePower: number, accuracy: number): number {
  return Math.min(1, Math.max(0, catchChance(target) * chimePower * (0.5 + accuracy)));
}
