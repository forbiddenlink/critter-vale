import { describe, it, expect } from "vitest";
import { seeded, wrapAround } from "./dreamLook";

describe("seeded", () => {
  it("paints the same sequence for the same seed, and stays in [0, 1)", () => {
    const a = seeded(11);
    const b = seeded(11);
    for (let i = 0; i < 50; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(seeded(12)()).not.toBe(seeded(11)());
  });
});

describe("wrapAround", () => {
  it("keeps a value inside the window around the centre", () => {
    expect(wrapAround(0, 0, 10)).toBe(0);
    expect(wrapAround(12, 0, 10)).toBeCloseTo(-8);
    expect(wrapAround(-12, 0, 10)).toBeCloseTo(8);
    // following the player: a mote 30 units behind reappears ahead, inside the window
    const w = wrapAround(-5, 25, 10);
    expect(w).toBeGreaterThanOrEqual(15);
    expect(w).toBeLessThan(35);
  });
});
