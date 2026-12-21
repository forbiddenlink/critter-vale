// What the overworld sky looks like in each Dreamkeepers phase. Pure numbers, so the blend
// between phases is testable without a renderer. The phase itself comes from game/dream.ts,
// the same clock the battle badge reads, so the sky you see matches the boost you get.
import type { DreamType } from "../game/dream";

export interface SkyLook {
  /** Sun elevation in degrees; below zero is night. */
  sunElevation: number;
  sunAzimuth: number;
  turbidity: number;
  rayleigh: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  fog: number;
  /** Multiplier on lantern and window glow. */
  glow: number;
  /** Brightness of the player's lantern light. */
  lantern: number;
  stars: number;
  /** Colour the dream grade lifts the shadows toward. */
  tint: number;
  /** Colour of the floating motes. */
  mote: number;
}

export const LOOKS: Record<DreamType, SkyLook> = {
  // Dawn: low gold sun, clear air, lanterns barely needed.
  Ember: {
    sunElevation: 22, sunAzimuth: 120, turbidity: 5, rayleigh: 1.1,
    hemiSky: 0xffe2b8, hemiGround: 0x5a7d4a, hemiIntensity: 0.95,
    sunColor: 0xffd49a, sunIntensity: 2.3, fog: 0xf4dcc0,
    glow: 0.8, lantern: 0.6, stars: 0,
    tint: 0x5a3d2e, mote: 0xffd98a,
  },
  // Dusk: sun on the horizon, violet haze, the town lights up.
  Leaf: {
    sunElevation: 3, sunAzimuth: 235, turbidity: 9, rayleigh: 2.6,
    hemiSky: 0xb89ae6, hemiGround: 0x3e3a55, hemiIntensity: 0.7,
    sunColor: 0xff9a6a, sunIntensity: 1.3, fog: 0x8f78b8,
    glow: 1.4, lantern: 1.6, stars: 0.25,
    tint: 0x3a2a55, mote: 0xffb3d9,
  },
  // Deep: night. Moonlight stands in for the sun, so shadows stay readable; blue, never black.
  Aqua: {
    sunElevation: -6, sunAzimuth: 300, turbidity: 2, rayleigh: 0.4,
    hemiSky: 0x5a80c4, hemiGround: 0x1e2b4c, hemiIntensity: 0.75,
    sunColor: 0x9fc4ff, sunIntensity: 0.9, fog: 0x22335c,
    glow: 2, lantern: 2.6, stars: 1,
    tint: 0x1c2a4a, mote: 0x9fe8ff,
  },
};

const NEXT: Record<DreamType, DreamType> = { Ember: "Leaf", Leaf: "Aqua", Aqua: "Ember" };
/** A phase holds its look, then eases into the next one over its last fifth. */
const BLEND_FROM = 0.8;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function mixColor(a: number, b: number, t: number): number {
  const ch = (shift: number): number => Math.round(mix((a >> shift) & 255, (b >> shift) & 255, t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
function mixAngle(a: number, b: number, t: number): number {
  const d = ((b - a + 540) % 360) - 180; // shortest way round
  return (a + d * t + 360) % 360;
}

export function skyLook(phase: DreamType, progress: number): SkyLook {
  const a = LOOKS[phase];
  const b = LOOKS[NEXT[phase]];
  const t = smooth(Math.min(1, Math.max(0, (progress - BLEND_FROM) / (1 - BLEND_FROM))));
  return {
    sunElevation: mix(a.sunElevation, b.sunElevation, t),
    sunAzimuth: mixAngle(a.sunAzimuth, b.sunAzimuth, t),
    turbidity: mix(a.turbidity, b.turbidity, t),
    rayleigh: mix(a.rayleigh, b.rayleigh, t),
    hemiSky: mixColor(a.hemiSky, b.hemiSky, t),
    hemiGround: mixColor(a.hemiGround, b.hemiGround, t),
    hemiIntensity: mix(a.hemiIntensity, b.hemiIntensity, t),
    sunColor: mixColor(a.sunColor, b.sunColor, t),
    sunIntensity: mix(a.sunIntensity, b.sunIntensity, t),
    fog: mixColor(a.fog, b.fog, t),
    glow: mix(a.glow, b.glow, t),
    lantern: mix(a.lantern, b.lantern, t),
    stars: mix(a.stars, b.stars, t),
    tint: mixColor(a.tint, b.tint, t),
    mote: mixColor(a.mote, b.mote, t),
  };
}
