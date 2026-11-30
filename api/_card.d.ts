export interface CardData {
  name: string;
  element: "Ember" | "Aqua" | "Leaf";
  level: number;
  hp: number;
  atk: number;
  def: number;
  /** Bundled sprite id, or "" to show the type emblem. */
  art: string;
}
export const MAX_ENCODED: number;
export const SITE_URL: string;
export const ELEMENTS: readonly ["Ember", "Aqua", "Leaf"];
export const ART_IDS: readonly string[];
export function encodeCard(card: Omit<CardData, "art"> & { art?: string }): string;
export function decodeCard(token: unknown): CardData | null;
