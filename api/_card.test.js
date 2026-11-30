import { describe, expect, it } from "vitest";
import { ART_IDS, MAX_ENCODED, decodeCard, encodeCard } from "./_card.js";

const good = { name: "Emberpup", element: "Ember", level: 7, hp: 52, atk: 18, def: 12, art: "emberpup" };

describe("share card codec", () => {
  it("round-trips a card", () => {
    expect(decodeCard(encodeCard(good))).toEqual(good);
  });

  it("round-trips a summoned critter with no hosted art", () => {
    const c = { name: "Zéphyr-Lune's 2nd", element: "Leaf", level: 100, hp: 900, atk: 400, def: 300, art: "" };
    expect(decodeCard(encodeCard(c))).toEqual(c);
  });

  it("makes a short url-safe token", () => {
    const t = encodeCard(good);
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(t.length).toBeLessThanOrEqual(MAX_ENCODED);
  });

  it("rejects tampered tokens", () => {
    const t = encodeCard(good);
    const raw = Buffer.from(t, "base64url").toString("utf8").replace("~7~", "~99~");
    expect(decodeCard(Buffer.from(raw).toString("base64url"))).toBeNull();
    for (let i = 0; i < t.length; i++) {
      const flipped = t.slice(0, i) + (t[i] === "A" ? "B" : "A") + t.slice(i + 1);
      expect(decodeCard(flipped)).toBeNull();
    }
  });

  it("rejects oversized and malformed input", () => {
    expect(decodeCard("A".repeat(MAX_ENCODED + 1))).toBeNull();
    expect(decodeCard("")).toBeNull();
    expect(decodeCard("not base64 !!")).toBeNull();
    expect(decodeCard(undefined)).toBeNull();
    expect(decodeCard(["a"])).toBeNull();
    expect(decodeCard(Buffer.from("1~x").toString("base64url"))).toBeNull();
  });

  it("refuses to encode out of range or unsafe data", () => {
    expect(() => encodeCard({ ...good, level: 0 })).toThrow();
    expect(() => encodeCard({ ...good, level: 101 })).toThrow();
    expect(() => encodeCard({ ...good, hp: 1.5 })).toThrow();
    expect(() => encodeCard({ ...good, element: "Normal" })).toThrow();
    expect(() => encodeCard({ ...good, art: "../../etc/passwd" })).toThrow();
    expect(() => encodeCard({ ...good, name: "<script>" })).toThrow();
    expect(() => encodeCard({ ...good, name: "a".repeat(25) })).toThrow();
    expect(() => encodeCard({ ...good, name: "  " })).toThrow();
  });

  it("only allows bundled art ids", () => {
    expect(ART_IDS).toContain("emberpup");
    expect(ART_IDS).not.toContain("player");
  });
});
