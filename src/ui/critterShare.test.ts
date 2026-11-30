import { describe, expect, it } from "vitest";
import { cardFromCritter, shareUrlFor } from "./critterShare";
import { decodeCard } from "../../api/_card.js";

const base = { species: { id: "emberpup", name: "Emberpup", element: "Ember" as const }, level: 5, maxHp: 40, atk: 14, def: 9 };

describe("critter share url", () => {
  it("builds a /c/<token> url that decodes back to the critter", () => {
    const url = shareUrlFor(base);
    expect(url).toMatch(/^https:\/\/critter-vale\.vercel\.app\/c\/[A-Za-z0-9_-]+$/);
    expect(decodeCard(url.split("/c/")[1])).toEqual({ name: "Emberpup", element: "Ember", level: 5, hp: 40, atk: 14, def: 9, art: "emberpup" });
  });

  it("uses the type emblem (no art) for summoned critters", () => {
    const c = cardFromCritter({ ...base, species: { id: "custom-bloop-ab12", name: "Bloop", element: "Aqua" } });
    expect(c.art).toBe("");
  });

  it("cleans odd names so the card is always valid", () => {
    const c = cardFromCritter({ ...base, species: { id: "custom-x", name: "  <b>Zap</b>!! and a very very long name indeed ", element: "Leaf" } });
    expect(c.name).toMatch(/^[\p{L}\p{N} '-]{1,24}$/u);
    expect(c.name).toBe(c.name.trim());
    expect(() => shareUrlFor({ ...base, species: { id: "custom-x", name: "<>", element: "Leaf" } })).not.toThrow();
  });

  it("clamps stats into the accepted range", () => {
    expect(() => shareUrlFor({ ...base, level: 500, maxHp: 99999 })).not.toThrow();
  });
});
