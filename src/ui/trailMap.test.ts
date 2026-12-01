import { describe, it, expect } from "vitest";
import { beatsOf, trailheadAt, PIN_HOME, type Trailhead } from "./trailMap";

const heads: Trailhead[] = [
  { id: "emberpup", x: 150, y: 400 },
  { id: "leaflet", x: 470, y: 120 },
  { id: "tadmite", x: 640, y: 420 },
];

describe("element loop", () => {
  it("closes: Ember beats Leaf, Leaf beats Aqua, Aqua beats Ember", () => {
    expect(beatsOf("Ember")).toBe("Leaf");
    expect(beatsOf("Leaf")).toBe("Aqua");
    expect(beatsOf("Aqua")).toBe("Ember");
  });
  it("has no edge for the move-only element", () => {
    expect(beatsOf("Normal")).toBeNull();
  });
});

describe("pin drop", () => {
  it("picks the trailhead the pin lands on", () => {
    expect(trailheadAt({ x: 480, y: 130 }, heads, 90)).toBe("leaflet");
    expect(trailheadAt({ x: 160, y: 390 }, heads, 90)).toBe("emberpup");
  });
  it("returns null when dropped in open country", () => {
    expect(trailheadAt(PIN_HOME, heads, 90)).toBeNull();
  });
  it("picks the nearest when two are in range", () => {
    expect(trailheadAt({ x: 400, y: 150 }, heads, 400)).toBe("leaflet");
  });
});

// Every text and background pair on the title sheet must reach WCAG AA (4.5:1 normal text, 3:1 large text and UI fills).
function lum(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a: string, b: string) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// No @types/node in this repo and Vitest empties CSS imports, so read the stylesheet through the runtime.
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: string): { readFileSync(p: URL, enc: string): string } } }).process.getBuiltinModule("node:fs");
const css = fs.readFileSync(new URL("../style.css", import.meta.url), "utf8");
const [lightSrc, darkSrc] = [css.split("/* map:light */")[1]?.split("/* end map:light */")[0] ?? "", css.split("/* map:dark */")[1]?.split("/* end map:dark */")[0] ?? ""];
const tokens = (src: string) => Object.fromEntries([...src.matchAll(/--map-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));

// [foreground, background, minimum ratio]
const PAIRS: [string, string, number][] = [
  ["ink", "sheet", 4.5], ["ink", "plate", 4.5], ["ink", "land", 4.5],
  ["ink-dim", "sheet", 4.5], ["ink-dim", "plate", 4.5], ["ink-dim", "land", 4.5],
  ["red-text", "sheet", 4.5], ["red-text", "plate", 4.5],
  ["lake-text", "sheet", 4.5], ["lake-text", "plate", 4.5],
  ["leaf-text", "sheet", 4.5], ["leaf-text", "plate", 4.5],
  ["plate", "ink", 4.5], ["on-red", "red-text", 4.5],
];

// Accent fills are always edged in ink. On the light sheet the ink edge against the fill must read; on the
// night sheet the fill itself must read against the dark sheet.
const ACCENT_PAIRS: Record<string, [string, string, number][]> = {
  light: [["ink", "red", 3], ["ink", "lake", 3], ["ink", "leaf", 3]],
  night: [["red", "sheet", 3], ["lake", "sheet", 3], ["leaf", "sheet", 3]],
};

describe.each([["light", lightSrc], ["night", darkSrc]])("map palette contrast (%s)", (name, src) => {
  const t = tokens(src);
  it("defines every token", () => {
    for (const k of ["sheet", "plate", "land", "ink", "ink-dim", "red", "red-text", "lake", "lake-text", "leaf", "leaf-text", "on-red"]) expect(t[k], k).toBeTruthy();
  });
  it.each(PAIRS)("%s on %s >= %f:1", (fg, bg, min) => {
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });
  it.each(ACCENT_PAIRS[name])("accent %s on %s >= %f:1", (fg, bg, min) => {
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });
});
