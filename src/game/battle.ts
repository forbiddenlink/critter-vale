// Pure battle logic for Critter Vale. Deterministic, unit-tested.
// (Damage/XP math is quirk-free on purpose; quirk modifiers live in the battle UI layer.)
import type { Element, Species } from "./critters";
import { SPECIES } from "./critters";
import { rollQuirk } from "./traits";
import type { QuirkId } from "./traits";

export interface Critter {
  species: Species;
  level: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  quirk: QuirkId; // per-individual passive trait (see traits.ts)
}

/** Element triangle: Ember > Leaf > Aqua > Ember. 2x advantage, 0.5x disadvantage, else 1x.
 *  "Normal" is neutral both ways (always 1x). */
const BEATS: Record<"Ember" | "Aqua" | "Leaf", "Ember" | "Aqua" | "Leaf"> = {
  Ember: "Leaf",
  Leaf: "Aqua",
  Aqua: "Ember",
};

export function elementMultiplier(atk: Element, def: Element): number {
  if (atk === "Normal" || def === "Normal") return 1;
  if (BEATS[atk] === def) return 2;
  if (BEATS[def] === atk) return 0.5;
  return 1;
}

/** Stat at a given level: base scaled linearly. */
function statAt(base: number, level: number): number {
  return Math.floor(base + (base * (level - 1)) / 12);
}

export function makeCritter(speciesId: string, level: number, quirk?: QuirkId): Critter {
  const species = SPECIES[speciesId];
  if (!species) throw new Error(`unknown species: ${speciesId}`);
  const maxHp = statAt(species.baseHp, level) + level * 4;
  return {
    species,
    level,
    maxHp,
    hp: maxHp,
    atk: statAt(species.baseAtk, level),
    def: statAt(species.baseDef, level),
    xp: 0,
    quirk: quirk ?? rollQuirk(), // each individual rolls its own trait unless one is given
  };
}

export interface Move {
  name: string;
  power: number;
  element: Element;
}

export const MOVESETS: Record<string, [Move, Move]> = {
  // First move = STAB (own element, the type threat). Second = reliable Normal (always 1x)
  // so no critter is ever stuck with only a weak move against a countering opponent.
  emberpup: [
    { name: "Sunnip", power: 30, element: "Ember" },
    { name: "Nuzzle", power: 24, element: "Normal" },
  ],
  tadmite: [
    { name: "Undertow", power: 30, element: "Aqua" },
    { name: "Nuzzle", power: 24, element: "Normal" },
  ],
  leaflet: [
    { name: "Hush", power: 30, element: "Leaf" },
    { name: "Nuzzle", power: 24, element: "Normal" },
  ],
  mothbit: [
    { name: "Sleep Dust", power: 26, element: "Leaf" },
    { name: "Flutter", power: 20, element: "Normal" },
  ],
  cindershrew: [
    { name: "First Light", power: 28, element: "Ember" },
    { name: "Paw Swipe", power: 22, element: "Normal" },
  ],
  brinefin: [
    { name: "Riptide", power: 28, element: "Aqua" },
    { name: "Pounce", power: 22, element: "Normal" },
  ],
  emberwulf: [
    { name: "Daybreak Fang", power: 38, element: "Ember" },
    { name: "Dream Slam", power: 28, element: "Normal" },
  ],
  torretoad: [
    { name: "Abyss Song", power: 38, element: "Aqua" },
    { name: "Dream Slam", power: 28, element: "Normal" },
  ],
  thornmaw: [
    { name: "Vesper Lash", power: 38, element: "Leaf" },
    { name: "Dream Slam", power: 28, element: "Normal" },
  ],
  scorchick: [
    { name: "Glare Peck", power: 29, element: "Ember" },
    { name: "Peck", power: 24, element: "Normal" },
  ],
  pyrewing: [
    { name: "Noon Gale", power: 38, element: "Ember" },
    { name: "Wing Buffet", power: 28, element: "Normal" },
  ],
  ripplet: [
    { name: "Glint Jet", power: 28, element: "Aqua" },
    { name: "Nuzzle", power: 24, element: "Normal" },
  ],
  coralux: [
    { name: "Lantern Beam", power: 38, element: "Aqua" },
    { name: "Dream Slam", power: 28, element: "Normal" },
  ],
  sproutle: [
    { name: "Yawn Dart", power: 29, element: "Leaf" },
    { name: "Nuzzle", power: 24, element: "Normal" },
  ],
  bramblor: [
    { name: "Root Lull", power: 38, element: "Leaf" },
    { name: "Dream Slam", power: 28, element: "Normal" },
  ],
};

export function movesFor(speciesId: string): [Move, Move] {
  return MOVESETS[speciesId] ?? [
    { name: "Nuzzle", power: 22, element: SPECIES[speciesId]?.element ?? "Leaf" },
    { name: "Struggle", power: 14, element: "Leaf" },
  ];
}

function computeDamage(
  attacker: Critter,
  target: Critter,
  power: number,
  atkElement: Element
): number {
  const mult = elementMultiplier(atkElement, target.species.element);
  const levelScale = (2 * attacker.level) / 5 + 2;
  // 0.62 damping + def*6 keeps a same-level 2x hit around half HP (no one-shots).
  const raw = ((levelScale * power * attacker.atk) / (target.def * 6) + 2) * mult * 0.62;
  return Math.max(1, Math.floor(raw));
}

/** Damage of a raw attack using the attacker's own element. */
export function damage(attacker: Critter, target: Critter, movePower: number): number {
  return computeDamage(attacker, target, movePower, attacker.species.element);
}

/** Damage of a specific move (move carries its own element for the type triangle). */
export function moveDamage(attacker: Critter, target: Critter, move: Move): number {
  return computeDamage(attacker, target, move.power, move.element);
}

/** XP awarded for defeating (or catching) a critter. */
export function xpReward(defeated: Critter): number {
  return Math.max(1, Math.floor(defeated.level * 6 + defeated.species.baseHp * 0.5));
}

export function xpToNext(level: number): number {
  return level * level * 8;
}

/** Grant XP; may level up (recomputes stats, heals the HP gained). Returns levels gained. */
export function gainXp(c: Critter, amount: number): number {
  let gained = 0;
  c.xp += amount;
  while (c.level < 100 && c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level += 1;
    gained += 1;
    const fresh = makeCritter(c.species.id, c.level);
    const hpGain = fresh.maxHp - c.maxHp;
    c.maxHp = fresh.maxHp;
    c.atk = fresh.atk;
    c.def = fresh.def;
    // A fainted critter stays fainted: levelling up is not a revive.
    c.hp = c.hp <= 0 ? 0 : Math.min(c.maxHp, c.hp + Math.max(0, hpGain));
  }
  if (c.level >= 100) c.xp = 0;
  return gained;
}

/** Evolve in place if the critter has reached its evolution level. Returns the new species id, or null. */
export function checkEvolution(c: Critter): string | null {
  const { evolvesTo, evolvesAt } = c.species;
  if (!evolvesTo || !evolvesAt || c.level < evolvesAt) return null;
  const evo = SPECIES[evolvesTo];
  if (!evo) return null;
  const ratio = c.hp / c.maxHp;
  const fresh = makeCritter(evo.id, c.level);
  c.species = evo;
  c.maxHp = fresh.maxHp;
  c.atk = fresh.atk;
  c.def = fresh.def;
  c.hp = Math.max(1, Math.round(c.maxHp * ratio));
  return evo.id;
}

/** Probability of catching a wild critter given current HP + species catchRate. [0,1]. */
export function catchChance(target: Critter): number {
  const hpFactor = 1 - target.hp / target.maxHp; // 0 full -> 1 fainted
  const base = target.species.catchRate;
  const p = base * (0.4 + 0.6 * hpFactor); // even at full hp there is a floor chance
  return Math.min(1, Math.max(0, p));
}

/** Effective catch chance with a ball multiplier applied (clamped to [0,1]). */
export function effectiveCatchChance(target: Critter, ballMult = 1): number {
  return Math.min(1, catchChance(target) * ballMult);
}

/** Attempt a catch. ballMult scales odds (better balls > 1). rng injected for tests. */
export function attemptCatch(target: Critter, rng: () => number = Math.random, ballMult = 1): boolean {
  return rng() < effectiveCatchChance(target, ballMult);
}
