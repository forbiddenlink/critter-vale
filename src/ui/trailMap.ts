// Title screen trail map. The three starters are trailheads on a printed sheet and the pin is the
// real "Begin" control: drop it on a trailhead (drag, or press the trailhead) to start with that partner.
import type { Element } from "../game/critters";

export interface Trailhead { id: string; x: number; y: number }
export interface Point { x: number; y: number }

/** Map sheet size in SVG units. The container keeps this aspect ratio, so units map to percentages. */
export const MAP_W = 800;
export const MAP_H = 600;
/** Where the pin rests, in the middle of the loop. */
export const PIN_HOME: Point = { x: 400, y: 360 };
/** The pin tip lands on the upper right rim of a trailhead marker, not on the portrait. */
export const PIN_TIP: Point = { x: 34, y: -34 };
const DROP_RADIUS = 96;

const LOOP: Partial<Record<Element, Element>> = { Ember: "Leaf", Leaf: "Aqua", Aqua: "Ember" };

/** Which element this one beats on the starter loop, or null for move-only elements. */
export function beatsOf(el: Element): Element | null {
  return LOOP[el] ?? null;
}

/** The trailhead nearest to `p` within `radius`, or null in open country. */
export function trailheadAt(p: Point, heads: Trailhead[], radius = DROP_RADIUS): string | null {
  let best: string | null = null;
  let bestD = radius;
  for (const h of heads) {
    const d = Math.hypot(p.x - h.x, p.y - h.y);
    if (d <= bestD) { best = h.id; bestD = d; }
  }
  return best;
}

/**
 * Wire the pin to the trailheads inside `map`. `onBegin` runs once, after the pin has dropped
 * (immediately when the pin is hidden on small screens or motion is reduced).
 */
export function mountTrailMap(map: HTMLElement, onBegin: (id: string) => void) {
  const pin = map.querySelector<HTMLElement>(".pin");
  const buttons = [...map.querySelectorAll<HTMLButtonElement>(".starter")];
  const heads: Trailhead[] = buttons.map((b) => ({ id: b.dataset.id!, x: Number(b.dataset.x), y: Number(b.dataset.y) }));
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let begun = false;

  const place = (p: Point) => {
    pin?.style.setProperty("--px", `${(p.x / MAP_W) * 100}%`);
    pin?.style.setProperty("--py", `${(p.y / MAP_H) * 100}%`);
  };
  const rest = () => { if (!begun) place(PIN_HOME); };
  const over = (id: string | null) => buttons.forEach((b) => b.classList.toggle("near", b.dataset.id === id));
  const headOf = (id: string) => heads.find((h) => h.id === id)!;
  const tipFor = (h: Trailhead): Point => ({ x: h.x + PIN_TIP.x, y: h.y + PIN_TIP.y });

  const drop = (id: string) => {
    if (begun) return;
    begun = true;
    over(id);
    place(tipFor(headOf(id)));
    pin?.classList.add("drop");
    const wait = pin && pin.offsetParent && !still() ? 520 : 0;
    setTimeout(() => onBegin(id), wait);
  };

  buttons.forEach((b) => {
    const preview = () => { if (!begun) { place(tipFor(headOf(b.dataset.id!))); over(b.dataset.id!); } };
    const leave = () => { over(null); rest(); };
    b.addEventListener("pointerenter", preview);
    b.addEventListener("focus", preview);
    b.addEventListener("pointerleave", leave);
    b.addEventListener("blur", leave);
    b.addEventListener("click", () => drop(b.dataset.id!));
  });

  if (!pin) return;
  const toMap = (e: PointerEvent): Point => {
    const r = map.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MAP_W, y: ((e.clientY - r.top) / r.height) * MAP_H };
  };
  pin.addEventListener("pointerdown", (e) => {
    if (begun) return;
    pin.setPointerCapture(e.pointerId);
    pin.classList.add("held");
    e.preventDefault();
  });
  pin.addEventListener("pointermove", (e) => {
    if (!pin.classList.contains("held")) return;
    const p = toMap(e);
    place(p);
    over(trailheadAt({ x: p.x - PIN_TIP.x, y: p.y - PIN_TIP.y }, heads));
  });
  const release = (e: PointerEvent) => {
    if (!pin.classList.contains("held")) return;
    pin.classList.remove("held");
    const p = toMap(e);
    const id = trailheadAt({ x: p.x - PIN_TIP.x, y: p.y - PIN_TIP.y }, heads);
    if (id) drop(id); else { over(null); rest(); }
  };
  pin.addEventListener("pointerup", release);
  pin.addEventListener("pointercancel", release);
  place(PIN_HOME);
}
