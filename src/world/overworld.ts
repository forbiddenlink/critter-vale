// 3D overworld "Sprout Hollow": sky, soft shadows, waving grass, water, HD-2D billboards.
import * as THREE from "three";
import { placeProps, facing, type Placement, type PropKind } from "./props";
import { Sky } from "three/addons/objects/Sky.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { makePlayerSprite, makeNpcSprite } from "./sprites";
import { InputState } from "../input";
import { WILD_POOL } from "../game/critters";
import { wildLevel } from "../game/battleFlow";
import type { Element } from "../game/critters";
import { skyPhase, type DreamType } from "../game/dream";
import { NIGHTMARE_COLOR, edgeMarker, shrineLook, type EdgeMarker, type Insets } from "../game/shrines";
import { skyLook, type SkyLook } from "./skyLook";
import { meadowTexture, pathTexture, grassBedTexture, blobShadowTexture, seeded, Motes } from "./dreamLook";

/** Scene layer that the selective-bloom pass treats as "glowing" (lanterns / emissive heroes). */
export const BLOOM_LAYER = 1;

export interface Encounter {
  speciesId: string;
  level: number;
}

export interface Npc {
  name: string;
  lines: string[];
  x: number;
  z: number;
  sprite: string; // file in /public/sprites, without .png
  shirt: string; // fallback colour if the sprite fails to load
  challenge?: { party: Array<{ id: string; level: number }>; winLine: string };
  // A Warden guards a route with an enforced trial; beating them earns a Crest.
  warden?: { crest: Element; trial: string; restrict: { noSwitch?: boolean; noItems?: boolean } };
  champion?: boolean; // the final battle; only fightable once all Crests are held
  after?: string[]; // said instead of `lines` once the challenge is won
}

const HEALER = { x: -10, z: 5, r: 2.6 };

const NPCS: Npc[] = [
  {
    name: "Prof. Hollis",
    sprite: "npc-hollis",
    shirt: "#5b8fd8",
    x: -4,
    z: 3,
    lines: [
      "Welcome to Sprout Hollow, Dreamkeeper. The Wellspring dreams, and its dreams walk the valley as dreamlings.",
      "Wild ones drift in the tall grass. Tire one out, then press Befriend and hum along with it.",
      "Mind the sky. Dawn outshines Dusk, Dusk lulls the Deep, and the Deep swallows the Dawn.",
      "Each type hits harder under its own sky. Watch the badge at the top of a battle.",
    ],
  },
  {
    name: "Maple",
    sprite: "npc-maple",
    shirt: "#e0b45b",
    x: 5,
    z: 5,
    lines: [
      "My Lumkit dreamed itself bigger at level 12. Now it's an Aurelynx!",
      "The Wellspring keeps dreaming them onward. Keep your team close and yours will change too.",
    ],
  },
  {
    name: "Finn",
    sprite: "npc-finn",
    shirt: "#4cc95a",
    x: 12,
    z: -6,
    lines: ["The pond dreamlings are Deep types. They hit hard at night.", "Bring a Dusk type, or come back at dawn!"],
  },
  {
    name: "Ranger Bex",
    sprite: "npc-bex",
    shirt: "#c0392b",
    x: 4,
    z: -6,
    lines: ["A new Dreamkeeper! Your lantern's still bright.", "Let's spar. Friendly, no Nightmares, I promise."],
    challenge: {
      party: [
        { id: "mothbit", level: 5 },
        { id: "tadmite", level: 7 },
      ],
      winLine: "Nice humming! You'll make a real Dreamkeeper.",
    },
    after: [
      "Good spar. Your dreamlings hum in time with you now.",
      "The Keepers' shrines glow violet when Nightmares hold them. Follow the light at the edge of your view.",
    ],
  },
  {
    name: "Keeper Pyra",
    sprite: "npc-pyra",
    shirt: "#ff7a3c",
    x: -14,
    z: -12,
    lines: [
      "Pyra... Keeper of the Dawn Shrine... the light went wrong in my dreamlings.",
      "They've turned to Nightmares. Calm them with the one you bring out. No switching. Focus.",
      "Free them, and the Dawn Crest is yours.",
    ],
    warden: { crest: "Ember", trial: "Trial of Focus (no switching)", restrict: { noSwitch: true } },
    challenge: {
      party: [
        { id: "cindershrew", level: 12 },
        { id: "emberpup", level: 13 },
        { id: "emberwulf", level: 15 },
      ],
      winLine: "The morning's back in them. Take the Dawn Crest.",
    },
    after: [
      "Look at the shrine. That's what dawn is meant to look like.",
      "Dawn shines brightest against Dusk. Bring a Dawn dreamling when you face Fern.",
    ],
  },
  {
    name: "Keeper Marlow",
    sprite: "npc-marlow",
    shirt: "#3ca7ff",
    x: 16,
    z: 8,
    lines: [
      "Marlow, Keeper of the Deep Shrine. Something dark crawled up out of the water.",
      "My dreamlings are Nightmares now. Calm them with no items. No Dewdrops, no Bells. Grit.",
      "Bring them back and the Deep Crest is yours.",
    ],
    warden: { crest: "Aqua", trial: "Trial of Grit (no items)", restrict: { noItems: true } },
    challenge: {
      party: [
        { id: "brinefin", level: 13 },
        { id: "tadmite", level: 14 },
        { id: "torretoad", level: 16 },
      ],
      winLine: "They're sleeping easy again. The Deep Crest is yours.",
    },
    after: [
      "The water's clear to the bottom again. Thank you, Dreamkeeper.",
      "The Deep swallows the Dawn. Pyra's Nightmares won't like a Deep dreamling.",
    ],
  },
  {
    name: "Keeper Fern",
    sprite: "npc-fern",
    shirt: "#4cc95a",
    x: -14,
    z: 14,
    lines: [
      "I'm Fern, Keeper of the Dusk Shrine. The last of the three to fall.",
      "Calm my Nightmares with no switching AND no items. Valor. The hardest path.",
      "Wake them, and the Dusk Crest is yours.",
    ],
    warden: { crest: "Leaf", trial: "Trial of Valor (no switching, no items)", restrict: { noSwitch: true, noItems: true } },
    challenge: {
      party: [
        { id: "mothbit", level: 14 },
        { id: "leaflet", level: 15 },
        { id: "thornmaw", level: 17 },
      ],
      winLine: "The dusk is gentle again. The Dusk Crest is yours.",
    },
    after: [
      "The dusk is soft again. I'd forgotten it could be.",
      "Dusk lulls the Deep. Marlow's tide answers to a Dusk dreamling.",
    ],
  },
  {
    name: "Sol, the Waking Dreamer",
    sprite: "npc-sol",
    shirt: "#ffd23a",
    x: 0,
    z: -16,
    lines: [
      "So. You carry all three Crests.",
      "I am Sol. I dreamed too deep, and the Wellspring stirred with me. Every Nightmare in the Vale is mine.",
      "If your lantern is bright enough, wake me.",
    ],
    champion: true,
    challenge: {
      party: [
        { id: "emberwulf", level: 18 },
        { id: "torretoad", level: 18 },
        { id: "thornmaw", level: 19 },
        { id: "brinefin", level: 20 },
      ],
      winLine: "The Wellspring settles. You are the Dreamkeeper of Critter Vale!",
    },
    after: [
      "I'm awake. The Wellspring dreams gently because of you.",
      "Keep wandering, Dreamkeeper. New dreamlings drift in with every sky.",
    ],
  },
];

export interface Building {
  name: string;
  kind: "home" | "lab" | "post";
  x: number;
  z: number;
  color: number;
  doorX: number;
  doorZ: number; // front of the house (z + 2.75), where the player stands to enter
}

// Names/kinds for the three town houses. Door sits at (x, z + 2.75); see buildTown().
const BUILDINGS: Building[] = [
  { name: "Keeper's Cottage", kind: "home", x: -10, z: 0, color: 0xe8695f, doorX: -10, doorZ: 2.75 },
  { name: "Lantern Lab", kind: "lab", x: 10, z: -14, color: 0x5b8fd8, doorX: 10, doorZ: -11.25 },
  { name: "Trading Post", kind: "post", x: -6, z: 12, color: 0xe0b45b, doorX: -6, doorZ: 14.75 },
];

const WORLD = 40;
// The ground runs past the walkable area until the fog hides it, so the player never sees it stop.
const GROUND = WORLD + 95;

const KIND_MODEL: Record<Building["kind"], PropKind> = { home: "home", lab: "lab", post: "trading-post" };

/** Warden gate stands just behind its Warden, turned to face the town centre. */
function gateBehind(kind: PropKind, name: string): Placement {
  const n = NPCS.find((npc) => npc.name === name);
  if (!n) throw new Error(`no NPC ${name}`);
  const d = Math.hypot(n.x, n.z);
  const x = n.x + (n.x / d) * 2.6;
  const z = n.z + (n.z / d) * 2.6;
  return { kind, x, z, rot: facing(x, z, 0, 0) };
}

const POND = { x: 16, z: -2 };

const PROPS: Placement[] = [
  ...BUILDINGS.map((b) => ({ kind: KIND_MODEL[b.kind], x: b.x, z: b.z })),
  { kind: "shrine", x: HEALER.x, z: HEALER.z },
  { kind: "pond-rim", x: POND.x, z: POND.z },
  gateBehind("gate-ember", "Keeper Pyra"),
  gateBehind("gate-aqua", "Keeper Marlow"),
  gateBehind("gate-leaf", "Keeper Fern"),
  { kind: "arch", x: 0, z: -19.5 },
  ...[[3, 7], [-3, -7], [3, -21], [-3, 21], [-19, -3], [6.5, -3], [27, -3]].map(
    ([x, z]): Placement => ({ kind: "lantern", x, z }),
  ),
  ...[11, 13, 15].map((z): Placement => ({ kind: "fence", x: -2.7, z, rot: Math.PI / 2 })),
  ...[-11, -13].map((z): Placement => ({ kind: "fence", x: 2.7, z, rot: Math.PI / 2 })),
  ...[-1, 1].map((z): Placement => ({ kind: "fence", x: -13.8, z, rot: Math.PI / 2 })),
  { kind: "signpost", x: 2.9, z: -2.9, rot: facing(2.9, -2.9, 0, 0) },
  { kind: "bench", x: 7.2, z: 1, rot: facing(7.2, 1, POND.x, POND.z) },
  { kind: "well", x: -4, z: -10 },
];
const GRASS_TILES: Array<[number, number, number, number]> = [
  [-14, -6, -14, -6],
  [6, 16, -16, -8],
  [-18, -8, 6, 16],
  [8, 18, 8, 18],
];

/** A Keeper's shrine: a beacon orb, a coloured light and, while troubled, a swirl of Nightmare motes. */
interface ShrineFx {
  crest: DreamType;
  orb: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  light: THREE.PointLight;
  motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  calmedAt: number | null; // world time of the calm; -Infinity when loaded already calmed
}

/** Where the waypoint can point: each Keeper (by crest) and Sol at the Wellspring. */
export const WAYPOINTS: Array<{ id: Element | "Sol"; x: number; z: number }> = NPCS.filter((n) => n.warden || n.champion).map((n) => ({
  id: n.warden ? n.warden.crest : "Sol",
  x: n.x,
  z: n.z,
}));

export class Overworld {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private player = makePlayerSprite();
  /** Shared movement input: keyboard here, the touch joystick via `input` from main. */
  readonly input = new InputState();
  private speed = 9;
  private stepCooldown = 0;
  private elapsed = 0;
  private windMats: THREE.Material[] = [];
  private skyU: Sky["material"]["uniforms"] | null = null;
  private hemi = new THREE.HemisphereLight(0xbfe3ff, 0x5a7d4a, 0.9);
  private sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
  private stars: THREE.Points | null = null;
  private shrines: ShrineFx[] = [];
  /** The current sky look, read each frame by the screen passes in main. */
  look!: SkyLook; // set by applySky, which the constructor calls
  private motes = new Motes();
  private playerShadow: THREE.Mesh | null = null;
  private readonly shadowTex = blobShadowTexture();
  /** The player's dream-lantern: a warm light that matters most at Dusk and in the Deep. */
  private lanternLight = new THREE.PointLight(0xffc874, 0, 14, 1.6);
  /** Emissive materials (windows, lanterns, braziers) with their base glow, for the night boost. */
  private glowMats: { mat: THREE.MeshStandardMaterial; base: number }[] = [];
  private skyTimer = 0;
  /** Procedural stand-ins shown until (or if never) the matching GLB loads. */
  private fallbacks = new Map<PropKind, THREE.Object3D[]>();
  onEncounter: ((e: Encounter) => void) | null = null;
  /** Strongest party level; wired by main so wild levels scale with the team. */
  partyTopLevel: () => number = () => 6;
  /** True until the player's first win or befriend; keeps early wild foes at or below the starter. */
  gentleWilds: () => boolean = () => false;
  onInteract: ((npc: Npc) => void) | null = null;
  onHeal: (() => void) | null = null;
  onEnterBuilding: ((b: Building) => void) | null = null;
  private nearNpc: Npc | null = null;
  private nearDoor: Building | null = null;
  private inHealer = false;
  active = true;
  inputBlocked: () => boolean = () => false;

  // raycaster hover-glow + camera parallax
  private npcSprites: THREE.Sprite[] = [];
  private readonly npcBaseScale = 2.1;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(-2, -2); // offscreen until the mouse moves
  private pointer = new THREE.Vector2(0, 0); // normalized -1..1 for parallax
  private sway = new THREE.Vector2(0, 0);
  private reducedMotion =
    typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(52, aspect, 0.1, 400);

    this.buildSky();
    this.buildGround();
    this.buildGrassPatches();
    this.buildWater();
    this.buildTown();
    // close fog so the far town melts into the phase colour (docs/VISUAL_SPEC.md)
    this.scene.fog = new THREE.Fog(0xcfe8ff, 28, 95);
    this.scene.add(this.lanternLight);
    this.motes.points.layers.enable(BLOOM_LAYER);
    this.scene.add(this.motes.points);
    this.applySky();

    this.player.position.set(0, 0.95, 0);
    this.scene.add(this.player);
    this.playerShadow = this.addBlobShadow(0, 0, 1.5);
    this.buildNpcs();
    this.buildShrines();
    this.buildHealer();
    void this.buildProps();

    window.addEventListener("keydown", (e) => {
      if (this.inputBlocked() || (e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) return;
      if ((e.key === " " || e.key === "Enter") && e.target instanceof HTMLElement && e.target.closest('button, a[href], summary')) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "e", " "].includes(k)) e.preventDefault();
      this.input.keyDown(k);
      if (k === "e" || k === " ") this.interact();
    });
    window.addEventListener("keyup", (e) => this.input.keyUp(e.key));
    window.addEventListener("blur", () => this.input.clear());
    window.addEventListener("pointermove", (e) => {
      this.pointerNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.pointer.set(this.pointerNdc.x, this.pointerNdc.y);
    });
  }

  /** Soft contact shadow on the ground under a billboard. */
  private addBlobShadow(x: number, z: number, size: number): THREE.Mesh {
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size * 0.55),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, fog: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(x, 0.06, z);
    blob.renderOrder = 1; // after the ground, path and grass beds
    this.scene.add(blob);
    return blob;
  }

  private addFallback(kind: PropKind, obj: THREE.Object3D) {
    const list = this.fallbacks.get(kind) ?? [];
    list.push(obj);
    this.fallbacks.set(kind, list);
    this.scene.add(obj);
  }

  private async buildProps() {
    const { placed } = await placeProps(this.scene, PROPS, BLOOM_LAYER);
    for (const kind of placed) {
      for (const obj of this.fallbacks.get(kind) ?? []) this.scene.remove(obj);
      this.fallbacks.delete(kind);
    }
    this.collectGlow();
    this.applySky();
  }

  private collectGlow() {
    const seen = new Set<THREE.Material>(this.glowMats.map((g) => g.mat));
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const mat = m as THREE.MeshStandardMaterial;
        if (seen.has(mat) || !mat.emissive || mat.emissive.getHex() === 0) continue;
        seen.add(mat);
        this.glowMats.push({ mat, base: mat.emissiveIntensity });
      }
    });
  }

  /** Sets sky, light, fog and glow from the shared Dreamkeepers clock. */
  private applySky() {
    const { phase, progress } = skyPhase();
    const look = skyLook(phase, progress);
    this.look = look;
    this.motes.setColor(look.mote);
    const sunDir = new THREE.Vector3().setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(90 - look.sunElevation),
      THREE.MathUtils.degToRad(look.sunAzimuth),
    );
    if (this.skyU) {
      this.skyU.sunPosition.value.copy(sunDir);
      this.skyU.turbidity.value = look.turbidity;
      this.skyU.rayleigh.value = look.rayleigh;
    }
    this.hemi.color.setHex(look.hemiSky);
    this.hemi.groundColor.setHex(look.hemiGround);
    this.hemi.intensity = look.hemiIntensity;
    // At night the light comes from a moon opposite the set sun, kept above the horizon.
    const lightDir = look.sunElevation > 4 ? sunDir : new THREE.Vector3().setFromSphericalCoords(
      1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(look.sunAzimuth + 180),
    );
    this.sun.position.copy(lightDir).multiplyScalar(60);
    this.sun.color.setHex(look.sunColor);
    this.sun.intensity = look.sunIntensity;
    (this.scene.fog as THREE.Fog | null)?.color.setHex(look.fog);
    for (const g of this.glowMats) g.mat.emissiveIntensity = g.base * look.glow;
    this.lanternLight.intensity = look.lantern * 6;
    if (this.stars) {
      (this.stars.material as THREE.PointsMaterial).opacity = look.stars;
      this.stars.visible = look.stars > 0.01;
    }
  }

  private buildNpcs() {
    for (const npc of NPCS) {
      const s = makeNpcSprite(npc.sprite, npc.shirt);
      s.position.set(npc.x, 1.15, npc.z);
      s.userData.breath = (npc.x * 1.7 + npc.z * 0.9) % (Math.PI * 2); // out of step with each other
      this.scene.add(s);
      this.npcSprites.push(s);
      this.addBlobShadow(npc.x, npc.z, 1.4);
    }
  }

  private buildShrines() {
    for (const npc of NPCS) {
      if (!npc.warden) continue;
      const crest = npc.warden.crest as DreamType;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshBasicMaterial({ color: NIGHTMARE_COLOR }));
      orb.position.set(npc.x, 3.1, npc.z);
      orb.layers.enable(BLOOM_LAYER);
      const light = new THREE.PointLight(NIGHTMARE_COLOR, 1.6, 10, 1.4);
      light.position.set(npc.x, 2.4, npc.z);
      // Nightmare motes: a loose column around the Keeper that drifts while the shrine is troubled.
      const n = 56;
      const pos = new Float32Array(n * 3);
      let seed = npc.x * 31 + npc.z * 17 + 101;
      const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const r = 1.1 + rand() * 1.7;
        pos.set([Math.cos(a) * r, 0.3 + rand() * 3.2, Math.sin(a) * r], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const motes = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: 0xa36bff, size: 0.42, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      motes.position.set(npc.x, 0, npc.z);
      motes.layers.enable(BLOOM_LAYER);
      // A glowing ring on the ground marks the shrine: violet while troubled, the sky colour once calmed.
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 2.3, 48),
        new THREE.MeshBasicMaterial({ color: NIGHTMARE_COLOR, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(npc.x, 0.06, npc.z);
      ring.layers.enable(BLOOM_LAYER);
      this.scene.add(orb, light, motes, ring);
      this.shrines.push({ crest, orb, light, motes, ring, calmedAt: null });
    }
  }

  /** Marks shrines calmed. With `animate`, newly calmed shrines fade from violet to their sky colour. */
  setCalmedShrines(crests: Iterable<Element>, animate = false) {
    const held = new Set(crests);
    for (const fx of this.shrines) {
      if (!held.has(fx.crest)) fx.calmedAt = null;
      else if (fx.calmedAt === null) fx.calmedAt = animate ? this.elapsed : Number.NEGATIVE_INFINITY;
    }
  }

  private updateShrines(dt: number) {
    for (const fx of this.shrines) {
      const look = shrineLook(fx.crest, fx.calmedAt === null ? null : this.elapsed - fx.calmedAt, this.reducedMotion ? 0 : this.elapsed);
      fx.orb.material.color.setHex(look.color);
      fx.light.color.setHex(look.color);
      fx.light.intensity = look.intensity;
      fx.motes.material.opacity = look.haze;
      fx.ring.material.color.setHex(look.color);
      fx.ring.material.opacity = 0.35 + 0.25 * (look.intensity / 2.4);
      fx.motes.visible = look.haze > 0.01;
      if (fx.motes.visible && !this.reducedMotion) fx.motes.rotation.y += dt * 0.35;
      if (!this.reducedMotion) fx.orb.position.y = 3.1 + Math.sin(this.elapsed * 1.4 + fx.light.position.x) * 0.12;
    }
  }

  /** Screen placement for a waypoint at world (x, z), in a w x h pixel viewport. */
  waypointAt(x: number, z: number, w: number, h: number, insets?: Insets): EdgeMarker {
    const v = new THREE.Vector3(x, 2.4, z).project(this.camera);
    return edgeMarker(v.x, v.y, v.z > 1, w, h, 36, insets);
  }

  private buildHealer() {
    // glowing green healing pad with a white cross (bloom picks up the glow)
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(HEALER.r, HEALER.r, 0.2, 32),
      new THREE.MeshStandardMaterial({
        color: 0x35d07f,
        emissive: 0x2fd07a,
        emissiveIntensity: 0.9,
        roughness: 0.5,
      })
    );
    pad.position.set(HEALER.x, 0.1, HEALER.z);
    pad.receiveShadow = true;
    pad.layers.enable(BLOOM_LAYER);
    const healer = new THREE.Group();
    healer.add(pad);
    const crossMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.8,
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.5), crossMat);
    bar.position.set(HEALER.x, 0.22, HEALER.z);
    bar.layers.enable(BLOOM_LAYER);
    healer.add(bar);
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 1.6), crossMat);
    bar2.position.set(HEALER.x, 0.22, HEALER.z);
    bar2.layers.enable(BLOOM_LAYER);
    healer.add(bar2);
    this.addFallback("shrine", healer);
  }

  private buildSky() {
    const sky = new Sky();
    sky.scale.setScalar(2000);
    const u = sky.material.uniforms;
    u.turbidity.value = 6;
    u.rayleigh.value = 1.2;
    u.mieCoefficient.value = 0.005;
    u.mieDirectionalG.value = 0.8;
    const sun = new THREE.Vector3();
    const phi = THREE.MathUtils.degToRad(90 - 32); // elevation
    const theta = THREE.MathUtils.degToRad(150);
    sun.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(sun);
    this.skyU = u;
    this.scene.add(sky);
    this.buildStars();

    this.scene.add(this.hemi);
    const dir = this.sun;
    dir.position.copy(sun).multiplyScalar(60);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const cam = dir.shadow.camera;
    cam.left = -50;
    cam.right = 50;
    cam.top = 50;
    cam.bottom = -50;
    cam.near = 1;
    cam.far = 160;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);
  }

  /** A dome of stars that fades in at Dusk and fills the Deep. */
  private buildStars() {
    const n = 700;
    const pos = new Float32Array(n * 3);
    let seed = 7;
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.15 + rand() * 0.85); // upper sky only
      const v = new THREE.Vector3().setFromSphericalCoords(300, phi, theta);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(geo, mat);
    this.stars.layers.enable(BLOOM_LAYER);
    this.scene.add(this.stars);
  }

  private buildGround() {
    // painted meadow, tiling about every 14 units (docs/VISUAL_SPEC.md)
    const meadow = meadowTexture();
    meadow.repeat.set((GROUND * 2) / 14, (GROUND * 2) / 14);
    const mat = new THREE.MeshStandardMaterial({ map: meadow, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND * 2, GROUND * 2), mat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Dirt paths. The walkable strip is 4.5 wide; the plane is wider so the ragged edge can
    // feather into the grass. Both paths share one texture laid along the plane's length.
    const PATH_W = 7;
    const dirt = pathTexture(4.5 / PATH_W);
    dirt.repeat.set((GROUND * 2) / PATH_W, 1);
    const pathMat = new THREE.MeshStandardMaterial({ map: dirt, roughness: 1, transparent: true, depthWrite: false });
    const geo = new THREE.PlaneGeometry(GROUND * 2, PATH_W).rotateX(-Math.PI / 2);
    for (const [turn, y] of [[0, 0.02], [Math.PI / 2, 0.025]]) {
      const g = new THREE.Mesh(geo, pathMat);
      g.rotation.y = turn;
      g.position.y = y;
      g.receiveShadow = true;
      this.scene.add(g);
    }
  }

  /** Instanced blades with a vertex-shader wind sway; one draw call per patch group. */
  private buildGrassPatches() {
    // soft-edged beds and blades that run dark at the root to bright at the tip
    const tileMat = new THREE.MeshStandardMaterial({ map: grassBedTexture(), roughness: 1, transparent: true, depthWrite: false });
    const bladeGeo = new THREE.PlaneGeometry(0.16, 1.0, 1, 2);
    bladeGeo.translate(0, 0.5, 0);
    const root = new THREE.Color(0x1f5a26);
    const tip = new THREE.Color(0x9ad65e);
    const bladeY = bladeGeo.getAttribute("position");
    const shade = new Float32Array(bladeY.count * 3);
    for (let v = 0; v < bladeY.count; v++) {
      const c = root.clone().lerp(tip, bladeY.getY(v));
      shade.set([c.r, c.g, c.b], v * 3);
    }
    bladeGeo.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    const rand = seeded(71);

    let total = 0;
    const dims = GRASS_TILES.map(([x0, x1, z0, z1]) => {
      const w = x1 - x0;
      const d = z1 - z0;
      const t = new THREE.Mesh(new THREE.PlaneGeometry(w, d), tileMat);
      t.rotation.x = -Math.PI / 2;
      t.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
      t.receiveShadow = true;
      this.scene.add(t);
      const n = Math.floor(w * d * 1.8);
      total += n;
      return { x0, w, z0, d, n };
    });

    const bladeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    });
    bladeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = { value: 0 };
      sh.vertexShader =
        "uniform float uTime;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.7;
           float sway = sin(uTime * 2.2 + ph) * 0.16 + sin(uTime * 3.7 + ph * 1.7) * 0.05;
           transformed.x += sway * transformed.y;`
        );
      (bladeMat.userData as { shader?: THREE.WebGLProgramParametersWithUniforms }).shader = sh;
    };
    this.windMats.push(bladeMat);

    const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, total);
    inst.castShadow = true;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const tint = new THREE.Color();
    let i = 0;
    for (const { x0, w, z0, d, n } of dims) {
      for (let k = 0; k < n; k++) {
        // stay inside the bed's feathered rim
        pos.set(x0 + (0.06 + rand() * 0.88) * w, 0, z0 + (0.06 + rand() * 0.88) * d);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
        const s = 0.7 + rand() * 0.7;
        scl.set(s, s, s);
        m.compose(pos, q, scl);
        inst.setMatrixAt(i, m);
        tint.setHSL(0.27 + rand() * 0.08, 0.55 + rand() * 0.2, 0.75 + rand() * 0.25);
        inst.setColorAt(i++, tint);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.scene.add(inst);

    // Flowers in small clusters, off the paths and out of the pond: small, flattened, low glow.
    const petal = new THREE.SphereGeometry(0.11, 8, 6);
    const flowerColors = [0xff7aa8, 0xffd96a, 0xffa36b, 0xc29bff, 0xfff6e8];
    const fpos = new THREE.Vector3();
    const flat = new THREE.Vector3(1, 0.55, 1);
    const still = new THREE.Quaternion();
    const clear = (x: number, z: number) =>
      Math.abs(x) > 3.6 && Math.abs(z) > 3.6 && Math.hypot(x - 16, z + 2) > 7.8;
    for (const hex of flowerColors) {
      const fm = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.15,
        roughness: 0.6,
      });
      const fInst = new THREE.InstancedMesh(petal, fm, 40);
      let k = 0;
      while (k < 40) {
        const cx = (rand() - 0.5) * WORLD * 1.4;
        const cz = (rand() - 0.5) * WORLD * 1.4;
        if (!clear(cx, cz)) continue;
        for (let j = 0; j < 8 && k < 40; j++) {
          const a = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * 1.1;
          const x = cx + Math.cos(a) * r;
          const z = cz + Math.sin(a) * r;
          if (!clear(x, z)) continue;
          m.compose(fpos.set(x, 0.12 + rand() * 0.1, z), still, flat);
          fInst.setMatrixAt(k++, m);
        }
      }
      fInst.instanceMatrix.needsUpdate = true;
      this.scene.add(fInst);
    }
  }

  private buildWater() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2b8fd6,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.86,
    });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = { value: 0 };
      sh.vertexShader =
        "uniform float uTime;\n" +
        sh.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           transformed.z += sin(transformed.x * 0.6 + uTime * 1.5) * 0.12
                          + cos(transformed.y * 0.5 + uTime * 1.1) * 0.12;`
        );
      (mat.userData as { shader?: THREE.WebGLProgramParametersWithUniforms }).shader = sh;
    };
    this.windMats.push(mat);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(7, 48), mat);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(16, 0.06, -2);
    this.scene.add(pond);
    // rim
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(7, 0.5, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0xb99a5b, roughness: 1 })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(16, 0.06, -2);
    this.addFallback("pond-rim", rim);
  }

  private buildTown() {
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffe08a,
      emissive: 0xffcf5a,
      emissiveIntensity: 1.4,
    });
    for (const { x, z, color, kind } of BUILDINGS) {
      const house = new THREE.Group();
      this.addFallback(KIND_MODEL[kind], house);
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(5.4, 4.2, 5.4, 4, 0.35),
        new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
      );
      body.position.set(x, 2.1, z);
      body.castShadow = true;
      body.receiveShadow = true;
      house.add(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(4.5, 2.6, 4),
        new THREE.MeshStandardMaterial({ color: 0x8a4a2f, roughness: 0.9 })
      );
      roof.position.set(x, 5.5, z);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      house.add(roof);

      const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 2.2, 0.2),
        new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 1 })
      );
      door.position.set(x, 1.1, z + 2.75);
      house.add(door);

      for (const dx of [-1.4, 1.4]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), winMat);
        win.position.set(x + dx, 2.6, z + 2.75);
        win.layers.enable(BLOOM_LAYER);
        house.add(win);
      }
    }

    // trees: trunk + stacked canopy, varied. Instanced: 4 draw calls (plus shadows) instead of 4 per tree.
    const trees: { x: number; z: number; green: THREE.Color }[] = [];
    const spots: [number, number][] = [];
    for (let i = 0; i < 34; i++) {
      const x = (Math.random() - 0.5) * WORLD * 1.9;
      const z = (Math.random() - 0.5) * WORLD * 1.9;
      if (Math.abs(x) < 22 && Math.abs(z) < 22) continue;
      spots.push([x, z]);
    }
    // a wood just outside the walkable area shows where the world stops
    // (not on the camera's side, where the trees would hide the player)
    const out = (): number => WORLD + 3 + Math.random() * 14;
    for (let along = -WORLD - 12; along <= WORLD; along += 5) {
      const a = along + Math.random() * 3;
      if (Math.abs(a) < 5) continue; // keep the paths clear
      spots.push([-out(), a], [out(), a], [a, -out()]);
    }
    for (const [x, z] of spots) {
      // HSL keeps every tree green; adding to a packed hex int carried across channels into navy/purple (VIS-001)
      const green = new THREE.Color().setHSL(0.3 + Math.random() * 0.06, 0.4 + Math.random() * 0.1, 0.3 + Math.random() * 0.08);
      trees.push({ x, z, green });
    }
    const place = new THREE.Object3D();
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.4, 0.55, 2.6, 7),
      new THREE.MeshStandardMaterial({ color: 0x7a4a25, roughness: 1 }),
      trees.length
    );
    trunks.castShadow = true;
    trees.forEach((t, i) => {
      place.position.set(t.x, 1.3, t.z);
      place.updateMatrix();
      trunks.setMatrixAt(i, place.matrix);
    });
    trunks.computeBoundingSphere();
    this.scene.add(trunks);
    for (let l = 0; l < 3; l++) {
      const leaves = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(2.2 - l * 0.4, 0),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
        trees.length
      );
      leaves.castShadow = true;
      trees.forEach((t, i) => {
        place.position.set(t.x, 3.2 + l * 1.1, t.z);
        place.updateMatrix();
        leaves.setMatrixAt(i, place.matrix);
        leaves.setColorAt(i, t.green);
      });
      leaves.computeBoundingSphere();
      this.scene.add(leaves);
    }
  }

  private inGrass(x: number, z: number): boolean {
    return GRASS_TILES.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  }

  update(dt: number) {
    this.elapsed += dt;
    for (const mat of this.windMats) {
      const sh = (mat.userData as { shader?: THREE.WebGLProgramParametersWithUniforms }).shader;
      if (sh) sh.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed; // still grass under reduced motion
    }
    // gentle sprite bob
    this.player.material.rotation = 0;
    this.lanternLight.position.set(this.player.position.x + 0.6, this.player.position.y + 1.2, this.player.position.z + 0.4);
    if (this.stars) this.stars.position.copy(this.camera.position);
    this.motes.update(this.reducedMotion ? 0 : this.elapsed, this.player.position.x, this.player.position.z);
    this.playerShadow?.position.set(this.player.position.x, 0.06, this.player.position.z);
    this.skyTimer += dt;
    if (this.skyTimer > 0.5) { this.skyTimer = 0; this.applySky(); }
    this.updateShrines(dt);

    if (!this.active || this.inputBlocked()) { this.input.clear(); return; }
    const { x: dx, z: dz } = this.input.axis();

    const moving = dx !== 0 || dz !== 0;
    if (moving) {
      const nx = this.player.position.x + dx * this.speed * dt;
      const nz = this.player.position.z + dz * this.speed * dt;
      this.player.position.x = THREE.MathUtils.clamp(nx, -WORLD + 2, WORLD - 2);
      this.player.position.z = THREE.MathUtils.clamp(nz, -WORLD + 2, WORLD - 2);
      this.player.position.y = 0.95 + Math.abs(Math.sin(this.elapsed * 10)) * 0.12;
    }

    // camera parallax: gentle sway toward the pointer while standing still
    const idle = !moving && !this.reducedMotion;
    const tx = idle ? this.pointer.x * 1.7 : 0;
    const ty = idle ? -this.pointer.y * 1.0 : 0;
    const k = Math.min(1, dt * 3);
    this.sway.x += (tx - this.sway.x) * k;
    this.sway.y += (ty - this.sway.y) * k;

    const p = this.player.position;
    this.camera.position.set(p.x + this.sway.x, p.y + 15 + this.sway.y, p.z + 17);
    this.camera.lookAt(p.x, p.y, p.z - 2);

    this.updateNpcHover(dt);

    // nearest NPC in talk range
    this.nearNpc = null;
    for (const npc of NPCS) {
      if (Math.hypot(p.x - npc.x, p.z - npc.z) < 2.8) {
        this.nearNpc = npc;
        break;
      }
    }

    // nearest building door in entry range (skipped if an NPC already has focus)
    this.nearDoor = null;
    if (!this.nearNpc) {
      for (const b of BUILDINGS) {
        if (Math.hypot(p.x - b.doorX, p.z - b.doorZ) < 2.4) {
          this.nearDoor = b;
          break;
        }
      }
    }

    // healer pad: fire once on entering the zone
    const onPad = Math.hypot(p.x - HEALER.x, p.z - HEALER.z) < HEALER.r;
    if (onPad && !this.inHealer) this.onHeal?.();
    this.inHealer = onPad;

    this.stepCooldown = Math.max(0, this.stepCooldown - dt);
    if (moving && this.inGrass(p.x, p.z) && this.stepCooldown === 0) {
      this.stepCooldown = 0.35;
      if (Math.random() < 0.16) this.triggerEncounter();
    }
  }

  /** Raycast the pointer against NPC billboards; pulse-scale + warm-glow the one under the cursor. */
  private updateNpcHover(dt: number) {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.intersectObjects(this.npcSprites, false)[0]?.object ?? null;
    const k = Math.min(1, dt * 10);
    for (const s of this.npcSprites) {
      const isHover = s === hit;
      // pulse only when reduced-motion is off; otherwise a steady lift
      const pulse = isHover && !this.reducedMotion ? Math.sin(this.elapsed * 6) * 0.5 + 0.5 : isHover ? 1 : 0;
      const target = this.npcBaseScale * (1 + (isHover ? 0.1 + pulse * 0.04 : 0));
      // ease the hover size on its own value, then breathe on top of it
      const prev = (s.userData.size as number | undefined) ?? s.scale.x;
      const ns = prev + (target - prev) * k;
      s.userData.size = ns;
      const b = this.reducedMotion ? 0 : Math.sin(this.elapsed * 2.1 + (s.userData.breath as number)) * 0.012;
      s.scale.set(ns * (1 - b), ns * (1 + b), 1);
      // sprites have no emissive channel; fake the glow by pushing color >1 (ACES tone-maps it warm)
      const mat = s.material as THREE.SpriteMaterial;
      const f = mat.color.r + ((isHover ? 1.6 : 1) - mat.color.r) * k;
      mat.color.setRGB(f, f * 0.94 + 0.06, f * 0.85 + 0.15);
    }
  }

  private triggerEncounter() {
    const speciesId = WILD_POOL[Math.floor(Math.random() * WILD_POOL.length)];
    const level = wildLevel(this.partyTopLevel(), Math.random, this.gentleWilds());
    this.active = false;
    this.onEncounter?.({ speciesId, level });
  }

  resume() {
    this.active = true;
    this.stepCooldown = 0.5;
    this.input.clear();
  }

  setMovementKey(key: string, pressed: boolean): void {
    if (!pressed) this.input.keyUp(key);
    else if (!this.inputBlocked() && this.active) this.input.keyDown(key);
  }

  getPos(): { x: number; z: number } {
    return { x: this.player.position.x, z: this.player.position.z };
  }

  /** Trigger the nearby interaction (talk / battle). Safe to call from a click or key. */
  interact() {
    if (!this.active || this.inputBlocked()) { this.input.clear(); return; }
    if (this.nearNpc) {
      this.active = false;
      this.onInteract?.(this.nearNpc);
    } else if (this.nearDoor) {
      this.active = false;
      this.onEnterBuilding?.(this.nearDoor);
    }
  }

  /** Contextual action hint for the HUD, or null when there's nothing to interact with. */
  hint(): string | null {
    if (!this.active || this.inputBlocked()) return null;
    // Touch players have an Interact button, not an E key.
    const act = matchMedia("(pointer: coarse)").matches ? "Tap Interact" : "Press E";
    if (this.nearNpc) {
      return this.nearNpc.challenge
        ? `⚔ ${act} to battle ${this.nearNpc.name}`
        : `${act} to talk to ${this.nearNpc.name}`;
    }
    if (this.nearDoor) return `🚪 ${act} to enter ${this.nearDoor.name}`;
    return null;
  }

  setPos(x: number, z: number) {
    this.player.position.x = x;
    this.player.position.z = z;
  }

  onResize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
