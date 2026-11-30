import { describe, expect, it } from "vitest";
import handler, { pageHtml } from "./card.js";
import { encodeCard } from "./_card.js";

const card = { name: "Emberpup", element: "Ember", level: 7, hp: 52, atk: 18, def: 12, art: "emberpup" };

function run(query, method = "GET") {
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, send(b) { this.b = b; } };
  return handler({ method, query }, res).then(() => res);
}

describe("card page", () => {
  it("renders stats, og tags and the play call to action", () => {
    const html = pageHtml(card, "TOKEN");
    expect(html).toContain("Emberpup");
    expect(html).toContain('property="og:image" content="https://critter-vale.vercel.app/c/TOKEN/og.png"');
    expect(html).toContain("Play Critter Vale");
    expect(html).toContain("/sprites/emberpup.png");
    expect(html).not.toContain("—");
  });

  it("serves 200 html for a valid token and 404 with a call to action for a bad one", async () => {
    const ok = await run({ d: encodeCard(card) });
    expect(ok.c).toBe(200);
    expect(ok.h["Content-Type"]).toContain("text/html");
    const bad = await run({ d: "AAAA" });
    expect(bad.c).toBe(404);
    expect(bad.b).toContain("Play Critter Vale");
    expect(bad.b).not.toContain("og:image\" content=\"https://critter-vale.vercel.app/c/");
  });

  it("404s the image for a bad token and rejects other methods", async () => {
    expect((await run({ d: "nope", og: "1" })).c).toBe(404);
    expect((await run({ d: encodeCard(card) }, "POST")).c).toBe(405);
  });

  it("renders a png for a valid token with no hosted art", async () => {
    const res = await run({ d: encodeCard({ ...card, art: "" }), og: "1" });
    expect(res.c).toBe(200);
    expect(res.h["Content-Type"]).toBe("image/png");
    expect(res.b.subarray(1, 4).toString()).toBe("PNG");
  });
});
