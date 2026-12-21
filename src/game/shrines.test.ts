import { describe, expect, it } from "vitest";
import { CALM_FADE, NIGHTMARE_COLOR, edgeMarker, linesFor, mixColor, nextShrine, shrineLook } from "./shrines";

describe("shrineLook", () => {
  it("is violet with haze while troubled", () => {
    const l = shrineLook("Ember", null, 2);
    expect(l.color).toBe(NIGHTMARE_COLOR);
    expect(l.haze).toBeGreaterThan(0.5);
  });

  it("burns steady in the sky colour once the fade completes", () => {
    const a = shrineLook("Aqua", CALM_FADE, 1);
    const b = shrineLook("Aqua", CALM_FADE + 5, 9);
    expect(a.color).toBe(0x2fb3c9);
    expect(a.haze).toBe(0);
    expect(b).toEqual(a);
  });

  it("fades haze part way through the calm", () => {
    const mid = shrineLook("Leaf", CALM_FADE / 2, 0);
    expect(mid.haze).toBeGreaterThan(0);
    expect(mid.haze).toBeLessThan(shrineLook("Leaf", null, 0).haze);
  });
});

describe("mixColor", () => {
  it("returns the ends at 0 and 1 and blends channels between", () => {
    expect(mixColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(mixColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
    expect(mixColor(0x000000, 0x204060, 0.5)).toBe(0x102030);
  });
});

describe("linesFor", () => {
  const npc = { lines: ["fight me"], after: ["thank you"] };
  it("uses after-lines only once beaten", () => {
    expect(linesFor(npc, false)).toEqual(["fight me"]);
    expect(linesFor(npc, true)).toEqual(["thank you"]);
  });
  it("falls back to lines when there are no after-lines", () => {
    expect(linesFor({ lines: ["hi"] }, true)).toEqual(["hi"]);
  });
});

describe("nextShrine", () => {
  it("picks the nearest and returns null when none remain", () => {
    const s = [{ x: 10, z: 0, id: "far" }, { x: 2, z: 1, id: "near" }];
    expect(nextShrine({ x: 0, z: 0 }, s)?.id).toBe("near");
    expect(nextShrine({ x: 0, z: 0 }, [])).toBeNull();
  });
});

describe("edgeMarker", () => {
  it("leaves an on-screen target where it projects", () => {
    const m = edgeMarker(0, 0, false, 800, 600);
    expect(m).toMatchObject({ x: 400, y: 300, onScreen: true });
  });

  it("clamps an off-screen target to the inset edge, pointing at it", () => {
    const m = edgeMarker(3, 0, false, 800, 600, 36);
    expect(m.onScreen).toBe(false);
    expect(m.x).toBeCloseTo(800 - 36);
    expect(m.y).toBeCloseTo(300);
    expect(m.angle).toBeCloseTo(0);
  });

  it("flips a target behind the camera so the arrow points the right way", () => {
    const m = edgeMarker(0.2, 0.5, true, 800, 600, 36);
    expect(m.onScreen).toBe(false);
    expect(m.y).toBeGreaterThan(300); // behind and above flips to the bottom edge
  });

  it("keeps clear of UI insets and treats a target under the HUD as off-screen", () => {
    const m = edgeMarker(0, 0.9, false, 390, 844, 36, { top: 240, bottom: 220 });
    expect(m.onScreen).toBe(false);
    expect(m.y).toBeCloseTo(240 + 36);
    const low = edgeMarker(0.1, -5, false, 390, 844, 36, { top: 240, bottom: 220 });
    expect(low.y).toBeCloseTo(844 - 220 - 36);
  });

  it("ignores insets that would cover the screen centre", () => {
    const m = edgeMarker(0, 5, false, 400, 400, 36, { top: 300, bottom: 300 });
    expect(m.y).toBeCloseTo(36);
  });

  it("keeps every off-screen marker inside the screen", () => {
    for (const [x, y] of [[5, 5], [-5, 2], [0.1, -9], [-3, -3]]) {
      const m = edgeMarker(x, y, false, 390, 844, 36);
      expect(m.x).toBeGreaterThanOrEqual(36 - 1e-6);
      expect(m.x).toBeLessThanOrEqual(390 - 36 + 1e-6);
      expect(m.y).toBeGreaterThanOrEqual(36 - 1e-6);
      expect(m.y).toBeLessThanOrEqual(844 - 36 + 1e-6);
    }
  });
});
