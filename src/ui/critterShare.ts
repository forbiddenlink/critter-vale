// Share one critter as a public holo card link. The card lives entirely in the URL (see api/_card.js).
// Only bundled species have hosted art; summoned critters are local to the browser, so their card
// shows the type emblem instead.
import { ART_IDS, SITE_URL, encodeCard, type CardData } from "../../api/_card.js";
import type { Element } from "../game/critters";

export interface ShareableCritter {
  species: { id: string; name: string; element: Element };
  level: number;
  maxHp: number;
  atk: number;
  def: number;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

export function cardFromCritter(c: ShareableCritter): CardData {
  const name = c.species.name.replace(/[^\p{L}\p{N} '-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 24).trim() || "Wildling";
  // Normal is a move-only element; creatures never use it, but fall back safely.
  const element = c.species.element === "Normal" ? "Ember" : c.species.element;
  return {
    name,
    element,
    level: clamp(c.level, 1, 100),
    hp: clamp(c.maxHp, 1, 2000),
    atk: clamp(c.atk, 1, 1000),
    def: clamp(c.def, 1, 1000),
    art: ART_IDS.includes(c.species.id) ? c.species.id : "",
  };
}

export function shareUrlFor(c: ShareableCritter): string {
  return `${SITE_URL}/c/${encodeCard(cardFromCritter(c))}`;
}

export type CritterShareOutcome = "shared" | "copied" | "cancelled" | "failed";

/** Share the card link with the native sheet when there is one, else copy it to the clipboard. */
export async function shareCritter(c: ShareableCritter): Promise<CritterShareOutcome> {
  let url: string;
  try {
    url = shareUrlFor(c);
  } catch {
    return "failed";
  }
  const name = cardFromCritter(c).name;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: `${name} in Critter Vale`, text: `Meet ${name} from Critter Vale.`, url });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
      // any other share failure: fall through to the clipboard
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}
