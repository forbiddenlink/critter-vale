// Share-card data codec. Critters live only in the player's browser, so the card is carried
// in the URL itself: a short url-safe token holding a name, element, level, three stats and an
// optional bundled art id. There is no personal data and no server storage.
//
// The trailing checksum catches typos, truncation and casual edits. It is NOT a signature: a
// signature needs a server secret (a new env var), so anyone can mint a card for any values
// within the validated ranges. Every field is validated on decode, so a forged card is still
// just a harmless card. The page treats the data as untrusted text and escapes it.

export const MAX_ENCODED = 160;
export const SITE_URL = "https://critter-vale.vercel.app";
export const ELEMENTS = ["Ember", "Aqua", "Leaf"];
// Species with art bundled at /sprites/<id>.png. Summoned critters are not in this set, so
// their cards show the type emblem instead of their art.
export const ART_IDS = [
  "emberpup", "emberwulf", "tadmite", "torretoad", "leaflet", "thornmaw", "mothbit", "cindershrew",
  "brinefin", "scorchick", "pyrewing", "ripplet", "coralux", "sproutle", "bramblor",
];

const VERSION = "1";
const NAME_RE = /^[\p{L}\p{N} '-]{1,24}$/u;
const LIMITS = { level: [1, 100], hp: [1, 2000], atk: [1, 1000], def: [1, 1000] };

// Browser and Node safe (no Buffer): the game imports this file too.
function toB64Url(text) {
  const bin = String.fromCharCode(...new TextEncoder().encode(text));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64Url(token) {
  const bin = atob(token.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

function checksum(body) {
  let h = 0x811c9dc5;
  for (const ch of `cv-card:${body}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, "0");
}

function validate(c) {
  if (!c || typeof c !== "object") return false;
  if (typeof c.name !== "string" || c.name !== c.name.trim() || !NAME_RE.test(c.name)) return false;
  if (!ELEMENTS.includes(c.element)) return false;
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    if (!Number.isInteger(c[k]) || c[k] < lo || c[k] > hi) return false;
  }
  return c.art === "" || ART_IDS.includes(c.art);
}

/** Encode a card to a url-safe token. Throws on invalid data. */
export function encodeCard(c) {
  const card = { ...c, name: typeof c?.name === "string" ? c.name.trim() : c?.name, art: c?.art ?? "" };
  if (!validate(card)) throw new Error("invalid card data");
  const body = [VERSION, card.name, card.element[0], card.level, card.hp, card.atk, card.def, card.art].join("~");
  const token = toB64Url(`${body}~${checksum(body)}`);
  if (token.length > MAX_ENCODED) throw new Error("card too large");
  return token;
}

/** Decode and verify a token. Returns the card, or null for anything malformed, oversized or altered. */
export function decodeCard(token) {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_ENCODED) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  let text;
  try {
    text = fromB64Url(token);
  } catch {
    return null;
  }
  if (toB64Url(text) !== token) return null; // non-canonical encoding
  const parts = text.split("~");
  if (parts.length !== 9 || parts[0] !== VERSION) return null;
  const sum = parts[8];
  if (checksum(parts.slice(0, 8).join("~")) !== sum) return null;
  const element = ELEMENTS.find((e) => e[0] === parts[2]);
  const num = (s) => (/^\d{1,4}$/.test(s) ? Number(s) : NaN);
  const card = { name: parts[1], element, level: num(parts[3]), hp: num(parts[4]), atk: num(parts[5]), def: num(parts[6]), art: parts[7] };
  return validate(card) ? card : null;
}
