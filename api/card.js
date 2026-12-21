// Public holo card for one critter. Two outputs from one function (see vercel.json rewrites):
//   /c/<token>         -> an HTML card page with Open Graph tags and a "Play Critter Vale" link
//   /c/<token>/og.png  -> a 1200x630 PNG card for link previews
// The token is decoded and validated by ./_card.js. There is no storage and no secret.
import { readFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import { SITE_URL, decodeCard } from "./_card.js";

// Geist Regular (SIL Open Font License) is bundled so satori can lay out text without a network fetch.
let fontPromise;
const loadFont = () => (fontPromise ??= readFile(new URL("./_assets/Geist-Regular.ttf", import.meta.url)));

const ELEMENT_STYLE = {
  Ember: { bg: "#ffb08a", deep: "#a34727", path: "M50 6C60 28 82 38 82 62C82 80 68 94 50 94C32 94 18 80 18 62C18 46 30 40 36 24C40 32 42 36 48 38C54 28 50 18 50 6Z" },
  Aqua: { bg: "#9fd8e6", deep: "#23616d", path: "M50 6C50 6 18 44 18 64C18 82 32 94 50 94C68 94 82 82 82 64C82 44 50 6 50 6Z" },
  Leaf: { bg: "#b9dc9f", deep: "#42613a", path: "M14 86C8 40 38 10 90 10C90 62 62 92 14 86Z" },
};

// Cards store the stable internal type ids; players know them by their sky names.
const SKY_NAME = { Ember: "Dawn", Leaf: "Dusk", Aqua: "Deep", Normal: "Hum" };
const sky = (el) => SKY_NAME[el] ?? el;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function pageHtml(card, token) {
  const url = `${SITE_URL}/c/${token}`;
  const title = card ? `${card.name}, a Critter Vale ${sky(card.element)} dreamling` : "Critter Vale";
  const desc = card
    ? `Level ${card.level} ${sky(card.element)} dreamling. HP ${card.hp}, ATK ${card.atk}, DEF ${card.def}. Play free in your browser.`
    : "This card link is not valid, but the Vale is real. Befriend dreamlings, calm the Nightmares and summon new partners.";
  const st = card ? ELEMENT_STYLE[card.element] : ELEMENT_STYLE.Ember;
  const art = card?.art
    ? `<img class="art" src="/sprites/${esc(card.art)}.png" alt="${esc(card.name)}" width="240" height="240">`
    : `<div class="emblem" role="img" aria-label="${esc(card ? sky(card.element) : "Dreamling")} emblem"><svg viewBox="0 0 100 100" width="150" height="150" aria-hidden="true"><path d="${st.path}" fill="${st.deep}"/></svg></div>`;
  const body = card
    ? `<article class="card" style="--bg:${st.bg};--deep:${st.deep}">
        <span class="el">${esc(sky(card.element))}</span>
        ${art}
        <h1>${esc(card.name)}</h1>
        <p class="lv">Level ${card.level}</p>
        <dl><div><dt>HP</dt><dd>${card.hp}</dd></div><div><dt>ATK</dt><dd>${card.atk}</dd></div><div><dt>DEF</dt><dd>${card.def}</dd></div></dl>
      </article>`
    : `<article class="card" style="--bg:${st.bg};--deep:${st.deep}"><h1>Card not found</h1><p class="lv">That link is damaged or too old.</p></article>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#ff8f80">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${card ? `<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Critter Vale">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(url)}/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`${card.name}, level ${card.level} ${sky(card.element)} dreamling card`)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(url)}/og.png">` : `<meta property="og:image" content="${SITE_URL}/og-image.png">`}
<style>
@font-face{font-family:"Bricolage Grotesque";src:url(/fonts/bricolage-grotesque-latin.woff2) format("woff2");font-weight:200 800;font-display:swap}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;gap:28px;padding:32px 16px;background:linear-gradient(135deg,#ffe3dc,#ffc9bd);color:#1f1718;font-family:"Bricolage Grotesque",system-ui,sans-serif;text-align:center}
main{display:grid;gap:24px;justify-items:center}
.card{position:relative;width:min(340px,86vw);padding:28px 24px 24px;border-radius:22px;border:3px solid var(--deep);background:linear-gradient(160deg,#fff6f3,var(--bg));box-shadow:0 18px 40px #1f171833;overflow:hidden}
.card::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,#ffffff66 45%,#a0f0ff44 52%,#ffd0f044 58%,transparent 72%);background-size:250% 100%;animation:holo 5s ease-in-out infinite;pointer-events:none}
@keyframes holo{0%,100%{background-position:100% 0}50%{background-position:0 0}}
@media (prefers-reduced-motion:reduce){.card::after{animation:none}}
.el{display:inline-block;padding:4px 14px;border-radius:99px;background:var(--deep);color:#fff;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.art,.emblem{display:block;margin:14px auto 6px;width:240px;height:240px;object-fit:contain}
.emblem{display:grid;place-items:center;border-radius:50%;background:#ffffff88}
h1{margin:6px 0 0;font-size:32px;line-height:1.1;overflow-wrap:anywhere}
.lv{margin:4px 0 14px;font-weight:600;color:#5e3a3f}
dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0}
dl div{padding:8px 4px;border-radius:12px;background:#ffffffaa}
dt{font-size:12px;font-weight:700;letter-spacing:.08em;color:#5e3a3f}
dd{margin:2px 0 0;font-size:24px;font-weight:700}
.cta{display:inline-block;padding:16px 32px;border-radius:14px;background:#1f1718;color:#fff6f3;font-size:18px;font-weight:700;text-decoration:none}
.cta:hover,.cta:focus-visible{background:#a34727;outline:3px solid #fff6f3;outline-offset:2px}
.note{margin:0;font-size:14px;color:#5e3a3f}
</style></head>
<body><main>
${body}
<a class="cta" href="${SITE_URL}/">Play Critter Vale</a>
<p class="note">Free in your browser. Befriend dreamlings, calm the Nightmares, summon new partners.</p>
</main></body></html>`;
}

const h = (type, style, children) => ({ type, props: { style: { display: "flex", ...style }, children } });

async function loadArt(art) {
  if (!art) return null;
  try {
    const r = await fetch(`${SITE_URL}/sprites/${art}.png`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    return `data:image/png;base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

async function ogImage(card) {
  const st = ELEMENT_STYLE[card.element];
  const art = await loadArt(card.art);
  const artNode = art
    ? { type: "img", props: { src: art, width: 420, height: 420, style: { objectFit: "contain" } } }
    : h("div", { width: 420, height: 420, alignItems: "center", justifyContent: "center", background: "#ffffff88", borderRadius: 210 }, [
        { type: "svg", props: { width: 240, height: 240, viewBox: "0 0 100 100", children: { type: "path", props: { d: st.path, fill: st.deep } } } },
      ]);
  const stat = (label, v) =>
    h("div", { flexDirection: "column", alignItems: "center", padding: "10px 26px", borderRadius: 16, background: "#ffffffbb", marginRight: 14 }, [
      h("div", { fontSize: 24, fontWeight: 700, color: "#5e3a3f" }, label),
      h("div", { fontSize: 52, fontWeight: 700, color: "#1f1718" }, String(v)),
    ]);
  const tree = h("div", { width: 1200, height: 630, padding: 48, background: `linear-gradient(135deg,#fff6f3,${st.bg})`, border: `10px solid ${st.deep}`, fontFamily: "Geist" }, [
    h("div", { width: 460, alignItems: "center", justifyContent: "center" }, [artNode]),
    h("div", { flex: 1, flexDirection: "column", justifyContent: "center", paddingLeft: 24 }, [
      h("div", { alignSelf: "flex-start", padding: "6px 22px", borderRadius: 30, background: st.deep, color: "#fff", fontSize: 28, fontWeight: 700 }, sky(card.element).toUpperCase()),
      h("div", { fontSize: card.name.length > 14 ? 64 : 88, fontWeight: 700, color: "#1f1718", marginTop: 18, lineHeight: 1.05 }, card.name),
      h("div", { fontSize: 40, fontWeight: 600, color: "#5e3a3f", marginTop: 8, marginBottom: 28 }, `Level ${card.level}`),
      h("div", {}, [stat("HP", card.hp), stat("ATK", card.atk), stat("DEF", card.def)]),
      h("div", { fontSize: 28, fontWeight: 600, color: "#5e3a3f", marginTop: 32 }, "Critter Vale  |  critter-vale.vercel.app"),
    ]),
  ]);
  const svg = await satori(tree, { width: 1200, height: 630, fonts: [{ name: "Geist", data: await loadFont(), weight: 400, style: "normal" }] });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}

export default async function handler(req, res) {
  const raw = req.query?.d;
  const token = typeof raw === "string" ? raw : "";
  const card = decodeCard(token);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).send("Method not allowed");
    return;
  }
  try {
    if (req.query?.og === "1") {
      if (!card) {
        res.status(404).send("Not found");
        return;
      }
      const png = await ogImage(card);
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=31536000, immutable");
      res.status(200).send(Buffer.from(png));
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", card ? "public, max-age=3600, s-maxage=86400" : "no-store");
    res.status(card ? 200 : 404).send(pageHtml(card, token));
  } catch {
    res.status(500).send("Could not draw this card.");
  }
}

export { pageHtml };
