// How the three Keeper shrines look and guide the player. Pure and unit-tested; the overworld
// draws from shrineLook and the HUD waypoint from edgeMarker.
import type { DreamType } from "./dream";
import { ELEMENT_COLOR } from "./dream";

/** Colour of a Nightmare's haze and light before its shrine is calmed. */
export const NIGHTMARE_COLOR = 0x6b3fa0;

export interface ShrineLook {
  color: number;
  /** Point-light intensity. */
  intensity: number;
  /** 0..1 opacity of the drifting Nightmare motes. */
  haze: number;
}

/**
 * A troubled shrine flickers violet on an irregular beat; a calmed one burns steady in its
 * sky colour. `t` is seconds since start; `calmedFor` is seconds since the calm, so the haze
 * fades and the light warms over CALM_FADE seconds instead of snapping.
 */
export const CALM_FADE = 1.6;

export function shrineLook(crest: DreamType, calmedFor: number | null, t: number): ShrineLook {
  const flicker = 0.9 + 0.35 * Math.sin(t * 3.1) * Math.sin(t * 1.7 + 0.6);
  const troubled: ShrineLook = { color: NIGHTMARE_COLOR, intensity: 1.6 * flicker, haze: 0.85 };
  if (calmedFor === null) return troubled;
  const calm: ShrineLook = { color: hex(ELEMENT_COLOR[crest]), intensity: 2.4, haze: 0 };
  const k = Math.min(1, Math.max(0, calmedFor / CALM_FADE));
  return {
    color: k >= 1 ? calm.color : mixColor(troubled.color, calm.color, k),
    intensity: troubled.intensity + (calm.intensity - troubled.intensity) * k,
    haze: troubled.haze * (1 - k),
  };
}

function hex(css: string): number {
  return Number.parseInt(css.slice(1), 16);
}

export function mixColor(a: number, b: number, k: number): number {
  const ch = (c: number, s: number): number => (c >> s) & 0xff;
  const m = (s: number): number => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

/** Talk lines: a beaten opponent says their `after` lines instead of re-issuing the challenge. */
export function linesFor(npc: { lines: string[]; after?: string[] }, beaten: boolean): string[] {
  return beaten && npc.after?.length ? npc.after : npc.lines;
}

/** The nearest shrine still troubled, or null once all are calmed. */
export function nextShrine<T extends { x: number; z: number }>(from: { x: number; z: number }, shrines: T[]): T | null {
  let best: T | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const s of shrines) {
    const d = Math.hypot(s.x - from.x, s.z - from.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export interface EdgeMarker {
  /** Pixel position of the marker's centre. */
  x: number;
  y: number;
  /** Radians, 0 = pointing right, for the marker's arrow. */
  angle: number;
  /** True when the target is on screen: show a small pin over it instead of an edge arrow. */
  onScreen: boolean;
}

/** Pixels at the top and bottom of the screen covered by UI, which the waypoint keeps clear of. */
export interface Insets {
  top: number;
  bottom: number;
}

/**
 * Places a waypoint for a target whose projected position is (ndcX, ndcY) in normalized
 * device coordinates. Off-screen (or behind the camera, or under the HUD) targets clamp to the
 * edge of the clear area, `margin` pixels in, with the arrow pointing toward them from the
 * screen centre, where the player stands.
 */
export function edgeMarker(
  ndcX: number,
  ndcY: number,
  behind: boolean,
  w: number,
  h: number,
  margin = 36,
  insets: Insets = { top: 0, bottom: 0 },
): EdgeMarker {
  let x = ndcX;
  let y = ndcY;
  if (behind) {
    x = -x;
    y = -y;
  }
  const cx = w / 2;
  const cy = h / 2;
  let up = cy - insets.top - margin;
  let down = h - insets.bottom - margin - cy;
  if (up <= 0 || down <= 0) up = down = h / 2 - margin; // UI covers the centre: ignore insets
  const side = w / 2 - margin;
  let px = x * (w / 2);
  let py = -y * (h / 2);
  const angle = Math.atan2(py, px);
  const inside = !behind && Math.abs(px) <= side && py >= -up && py <= down;
  if (!inside) {
    // Scale the direction onto the clear rectangle so the arrow sits on the edge it points through.
    const sx = side / Math.max(Math.abs(px), 1e-6);
    const sy = (py < 0 ? up : down) / Math.max(Math.abs(py), 1e-6);
    const s = Math.min(sx, sy);
    px *= s;
    py *= s;
  }
  return { x: cx + px, y: cy + py, angle, onScreen: inside };
}
