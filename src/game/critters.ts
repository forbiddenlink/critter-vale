// Original creature data for Critter Vale. No Pokemon IP.
// Type triangle: Ember > Leaf > Aqua > Ember, shown as Dawn > Dusk > Deep > Dawn (see game/dream.ts).

// "Normal" is a move-only element: always neutral (1x) both ways. Creatures never use it.
export type Element = "Ember" | "Aqua" | "Leaf" | "Normal";

export interface Species {
  id: string;
  name: string;
  element: Element;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  catchRate: number; // 0..1 baseline ease of capture
  color: string; // placeholder billboard tint
  accent: string; // secondary sprite color
  evolvesTo?: string; // species id of the evolved form
  evolvesAt?: number; // level at which it evolves
}

export const SPECIES: Record<string, Species> = {
  emberpup: {
    id: "emberpup",
    name: "Lumkit",
    element: "Ember",
    baseHp: 24,
    baseAtk: 12,
    baseDef: 8,
    catchRate: 0.35,
    color: "#f2a93b",
    accent: "#ffe2a6",
    evolvesTo: "emberwulf",
    evolvesAt: 12,
  },
  tadmite: {
    id: "tadmite",
    name: "Murmlet",
    element: "Aqua",
    baseHp: 28,
    baseAtk: 9,
    baseDef: 11,
    catchRate: 0.35,
    color: "#2fb3c9",
    accent: "#bff1f7",
    evolvesTo: "torretoad",
    evolvesAt: 12,
  },
  leaflet: {
    id: "leaflet",
    name: "Hushling",
    element: "Leaf",
    baseHp: 26,
    baseAtk: 10,
    baseDef: 10,
    catchRate: 0.35,
    color: "#a77cf2",
    accent: "#e3d4ff",
    evolvesTo: "thornmaw",
    evolvesAt: 12,
  },
  emberwulf: {
    id: "emberwulf",
    name: "Aurelynx",
    element: "Ember",
    baseHp: 40,
    baseAtk: 19,
    baseDef: 13,
    catchRate: 0.18,
    color: "#f2a93b",
    accent: "#ffe2a6",
  },
  torretoad: {
    id: "torretoad",
    name: "Abyssong",
    element: "Aqua",
    baseHp: 46,
    baseAtk: 15,
    baseDef: 17,
    catchRate: 0.18,
    color: "#2fb3c9",
    accent: "#bff1f7",
  },
  thornmaw: {
    id: "thornmaw",
    name: "Vesperhorn",
    element: "Leaf",
    baseHp: 43,
    baseAtk: 16,
    baseDef: 16,
    catchRate: 0.18,
    color: "#a77cf2",
    accent: "#e3d4ff",
  },
  mothbit: {
    id: "mothbit",
    name: "Dozemoth",
    element: "Leaf",
    baseHp: 18,
    baseAtk: 8,
    baseDef: 6,
    catchRate: 0.6, // common, easy to catch
    color: "#a77cf2",
    accent: "#e3d4ff",
  },
  cindershrew: {
    id: "cindershrew",
    name: "Peeplight",
    element: "Ember",
    baseHp: 22,
    baseAtk: 11,
    baseDef: 9,
    catchRate: 0.45,
    color: "#f2a93b",
    accent: "#ffe2a6",
  },
  brinefin: {
    id: "brinefin",
    name: "Driftfin",
    element: "Aqua",
    baseHp: 24,
    baseAtk: 10,
    baseDef: 10,
    catchRate: 0.45,
    color: "#2fb3c9",
    accent: "#bff1f7",
  },
  // --- AI-generated wild lines (Sprout Hollow expansion). One 2-stage line per element. ---
  scorchick: {
    id: "scorchick",
    name: "Sunpip",
    element: "Ember",
    baseHp: 23,
    baseAtk: 13,
    baseDef: 7,
    catchRate: 0.4,
    color: "#f2a93b",
    accent: "#ffe2a6",
    evolvesTo: "pyrewing",
    evolvesAt: 14,
  },
  pyrewing: {
    id: "pyrewing",
    name: "Zenithawk",
    element: "Ember",
    baseHp: 41,
    baseAtk: 20,
    baseDef: 12,
    catchRate: 0.16,
    color: "#f2a93b",
    accent: "#ffe2a6",
  },
  ripplet: {
    id: "ripplet",
    name: "Glintfry",
    element: "Aqua",
    baseHp: 27,
    baseAtk: 9,
    baseDef: 12,
    catchRate: 0.4,
    color: "#2fb3c9",
    accent: "#bff1f7",
    evolvesTo: "coralux",
    evolvesAt: 14,
  },
  coralux: {
    id: "coralux",
    name: "Lanternray",
    element: "Aqua",
    baseHp: 45,
    baseAtk: 15,
    baseDef: 18,
    catchRate: 0.16,
    color: "#2fb3c9",
    accent: "#bff1f7",
  },
  sproutle: {
    id: "sproutle",
    name: "Snoozle",
    element: "Leaf",
    baseHp: 25,
    baseAtk: 11,
    baseDef: 9,
    catchRate: 0.4,
    color: "#a77cf2",
    accent: "#e3d4ff",
    evolvesTo: "bramblor",
    evolvesAt: 14,
  },
  bramblor: {
    id: "bramblor",
    name: "Slumberoot",
    element: "Leaf",
    baseHp: 43,
    baseAtk: 17,
    baseDef: 15,
    catchRate: 0.16,
    color: "#a77cf2",
    accent: "#e3d4ff",
  },
};

export const STARTERS = ["emberpup", "tadmite", "leaflet"] as const;
export const WILD_POOL = [
  "mothbit",
  "leaflet",
  "tadmite",
  "cindershrew",
  "brinefin",
  "scorchick",
  "ripplet",
  "sproutle",
] as const;
