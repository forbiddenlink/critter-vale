import { describe, expect, it } from "vitest";
import {
  MAX_TRUST,
  PHASE_MS,
  STEADY_HUM,
  befriendChance,
  calmSucceeds,
  foeIntent,
  steadyHeal,
  trustAfter,
  elementLabel,
  humAccuracy,
  humPattern,
  judgeTap,
  phaseBoost,
  skyPhase,
} from "./dream";
import { makeCritter } from "./battle";

describe("elementLabel", () => {
  it("shows the dream names for the stable internal ids", () => {
    expect(elementLabel("Ember")).toBe("Dawn");
    expect(elementLabel("Leaf")).toBe("Dusk");
    expect(elementLabel("Aqua")).toBe("Deep");
    expect(elementLabel("Normal")).toBe("Hum");
  });
});

describe("skyPhase", () => {
  it("cycles Dawn, Dusk, Deep on the wall clock", () => {
    expect(skyPhase(0).phase).toBe("Ember");
    expect(skyPhase(PHASE_MS).phase).toBe("Leaf");
    expect(skyPhase(PHASE_MS * 2).phase).toBe("Aqua");
    expect(skyPhase(PHASE_MS * 3).phase).toBe("Ember");
  });

  it("reports the time left and progress through the phase", () => {
    const s = skyPhase(PHASE_MS + 1000);
    expect(s.msLeft).toBe(PHASE_MS - 1000);
    expect(s.progress).toBeCloseTo(1000 / PHASE_MS);
  });
});

describe("phaseBoost", () => {
  it("boosts only the type that matches the phase", () => {
    expect(phaseBoost("Ember", "Ember")).toBe(1.25);
    expect(phaseBoost("Aqua", "Ember")).toBe(1);
    expect(phaseBoost("Normal", "Leaf")).toBe(1);
  });
});

describe("humPattern", () => {
  it("is the same song for the same species and level", () => {
    expect(humPattern("emberpup", 5)).toEqual(humPattern("emberpup", 5));
  });

  it("differs between species", () => {
    expect(humPattern("emberpup", 5)).not.toEqual(humPattern("tadmite", 5));
  });

  it("has four to six rising beat times with playable gaps", () => {
    for (const id of ["emberpup", "tadmite", "leaflet", "coralux", "custom-bloop-ab12"]) {
      for (const lv of [2, 12, 40]) {
        const beats = humPattern(id, lv);
        expect(beats.length).toBeGreaterThanOrEqual(4);
        expect(beats.length).toBeLessThanOrEqual(6);
        for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeGreaterThanOrEqual(380);
      }
    }
  });

  it("hums faster at higher levels", () => {
    const span = (b: number[]) => b[b.length - 1] - b[0];
    const slow = humPattern("emberpup", 3);
    const fast = humPattern("emberpup", 40);
    expect(span(fast) / (fast.length - 1)).toBeLessThan(span(slow) / (slow.length - 1));
  });
});

describe("judgeTap", () => {
  it("grades a tap by how far it is from the beat", () => {
    expect(judgeTap(0)).toBe("perfect");
    expect(judgeTap(-110)).toBe("perfect");
    expect(judgeTap(150)).toBe("good");
    expect(judgeTap(-220)).toBe("good");
    expect(judgeTap(240)).toBe("miss");
  });

  it("widens both windows by half with a Star Chime", () => {
    expect(judgeTap(160, 1.5)).toBe("perfect");
    expect(judgeTap(260, 1.5)).toBe("good");
    expect(judgeTap(340, 1.5)).toBe("miss");
  });
});

describe("humAccuracy", () => {
  it("scores perfect as 1, good as 0.6 and miss as 0", () => {
    expect(humAccuracy(["perfect", "perfect"])).toBe(1);
    expect(humAccuracy(["good", "miss"])).toBeCloseTo(0.3);
    expect(humAccuracy([])).toBe(0);
  });
});

describe("befriendChance", () => {
  it("rises with accuracy and chime power, capped at 1", () => {
    const foe = makeCritter("emberpup", 5, "none");
    const sloppy = befriendChance(foe, 1.3, 0);
    const clean = befriendChance(foe, 1.3, 1);
    expect(clean).toBeGreaterThan(sloppy);
    expect(clean).toBeCloseTo(sloppy * 3 * 1.25); // a flawless hum earns a bonus
    foe.hp = 1;
    expect(befriendChance(foe, 1.8, 1)).toBeLessThanOrEqual(1);
  });
});

describe("trust", () => {
  it("adds to the befriend chance and grows with each failed hum, up to a cap", () => {
    const foe = makeCritter("emberpup", 5, "none");
    expect(befriendChance(foe, 1.3, 0.5, 0.3)).toBeCloseTo(befriendChance(foe, 1.3, 0.5) + 0.3);
    const t1 = trustAfter(0, 1);
    expect(t1).toBeCloseTo(0.3);
    expect(trustAfter(t1, 1)).toBe(MAX_TRUST);
    expect(trustAfter(0, 0)).toBeGreaterThan(0); // even a missed hum earns a little
  });

  it("makes a second flawless hum on a fresh dreamling likely", () => {
    const foe = makeCritter("emberpup", 5, "none");
    const first = befriendChance(foe, 1.3, 1);
    const second = befriendChance(foe, 1.3, 1, trustAfter(0, 1));
    expect(first).toBeLessThan(0.5);
    expect(second).toBeGreaterThan(0.6);
  });
});

describe("calmSucceeds", () => {
  it("needs at least half accuracy", () => {
    expect(calmSucceeds(0.5)).toBe(true);
    expect(calmSucceeds(0.49)).toBe(false);
  });
});

describe("steadyHeal", () => {
  it("heals a fifth of max HP without overfilling", () => {
    const c = makeCritter("emberpup", 10, "none");
    c.hp = 1;
    expect(steadyHeal(c)).toBe(Math.round(c.maxHp * STEADY_HUM.healFrac));
    c.hp = c.maxHp - 2;
    expect(steadyHeal(c)).toBe(2);
  });
});

describe("foeIntent", () => {
  it("picks the stronger matchup, so the telegraph tells the player what is coming", () => {
    const foe = makeCritter("emberpup", 8, "none"); // Sunnip (Dawn 30) or Nuzzle (Hum 24)
    const dusk = makeCritter("leaflet", 8, "none");
    const deep = makeCritter("tadmite", 8, "none");
    expect(foeIntent(foe, dusk, "Leaf").name).toBe("Sunnip"); // Dawn beats Dusk
    expect(foeIntent(foe, deep, "Leaf").name).toBe("Nuzzle"); // Deep resists Dawn
  });
});
