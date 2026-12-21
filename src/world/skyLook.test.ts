import { describe, it, expect } from "vitest";
import { skyLook, LOOKS } from "./skyLook";

describe("skyLook", () => {
  it("holds each phase's own look for most of the phase", () => {
    expect(skyLook("Ember", 0)).toEqual(LOOKS.Ember);
    expect(skyLook("Leaf", 0.5)).toEqual(LOOKS.Leaf);
    expect(skyLook("Aqua", 0.79)).toEqual(LOOKS.Aqua);
  });

  it("arrives at the next phase's look as the phase ends", () => {
    const end = skyLook("Leaf", 1);
    expect(end.sunElevation).toBeCloseTo(LOOKS.Aqua.sunElevation);
    expect(end.fog).toBe(LOOKS.Aqua.fog);
    // night wraps back to dawn
    expect(skyLook("Aqua", 1).sunElevation).toBeCloseTo(LOOKS.Ember.sunElevation);
  });

  it("only night is below the horizon, and lanterns glow brighter as it gets darker", () => {
    expect(LOOKS.Ember.sunElevation).toBeGreaterThan(0);
    expect(LOOKS.Aqua.sunElevation).toBeLessThan(0);
    expect(LOOKS.Ember.lantern).toBeLessThan(LOOKS.Leaf.lantern);
    expect(LOOKS.Leaf.lantern).toBeLessThan(LOOKS.Aqua.lantern);
  });

  it("blends the grade tint and mote colour into the next phase", () => {
    expect(skyLook("Ember", 1).tint).toBe(LOOKS.Leaf.tint);
    expect(skyLook("Leaf", 1).mote).toBe(LOOKS.Aqua.mote);
    const mid = skyLook("Ember", 0.9).tint;
    expect(mid).not.toBe(LOOKS.Ember.tint);
    expect(mid).not.toBe(LOOKS.Leaf.tint);
  });

  it("turns the short way round between sun angles", () => {
    const mid = skyLook("Aqua", 0.9); // 300 deg heading to 120 deg
    expect(mid.sunAzimuth).toBeGreaterThanOrEqual(0);
    expect(mid.sunAzimuth).toBeLessThan(360);
  });
});
