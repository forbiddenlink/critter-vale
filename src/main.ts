import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import "./style.css";
import { installOverlayAccessibility } from "./ui/accessibility";
import { spriteUrl } from "./game/customSpecies";
import { Overworld, BLOOM_LAYER, WAYPOINTS } from "./world/overworld";
import { makeDreamPasses } from "./world/dreamPost";
import { linesFor, nextShrine } from "./game/shrines";
import type { Npc } from "./world/overworld";
import { makeCritter, xpToNext } from "./game/battle";
import type { Critter } from "./game/battle";
import { SPECIES, STARTERS } from "./game/critters";
import type { Element } from "./game/critters";
import { elementLabel, skyPhase, ELEMENT_COLOR } from "./game/dream";
import { runBattle } from "./ui/battleUI";
import { openDex } from "./ui/dex";
import { mountTrailMap, beatsOf } from "./ui/trailMap";
import { registerCustom, cacheCustomSprite, pruneCustomSprites, spriteEvents } from "./game/customSpecies";
import type { SpriteReadyDetail } from "./game/customSpecies";
import type { CustomSpecies } from "./game/customSpecies";
import { ITEMS, SHOP_ORDER, starterBag, STARTER_SPRIGS, battleReward, add } from "./game/items";
import type { Bag, ItemId } from "./game/items";
import { sfx, startMusic, toggleMusic, installUiSounds, armMusicOnGesture, musicEnabled } from "./audio";
import { readSave, writeSave, clearSave, backupUnreadableSave, SAVE_KEY } from "./game/save";
import type { SaveData } from "./game/save";
import { quirkDef } from "./game/traits";
import { initSentry } from "./sentry";
import { initAnalytics } from "./analytics";

const app = document.querySelector<HTMLElement>("#app")!;
installOverlayAccessibility();

function createRenderer(): THREE.WebGLRenderer {
  try {
    // No default-framebuffer AA: every frame goes through the composer, so the MSAA target below does the smoothing.
    return new THREE.WebGLRenderer({ antialias: false });
  } catch (err) {
    // No WebGL (disabled, blocklisted GPU, or lost at startup): say so instead of a blank page.
    initSentry();
    app.innerHTML = `<div class="title"><div class="title-inner"><h2>This game needs WebGL</h2><p>Your browser could not start 3D graphics. Turn on hardware acceleration or try another browser, then reload.</p></div></div>`;
    throw err;
  }
}
const pixelRatio = (): number => Math.min(window.devicePixelRatio, matchMedia("(max-width: 760px)").matches ? 1.5 : 2);
const renderer = createRenderer();
renderer.setPixelRatio(pixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.75;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

// Dev-only WebGL frame debugger: add ?spector to the URL while running `pnpm dev`.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("spector")) {
  void import("./dev/spector").then(({ initSpectorDebugger }) => initSpectorDebugger(renderer.domElement));
}

const world = new Overworld(window.innerWidth / window.innerHeight);
world.active = false; // frozen until a starter is chosen
world.inputBlocked = () => !!document.querySelector(".title, .dex, .interior, .summon, .dialog, .faint, .victory, .field-guide, .battle");

// --- selective bloom: only emissive "lantern" heroes on BLOOM_LAYER glow ---
// Everything else is temporarily painted black for the bloom pass, then restored.
const bloomLayer = new THREE.Layers();
bloomLayer.set(BLOOM_LAYER);
const darkMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
const matCache = new Map<string, THREE.Material | THREE.Material[]>();
const spriteVis = new Map<string, boolean>();

function darkenNonBloom(obj: THREE.Object3D) {
  const asMesh = obj as THREE.Mesh;
  const asSprite = obj as THREE.Sprite;
  if (asMesh.isMesh && !bloomLayer.test(obj.layers)) {
    matCache.set(obj.uuid, asMesh.material);
    asMesh.material = darkMat;
  } else if (asSprite.isSprite && !bloomLayer.test(obj.layers)) {
    // sprites can't take the mesh dark material; hide them for the bloom pass
    spriteVis.set(obj.uuid, asSprite.visible);
    asSprite.visible = false;
  }
}
function restoreMaterial(obj: THREE.Object3D) {
  const cached = matCache.get(obj.uuid);
  if (cached) {
    (obj as THREE.Mesh).material = cached;
    matCache.delete(obj.uuid);
  }
  if (spriteVis.has(obj.uuid)) {
    (obj as THREE.Sprite).visible = spriteVis.get(obj.uuid)!;
    spriteVis.delete(obj.uuid);
  }
}

const renderPass = new RenderPass(world.scene, world.camera);

const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(renderPass);
bloomComposer.addPass(
  new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.9, 0.55, 0.0)
);

const mixPass = new ShaderPass(
  new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D baseTexture; uniform sampler2D bloomTexture; varying vec2 vUv;
      void main(){ gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv); }`,
  }),
  "baseTexture"
);
mixPass.needsSwap = true;

// renderer antialias does nothing once post-processing renders to a target, so multisample the scene target instead.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(renderPass);
composer.addPass(mixPass);
// dream look (docs/VISUAL_SPEC.md): miniature focus on the player, then a phase-tinted grade
const dream = makeDreamPasses(window.innerWidth, window.innerHeight);
composer.addPass(dream.tiltH);
composer.addPass(dream.tiltV);
composer.addPass(new OutputPass());
composer.addPass(dream.grade);

function renderScene() {
  world.scene.traverse(darkenNonBloom);
  bloomComposer.render();
  world.scene.traverse(restoreMaterial);
  dream.setTint(world.look.tint);
  composer.render();
}

// --- player state ---
const team: Critter[] = [];
const caught: string[] = [];
const seen = new Set<string>(); // species ids encountered (dex)
const caughtIds = new Set<string>(); // species ids ever owned (dex)
const customOwned: CustomSpecies[] = []; // summoned critters (persisted + re-registered)
let sprigs = 0; // currency
const bag: Bag = {}; // item inventory
const crests = new Set<Element>(); // Warden crests earned (Ember/Aqua/Leaf)
let isChampion = false; // woke Sol, the Waking Dreamer

function syncDex() {
  for (const m of team) {
    seen.add(m.species.id);
    caughtIds.add(m.species.id);
  }
}

const MAX_TEAM = 6;

const hud = document.createElement("div");
hud.className = "hud";
hud.addEventListener("keydown", (event: KeyboardEvent): void => {
  if (event.key.startsWith("Arrow")) event.stopPropagation();
});
hud.addEventListener("click", (event: MouseEvent): void => {
  const shareButton = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>(".party-share") : null;
  if (shareButton) {
    const mate = team[Number(shareButton.dataset.index)];
    if (!mate || shareButton.disabled) return;
    shareButton.disabled = true;
    void import("./ui/critterShare")
      .then(({ shareCritter }) => shareCritter(mate))
      .then((outcome) => {
        if (outcome === "copied") showToast(`Card link for ${mate.species.name} copied.`);
        else if (outcome === "shared") showToast(`${mate.species.name}'s card shared.`);
        else if (outcome === "failed") showToast("Could not share this card.");
      })
      .catch(lazyLoadFailed)
      .finally(() => { shareButton.disabled = false; });
    return;
  }
  const button = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>(".party-lead") : null;
  if (!button || world.inputBlocked()) return;
  const index = Number(button.dataset.index);
  if (!Number.isInteger(index) || index < 0 || index >= team.length || team[index].hp <= 0) return;
  const [partner] = team.splice(index, 1);
  team.unshift(partner);
  drawHud();
  persist();
  showToast(`${partner.species.name} will lead your next battle.`);
  hud.querySelector<HTMLElement>(".hud-party")?.focus({ preventScroll: true });
});
document.body.appendChild(hud);

const mute = document.createElement("button");
mute.className = "mute";
mute.textContent = musicEnabled() ? "Sound on" : "Sound off";
mute.setAttribute("aria-label", `${mute.textContent}: toggle music`);
mute.setAttribute("aria-pressed", String(musicEnabled()));
mute.title = "Toggle music";
mute.addEventListener("click", () => {
  const enabled = toggleMusic();
  mute.textContent = enabled ? "Sound on" : "Sound off";
  mute.setAttribute("aria-label", `${mute.textContent}: toggle music`);
  mute.setAttribute("aria-pressed", String(enabled));
});
document.body.appendChild(mute);
installUiSounds();
function skyText(): string {
  const { phase, msLeft } = skyPhase();
  const min = Math.max(1, Math.ceil(msLeft / 60000));
  return `<i style="--c:${ELEMENT_COLOR[phase]}"></i>${elementLabel(phase)} sky <small>· ${elementLabel(phase)} moves +25% · ${min} min left</small>`;
}
// The sky turns on the wall clock, so refresh its line without redrawing the whole HUD.
setInterval(() => {
  const el = document.querySelector(".hud-sky");
  if (el) el.innerHTML = skyText();
}, 10000);
function drawHud() {
  if (!team.length) return;
  const objective = isChampion ? "Dreamkeeper of the Vale. Keep exploring the dream." : crests.size === 3 ? "Wake Sol, the Waking Dreamer, at the Wellspring." : caughtIds.size < 2 ? "Hum with a wild dreamling in the tall grass." : `Calm the three shrines' Nightmares · ${crests.size} / 3`;
  const leadIndex = team.findIndex((m) => m.hp > 0);
  hud.innerHTML = `<div class="hud-heading"><strong>Critter Vale<span aria-hidden="true">✳</span></strong><span class="hud-location">SPROUT HOLLOW</span></div>
    <div class="hud-resources"><span>${sprigs} <small>Motes</small></span><span>${caughtIds.size} <small>befriended</small></span><span>${crests.size}/3 <small>crests</small></span></div>
    <p class="hud-sky" aria-live="off">${skyText()}</p>
    <div class="hud-party-title">YOUR TEAM <span>${team.length} / ${MAX_TEAM}</span></div>
    <div class="hud-party" role="region" aria-label="Your party" tabindex="0">${team.map((m, index) => `<div class="hud-critter"><img src="${spriteUrl(m.species.id)}" alt="" width="42" height="42"><div><span>${m.species.name}<small>Lv ${m.level}</small></span><div class="hud-hp" role="meter" aria-label="${m.species.name} HP" aria-valuemin="0" aria-valuemax="${m.maxHp}" aria-valuenow="${m.hp}"><i style="width:${Math.max(0, m.hp / m.maxHp * 100)}%"></i></div><p class="party-trait">${elementLabel(m.species.element)} · ${quirkDef(m.quirk).name}</p><p class="party-xp">${m.level >= 100 ? "Max level" : `${m.xp} / ${xpToNext(m.level)} XP to Lv ${m.level + 1}`}</p></div><small>${m.hp}/${m.maxHp}</small><button class="party-lead" data-index="${index}" aria-label="${index === leadIndex ? `${m.species.name} leads your next battle` : `Make ${m.species.name} your lead dreamling`}"${index === leadIndex || m.hp <= 0 ? " disabled" : ""}>${index === leadIndex ? "Leading" : m.hp <= 0 ? "Asleep" : "Lead"}</button><button class="party-share" data-index="${index}" aria-label="Share a card link for ${m.species.name}">Share card</button></div>`).join("")}</div>
    <div class="hud-objective"><span class="eyebrow">NEXT IN YOUR JOURNAL</span><p>${objective}</p></div>
    <details class="hud-notes"><summary>Trail notes &amp; controls</summary><p>Befriended: ${caught.length ? caught.join(", ") : "none yet"}</p><small>WASD / arrows · grass = wild dreamlings · E talk/enter · green pad heals · C = Dreambook</small><p>${(["Ember", "Leaf", "Aqua"] as Element[]).map((c) => `${elementLabel(c)} ${crests.has(c) ? "✓" : "no"}`).join(" · ")}</p></details>`;
}

// Another tab wrote or cleared the save: stop writing from this one so a stale tab never
// overwrites newer progress (or resurrects a save after New game).
let saveOwnedElsewhere = false;
let warnedSaveFailed = false;

function persist() {
  if (!team.length || saveOwnedElsewhere) return;
  const ok = writeSave({
    team: team.map((m) => ({ id: m.species.id, level: m.level, xp: m.xp, hp: m.hp, quirk: m.quirk })),
    caught,
    pos: world.getPos(),
    seen: [...seen],
    caughtIds: [...caughtIds],
    custom: customOwned,
    sprigs,
    bag,
    crests: [...crests],
    champion: isChampion,
    beaten: [...beatenTrainers],
  });
  if (!ok && !warnedSaveFailed) {
    warnedSaveFailed = true;
    showToast("Progress can't be saved in this browser (storage is full or blocked).");
  }
}

world.partyTopLevel = () => team.reduce((top, m) => Math.max(top, m.level), 1);
// A lone starter with no XP has not yet won or befriended anything.
world.gentleWilds = () => team.length === 1 && team[0].xp === 0;
world.onEncounter = ({ speciesId, level }) => {
  sfx("encounter");
  seen.add(speciesId); // dex: encountered
  const wild = makeCritter(speciesId, level);
  runBattle(
    team,
    [wild],
    (outcome, w) => {
      if (outcome === "lost") {
        handleFaint(); // whiteout screen then heal + respawn + persist + resume
        return;
      }
      if (outcome === "won" || outcome === "caught") {
        const reward = battleReward(level, false);
        sprigs += reward;
        showToast(`✨ +${reward} Motes`);
      }
      if (outcome === "caught" && w) {
        if (team.length < MAX_TEAM) team.push(w); // befriended dreamling joins the party
        if (!caught.includes(w.species.name)) caught.push(w.species.name);
        caughtIds.add(w.species.id);
      }
      syncDex(); // picks up evolutions + owned species
      drawHud(); // reflect XP / level-ups + catches
      persist();
      world.resume();
    },
    { bag }
  );
};

// trainer battles
const beatenTrainers = new Set<string>();

/** Nightmare fights are hard: show their levels against your team and let the player choose when. */
function confirmNightmare(npc: Npc) {
  const levels = npc.challenge!.party.map((p) => p.level);
  const lo = Math.min(...levels);
  const hi = Math.max(...levels);
  const best = Math.max(...team.map((m) => m.level));
  const ready = best >= lo;
  const box = document.createElement("div");
  box.className = "dialog confirm-nightmare";
  box.innerHTML = `<div class="dialog-box" role="alertdialog" aria-labelledby="cnTitle">
    <div class="dialog-name" id="cnTitle"></div>
    <p>${npc.challenge!.party.length} Nightmares, Lv${lo === hi ? lo : `${lo}-${hi}`}. Your strongest dreamling is Lv${best}.</p>
    <p class="confirm-hint">${ready ? "You look ready. Weaken each Nightmare, then calm it with a hum." : "Train in the tall grass first, or go now and hum well."}</p>
    <div class="confirm-actions"><button type="button" data-go="1">Help now</button><button type="button" data-go="">Later</button></div>
  </div>`;
  box.querySelector("#cnTitle")!.textContent = `Calm ${npc.name}'s dream?`;
  document.body.appendChild(box);
  // Focus the safe choice: a held Enter/Space from the conversation must not start a hard fight.
  box.querySelector<HTMLButtonElement>('[data-go=""]')!.focus();
  const close = (go: boolean) => {
    box.remove();
    window.removeEventListener("keydown", onKey, true);
    if (go) startTrainer(npc);
    else world.resume();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close(false);
    }
  };
  window.addEventListener("keydown", onKey, true);
  box.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => close(!!b.dataset.go)));
}
function startTrainer(npc: Npc) {
  if (!npc.challenge) return;
  const foeParty = npc.challenge.party.map((p) => makeCritter(p.id, p.level));
  foeParty.forEach((m) => seen.add(m.species.id)); // trainer mons count as seen
  sfx("encounter");
  runBattle(
    team,
    foeParty,
    (outcome) => {
      if (outcome === "lost") {
        handleFaint();
        return;
      }
      let championWin = false;
      if (outcome === "won") {
        beatenTrainers.add(npc.name);
        const reward = npc.challenge!.party.reduce((s, p) => s + battleReward(p.level, true), 0);
        sprigs += reward;
        if (npc.warden) {
          crests.add(npc.warden.crest);
          world.setCalmedShrines(crests, true);
          showToast(`🏅 You earned the ${elementLabel(npc.warden.crest)} Crest! +${reward} Motes`);
        } else if (npc.champion) {
          isChampion = true;
          championWin = true;
        } else {
          showToast(`🏅 ${npc.challenge!.winLine} +${reward} Motes`);
        }
      }
      syncDex();
      drawHud();
      persist();
      if (championWin) showVictory();
      else world.resume();
    },
    { trainerName: npc.name, bag, restrict: npc.warden?.restrict, nightmare: !!(npc.warden || npc.champion) }
  );
}

// NPC dialog
world.onInteract = (npc) => {
  const d = document.createElement("div");
  d.className = "dialog";
  d.setAttribute("role", "dialog");
  d.setAttribute("aria-label", npc.name);
  // Built once: the line is a live region (re-creating it would not announce), and Continue is a
  // real button so screen reader and switch users can advance.
  d.innerHTML = `<div class="dialog-box"><div class="dialog-name"></div><p aria-live="polite"></p><button type="button" class="dialog-cont"></button></div>`;
  d.querySelector(".dialog-name")!.textContent = npc.name;
  const lineEl = d.querySelector("p")!;
  const cont = d.querySelector<HTMLButtonElement>(".dialog-cont")!;
  let i = 0;
  // The Champion is sealed until you hold all three Crests.
  const gated = !!npc.champion && crests.size < 3;
  const lines = gated
    ? ["The path to the Wellspring is sealed by a dream too deep to enter.", "Return when you carry all three Crests: Dawn, Dusk, and Deep."]
    : linesFor(npc, beatenTrainers.has(npc.name));
  const render = () => {
    const how = matchMedia("(pointer: coarse)").matches ? "tap" : "E / space / click";
    lineEl.textContent = lines[i];
    cont.textContent = `Continue → ${how}${i < lines.length - 1 ? "" : " to close"}`;
  };
  const afterDialog = () => {
    if (!gated && npc.challenge && !beatenTrainers.has(npc.name)) {
      if (npc.warden || npc.champion) confirmNightmare(npc);
      else startTrainer(npc);
    } else world.resume();
  };
  const close = (engage = false) => {
    d.remove();
    window.removeEventListener("keydown", onKey);
    if (engage) afterDialog();
    else world.resume();
  };
  const advance = () => {
    i += 1;
    if (i >= lines.length) close(true);
    else render();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat) return; // a held key must not skip through lines (or accept a fight)
    // Lowercase so Shift or Caps Lock still advance: the overworld opens
    // this dialog on either case of E (overworld.ts lowercases the key).
    const k = e.key.toLowerCase();
    if (k === " " || k === "e" || k === "enter") {
      e.preventDefault();
      advance();
    } else if (e.key === "Escape") close();
  };
  d.addEventListener("click", advance);
  window.addEventListener("keydown", onKey);
  render();
  document.body.appendChild(d);
  cont.focus();
};

/** A lazy chunk failed (flaky network, or a redeploy replaced it): say so instead of a dead click. */
function lazyLoadFailed(err: unknown): void {
  console.error("lazy load failed", err);
  showToast("That could not open. Check your connection or reload the page.");
}

function showToast(msg: string) {
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

world.onHeal = () => {
  if (!team.length) return;
  const hurt = team.some((m) => m.hp < m.maxHp);
  team.forEach((m) => (m.hp = m.maxHp));
  if (hurt) {
    showToast("💚 Your dreamlings are rested and bright!");
    sfx("levelup");
    drawHud();
    persist();
  }
};

// --- enterable buildings ---
world.onEnterBuilding = (b) => (b.kind === "post" ? openShop() : showInterior(b));

function openShop() {
  if (document.querySelector(".interior")) return;
  const root = document.createElement("div");
  root.className = "interior interior-post";
  const close = () => {
    root.remove();
    window.removeEventListener("keydown", onKey);
    world.resume();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const render = () => {
    root.innerHTML = `
      <div class="io-panel shop-panel" style="--c:#e0b45b">
        <span class="eyebrow">SPROUT HOLLOW / PROVISIONS</span>
        <div class="io-head"><h2>Trading Post</h2><span class="shop-sprigs">🌱 ${sprigs}</span><button class="io-close" aria-label="Close">✕</button></div>
        <p class="shop-help">Stock up for the trail. Win battles to gather more Motes.</p>
        <div class="shop-list">
          ${SHOP_ORDER.map((id) => {
            const it = ITEMS[id];
            const owned = bag[id] ?? 0;
            const afford = sprigs >= it.price;
            return `<div class="shop-item">
              <span class="shop-emoji">${it.emoji}</span>
              <span class="shop-info"><strong>${it.name}</strong><small>${it.desc}</small></span>
              <span class="shop-owned">x${owned}</span>
              <button class="shop-buy" data-id="${id}" aria-label="Buy ${it.name} for ${it.price} Motes"${afford ? "" : " disabled"}>✨ ${it.price}</button>
            </div>`;
          }).join("")}
        </div>
        <div class="io-actions"><button class="io-btn" data-act="leave">← Leave</button></div>
      </div>`;
    root.querySelector(".io-close")!.addEventListener("click", close);
    root.querySelector('[data-act="leave"]')!.addEventListener("click", close);
    root.querySelectorAll<HTMLButtonElement>(".shop-buy").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id as ItemId;
        if (sprigs < ITEMS[id].price) return;
        sprigs -= ITEMS[id].price;
        add(bag, id);
        persist();
        drawHud();
        sfx("levelup");
        render();
        showToast(`${ITEMS[id].name} added to your bag.`);
        root.querySelector<HTMLButtonElement>(`.shop-buy[data-id="${id}"]:not(:disabled)`)?.focus();
      });
    });
  };
  root.addEventListener("click", (e) => {
    if (e.target === root) close();
  });
  document.body.appendChild(root);
  render();
  window.addEventListener("keydown", onKey);
}

function restAtHome() {
  team.forEach((m) => (m.hp = m.maxHp));
  syncDex();
  drawHud();
  persist();
  showToast("😴 You rested. Your team is fully healed!");
  sfx("levelup");
}

const FUSION_COST = 80; // Sprigs to fuse two critters into a hybrid
const SUMMON_COST = 60; // Sprigs per summon: each one is a real paid image generation

// The labs charge when a generation starts and refund only if it fails.
const wallet = {
  balance: () => sprigs,
  spend(amount: number) {
    if (sprigs < amount) return false;
    sprigs -= amount;
    drawHud();
    persist();
    return true;
  },
  refund(amount: number) {
    sprigs += amount;
    drawHud();
    persist();
  },
};

function onFused(a: Critter, b: Critter, spec: CustomSpecies) {
  registerCustom(spec);
  void cacheCustomSprite(spec); // keep the image bytes: the CDN URL may expire
  customOwned.push(spec);
  const level = Math.max(a.level, b.level);
  for (const parent of [a, b]) {
    const i = team.indexOf(parent);
    if (i >= 0) team.splice(i, 1); // the two parents merge into the hybrid
  }
  team.push(makeCritter(spec.id, level, a.quirk)); // hybrid inherits parent A's quirk
  seen.add(spec.id);
  caughtIds.add(spec.id);
  if (!caught.includes(spec.name)) caught.push(spec.name);
  drawHud();
  persist();
  showToast(`🌀 ${spec.name} was born from the Wellspring!`);
  sfx("summon-shimmer");
}

function onSummoned(spec: CustomSpecies) {
  registerCustom(spec); // add to SPECIES / MOVESETS / sprite registry so the game can use it
  void cacheCustomSprite(spec); // keep the image bytes: the CDN URL may expire
  customOwned.push(spec);
  seen.add(spec.id);
  caughtIds.add(spec.id);
  if (!caught.includes(spec.name)) caught.push(spec.name);
  const joinsParty = team.length < MAX_TEAM;
  if (joinsParty) team.push(makeCritter(spec.id, 7));
  drawHud();
  persist();
  showToast(joinsParty ? `${spec.name} joined your party!` : `${spec.name} was kept in your Dreambook. Your party is full.`);
  sfx("summon-shimmer");
}

function showInterior(b: { name: string; kind: "home" | "lab" | "post"; color: number }) {
  if (document.querySelector(".interior")) return;
  const root = document.createElement("div");
  root.className = `interior interior-${b.kind}`;
  // keepPaused: a lab is about to open from a lazy chunk; the world resumes once it is on screen.
  const close = (keepPaused = false) => {
    root.remove();
    window.removeEventListener("keydown", onKey);
    if (!keepPaused) world.resume();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };

  let body = "";
  let extra = "";
  if (b.kind === "home") {
    body = "Home sweet home. A cozy bed and a warm hearth. Resting here restores your whole team.";
    extra = `<button class="io-btn io-primary" data-act="rest">😴 Rest &amp; Save</button>`;
  } else if (b.kind === "lab") {
    body = "Prof. Hollis's research lab hums with strange energy. Coax a new dreamling out of the Wellspring, or blend two of yours into one dream.";
    extra = `<button class="io-btn io-primary" data-act="summon">✨ Summon a Dreamling</button><button class="io-btn io-primary" data-act="fuse">🌀 Blend Dreamlings</button>`;
  } else {
    body = 'The Trading Post. Racks of berries and gear line the walls. "Nothing new in stock today, Dreamkeeper!"';
  }

  const hex = `#${b.color.toString(16).padStart(6, "0")}`;
  root.innerHTML = `
    <div class="io-panel" style="--c:${hex}">
      <span class="eyebrow">SPROUT HOLLOW / ${b.kind === "home" ? "REST STOP" : "RESEARCH"}</span>
      <div class="io-head"><h2>${b.name}</h2><button class="io-close" aria-label="Close">✕</button></div>
      <p class="io-body">${body}</p>
      <div class="io-actions">${extra}<button class="io-btn" data-act="leave">← Leave</button></div>
    </div>`;
  document.body.appendChild(root);

  root.querySelector(".io-close")!.addEventListener("click", () => close());
  root.addEventListener("click", (e) => {
    if (e.target === root) close();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if (act === "rest") {
        restAtHome();
        close();
      } else if (act === "summon") {
        close(true);
        void import("./ui/summonLab")
          .then(({ openSummonLab }) => openSummonLab(onSummoned, wallet, SUMMON_COST, () => team.length >= MAX_TEAM))
          .catch(lazyLoadFailed)
          .finally(() => world.resume()); // the open lab blocks input itself (inputBlocked)
      } else if (act === "fuse") {
        close(true);
        void import("./ui/fusionLab")
          .then(({ openFusionLab }) => openFusionLab({ party: team, wallet, cost: FUSION_COST, onFused }))
          .catch(lazyLoadFailed)
          .finally(() => world.resume());
      } else {
        close(); // leave
      }
    });
  });
  window.addEventListener("keydown", onKey);
}

// --- whiteout / faint screen (all critters down) ---
function showFaintScreen(onContinue: () => void) {
  const root = document.createElement("div");
  root.className = "faint";
  root.innerHTML = `
    <div class="faint-inner">
      <span class="eyebrow">A MOMENT TO REST</span>
      <h2>Lantern dimmed</h2>
      <p>Every dreamling fell asleep. Your lantern carries you back to Sprout Hollow...</p>
      <button class="faint-btn">Continue</button>
    </div>`;
  document.body.appendChild(root);
  const go = () => {
    root.remove();
    window.removeEventListener("keydown", onKey);
    onContinue();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      go();
    }
  };
  root.querySelector(".faint-btn")!.addEventListener("click", go);
  window.addEventListener("keydown", onKey);
}

// --- victory screen (beat the Champion) ---
function showVictory() {
  const root = document.createElement("div");
  root.className = "victory";
  root.innerHTML = `
    <div class="victory-inner">
      <div class="victory-crown">👑</div>
      <span class="eyebrow">THREE CRESTS. THE DREAM SETTLES.</span>
      <h2>Dreamkeeper of Critter Vale!</h2>
      <p>You calmed every Nightmare and woke Sol from the deepest dream. The Wellspring dreams gently again, and it's yours to explore.</p>
      <button class="victory-btn">Continue</button>
    </div>`;
  document.body.appendChild(root);
  const go = () => {
    root.remove();
    window.removeEventListener("keydown", onKey);
    world.resume();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      go();
    }
  };
  root.querySelector(".victory-btn")!.addEventListener("click", go);
  window.addEventListener("keydown", onKey);
  sfx("levelup");
}

function handleFaint() {
  showFaintScreen(() => {
    team.forEach((m) => (m.hp = m.maxHp));
    world.setPos(-10, 5); // respawn by the home / healing pad
    syncDex();
    drawHud();
    persist();
    world.resume();
  });
}

window.addEventListener("beforeunload", persist);
// Mobile browsers often skip beforeunload; these fire reliably when the tab is backgrounded.
window.addEventListener("pagehide", persist);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") persist();
});
window.addEventListener("storage", (e: StorageEvent) => {
  if (e.key !== SAVE_KEY || saveOwnedElsewhere || !team.length) return;
  saveOwnedElsewhere = true;
  // A toast could expire while this tab is hidden, leaving the player in a tab that silently
  // never saves. Block play until they reload (the .title class blocks world input).
  const lock = document.createElement("div");
  lock.className = "title save-lock";
  lock.setAttribute("role", "alertdialog");
  lock.setAttribute("aria-modal", "true");
  lock.setAttribute("aria-labelledby", "save-lock-h");
  lock.innerHTML = `<div class="title-inner"><h2 id="save-lock-h">This game is open in another tab</h2><p>Progress there replaced this tab's game. Reload to pick up from it.</p><button class="summon-go" type="button">Reload</button></div>`;
  lock.querySelector("button")!.addEventListener("click", () => location.reload());
  document.body.appendChild(lock);
  lock.querySelector<HTMLButtonElement>("button")!.focus();
});

// New Game button (clears save)
const reset = document.createElement("button");
reset.className = "mute reset";
reset.textContent = "New game";
reset.title = "New game (erases progress)";
reset.setAttribute("aria-label", "New game (erases progress)");
reset.addEventListener("click", async () => {
  if (confirm("Start a new game? This erases your saved progress.")) {
    // Empty in-memory state FIRST so the beforeunload persist() no-ops and
    // does not immediately re-write the save we are clearing.
    team.length = 0;
    caught.length = 0;
    clearSave();
    await pruneCustomSprites([]); // drop cached summon images with the save they belonged to
    location.reload();
  }
});
document.body.appendChild(reset);

const dexBtn = document.createElement("button");
dexBtn.className = "mute dexbtn";
dexBtn.textContent = "Dreambook";
dexBtn.title = "Dreambook (C)";
dexBtn.setAttribute("aria-label", "Open Dreambook");
dexBtn.addEventListener("click", () => openDex(seen, caughtIds));
document.body.appendChild(dexBtn);
window.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "c" && team.length && !world.inputBlocked()) {
    openDex(seen, caughtIds);
  }
});

const openGuide = (): void => {
  void import("./ui/fieldGuide").then(({ openFieldGuide }) => openFieldGuide()).catch(lazyLoadFailed);
};
const guideBtn = document.createElement("button");
guideBtn.className = "mute guidebtn";
guideBtn.textContent = "Field guide";
guideBtn.title = "Field guide (H)";
guideBtn.addEventListener("click", openGuide);
const shareBtn = document.createElement("button");
shareBtn.className = "mute sharebtn";
shareBtn.textContent = "Share team";
shareBtn.title = "Share your team as a picture";
shareBtn.addEventListener("click", () => {
  if (!team.length || shareBtn.disabled) return;
  shareBtn.disabled = true;
  void import("./ui/shareCard")
    .then(({ shareTeam }) =>
      shareTeam(team.map((m) => ({ id: m.species.id, name: m.species.name, level: m.level, element: m.species.element })), spriteUrl),
    )
    .then((outcome) => {
      if (outcome === "downloaded") showToast("Team card saved. Summary copied to your clipboard.");
      else if (outcome === "shared") showToast("Team card shared.");
      else if (outcome === "failed") showToast("Could not make the team card.");
    })
    .catch(lazyLoadFailed)
    .finally(() => { shareBtn.disabled = false; });
});
const tools = document.createElement("nav");
tools.className = "game-tools";
tools.setAttribute("aria-label", "Game tools");
tools.append(dexBtn, guideBtn, shareBtn, mute, reset);
document.body.appendChild(tools);
window.addEventListener("keydown", (event: KeyboardEvent): void => {
  if (event.key.toLowerCase() === "h" && team.length && !world.inputBlocked()) openGuide();
});

const touchControls = document.createElement("nav");
touchControls.className = "touch-controls";
touchControls.setAttribute("aria-label", "Movement controls");
touchControls.innerHTML = `<div class="dpad">${[["w", "↑", "Move north"], ["a", "←", "Move west"], ["s", "↓", "Move south"], ["d", "→", "Move east"]].map(([key, symbol, label]) => `<button data-key="${key}" aria-label="${label}">${symbol}</button>`).join("")}</div><button class="touch-interact" aria-label="E Interact with nearby person or building">E<span>Interact</span></button>`;
touchControls.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((button: HTMLButtonElement): void => {
  const key = button.dataset.key!;
  button.addEventListener("pointerdown", (event: PointerEvent): void => {
    event.preventDefault(); button.setPointerCapture(event.pointerId); world.setMovementKey(key, true);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
    button.addEventListener(name, (): void => world.setMovementKey(key, false));
  }
  // Keyboard and switch users: holding Enter or Space on a focused arrow walks, like a held press.
  const isPress = (e: KeyboardEvent): boolean => e.key === "Enter" || e.key === " ";
  button.addEventListener("keydown", (e: KeyboardEvent): void => {
    if (!isPress(e)) return;
    e.preventDefault();
    e.stopPropagation(); // the world's own key handler must not also read Space or Enter
    world.setMovementKey(key, true);
  });
  button.addEventListener("keyup", (e: KeyboardEvent): void => {
    if (isPress(e)) world.setMovementKey(key, false);
  });
});
touchControls.querySelector(".touch-interact")!.addEventListener("click", (): void => world.interact());
document.body.appendChild(touchControls);

function resumeFromSave(s: SaveData) {
  // Re-register summoned critters BEFORE rebuilding the team (team may reference their ids).
  for (const c of s.custom ?? []) {
    registerCustom(c);
    customOwned.push(c);
  }
  for (const c of s.team) {
    const m = makeCritter(c.id, c.level, c.quirk);
    m.xp = c.xp;
    if (typeof c.hp === "number") m.hp = Math.max(0, Math.min(m.maxHp, c.hp));
    team.push(m);
  }
  // Saved mid-whiteout (everyone asleep): finish the respawn the reload interrupted.
  const wokeAtHome = team.every((m) => m.hp <= 0);
  if (wokeAtHome) team.forEach((m) => (m.hp = m.maxHp));
  (s.seen ?? []).forEach((id) => seen.add(id));
  (s.caughtIds ?? []).forEach((id) => caughtIds.add(id));
  sprigs = s.sprigs ?? 0;
  Object.assign(bag, s.bag ?? {});
  (s.crests ?? []).forEach((c) => crests.add(c));
  isChampion = s.champion ?? false;
  (s.beaten ?? []).forEach((n) => beatenTrainers.add(n));
  world.setCalmedShrines(crests);
  syncDex();
  if (wokeAtHome) world.setPos(-10, 5); // the home / healing pad, as in handleFaint
  else world.setPos(s.pos.x, s.pos.z);
  world.resume();
  drawHud();
  armMusicOnGesture();
}

// --- title screen + starter select ---
// Trailhead positions on the 800 x 600 trail sheet (see ui/trailMap.ts and the .cycle SVG below).
const TRAILHEADS: Record<string, { x: number; y: number }> = { Ember: { x: 130, y: 330 }, Leaf: { x: 420, y: 80 }, Aqua: { x: 680, y: 330 } };
const MAP_TOOLS = `<g class="sym" aria-hidden="true"><path d="M140 170 l26 -38 l26 38 z M153 152 l13 -20"/><path d="M310 520 l22 -30 l22 30 z M332 490 v30"/><path d="M500 512 q22 -26 44 0 M496 512 h52"/></g>`;
const KEY_ROWS: [string, string][] = [["ember", "Dawn outshines Dusk"], ["leaf", "Dusk lulls the Deep"], ["aqua", "The Deep swallows the Dawn"]];

function beginWith(id: string, title: HTMLElement) {
  if (team.length) return;
  team.push(makeCritter(id, 6));
  Object.assign(bag, starterBag()); // Prof. Hollis's starting kit
  sprigs = STARTER_SPRIGS;
  syncDex();
  startMusic();
  sfx("levelup");
  title.classList.add("fade");
  setTimeout(() => title.remove(), 500);
  world.resume();
  drawHud();
  persist();
}

function showTitle(notice?: string) {
  const title = document.createElement("div");
  title.className = "title";
  title.innerHTML = `
    <div class="title-inner">
      <div class="title-side">
        <header class="title-masthead"><span class="wordmark" aria-hidden="true">CV</span><span>A DREAMKEEPER'S JOURNAL</span></header>
        <div class="title-intro">
          <span class="eyebrow">TRAIL SHEET 01 &middot; THE VALE</span>
          <h1>Critter Vale</h1>
          <p>The Wellspring dreams, and its dreams walk the Vale. Carry your lantern, hum with the dreamlings you meet, and calm the Nightmares stirring at the shrines.</p>
        </div>
        ${notice ? `<p class="notice" role="alert">${notice}</p>` : ""}
        <span class="title-scroll-note">Scroll to meet all three partners &darr;</span>
        <section class="map-key" aria-label="Map key">
          <h2>Choose your first dreamling</h2>
          <ul>${KEY_ROWS.map(([k, t]) => `<li><i class="swatch ${k}" aria-hidden="true"></i>${t}</li>`).join("")}</ul>
          <p class="hint"><span class="hint-pin">Drag the pin onto a trailhead, or press one, to begin.</span><span class="hint-tap">Press a trailhead to begin.</span></p>
        </section>
      </div>
      <div class="starters">
        <svg class="cycle" viewBox="0 0 800 600" aria-hidden="true" focusable="false">
          <defs><pattern id="contour" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M0 40 q16 -14 32 0 t32 0 M0 8 q16 -14 32 0 t32 0"/></pattern></defs>
          <path class="land" d="M70 250 C60 130 200 70 330 90 C420 40 560 50 640 120 C740 190 760 330 720 400 C690 500 560 540 440 530 C320 560 150 540 90 450 C60 400 80 320 70 250 Z"/>
          <path class="land-hatch" d="M70 250 C60 130 200 70 330 90 C420 40 560 50 640 120 C740 190 760 330 720 400 C690 500 560 540 440 530 C320 560 150 540 90 450 C60 400 80 320 70 250 Z"/>
          <path class="lake" d="M380 505 C420 480 520 480 560 510 C580 545 520 575 450 570 C390 565 350 530 380 505 Z"/>
          <path class="contour" d="M150 250 C150 180 250 140 330 150 C400 110 520 120 580 170 C650 220 660 320 620 360 C590 440 520 470 440 460 C340 480 220 460 170 400 C140 360 150 300 150 250 Z"/>
          ${MAP_TOOLS}
          <g class="arc-ember"><path class="casing" d="M176 292 C200 220 210 140 270 110 S320 78 352 78"/><path class="road" pathLength="1" d="M176 292 C200 220 210 140 270 110 S320 78 352 78"/><polygon class="head" points="366,78 346,67 346,89"/><g class="sign" transform="translate(222 178) rotate(-8)"><path d="M-34 -13 H30 L42 0 L30 13 H-34 Z"/><text x="-2" y="4" text-anchor="middle">BEATS</text></g></g>
          <g class="arc-leaf"><path class="casing" d="M486 82 C560 70 610 120 620 170 S650 220 671 250"/><path class="road" pathLength="1" d="M486 82 C560 70 610 120 620 170 S650 220 671 250"/><polygon class="head" points="674,272 659,248 683,250"/><g class="sign" transform="translate(636 150) rotate(10)"><path d="M-34 -13 H30 L42 0 L30 13 H-34 Z"/><text x="-2" y="4" text-anchor="middle">BEATS</text></g></g>
          <g class="arc-aqua"><path class="casing" d="M618 340 C560 410 470 390 400 410 S280 350 208 338"/><path class="road" pathLength="1" d="M618 340 C560 410 470 390 400 410 S280 350 208 338"/><polygon class="head" points="192,338 212,327 212,349"/><g class="sign" transform="translate(432 404) rotate(-6)"><path d="M-34 -13 H30 L42 0 L30 13 H-34 Z"/><text x="-2" y="4" text-anchor="middle">BEATS</text></g></g>
        </svg>
        ${STARTERS.map((id, index) => {
          const s = SPECIES[id];
          const strength = beatsOf(s.element) ?? "";
          const temperament = s.element === "Ember" ? "Dreams of first light." : s.element === "Aqua" ? "Dreams of the deep." : "Dreams of dusk.";
          const at = TRAILHEADS[s.element];
          return `<button class="starter" data-id="${id}" data-el="${s.element}" data-beats="${elementLabel(s.element)} beats ${strength ? elementLabel(strength as Element) : ""}" data-x="${at.x}" data-y="${at.y}" style="--c:${s.color};--x:${(at.x / 8).toFixed(2)}%;--y:${(at.y / 6).toFixed(2)}%">
            <span class="specimen-art"><img src="/sprites/${id}-title.webp" width="240" height="240" alt="" fetchpriority="high"></span>
            <span class="specimen-plate">
              <span class="specimen-index">PARTNER 0${index + 1}<span class="s-el">${elementLabel(s.element)}</span></span>
              <span class="specimen-copy"><span class="s-name">${s.name}</span><span class="s-description">${temperament}</span></span>
              <span class="starter-facts"><span>Strong against ${strength ? elementLabel(strength as Element) : ""}</span><span>Lv 6</span></span>
              <span class="starter-cta">Begin with ${s.name}<span aria-hidden="true">&rarr;</span></span>
            </span>
          </button>`;
        }).join("")}
        <span class="pin" aria-hidden="true"><svg viewBox="0 0 36 52" width="36" height="52"><ellipse class="pin-shadow" cx="18" cy="49" rx="9" ry="3"/><path d="M18 48 C6 32 3 26 3 18 a15 15 0 0 1 30 0 c0 8 -3 14 -15 30 Z"/><circle cx="18" cy="18" r="6"/></svg></span>
      </div>
      <footer class="title-footer"><p><kbd>WASD</kbd> move <span>&middot;</span> <kbd>E</kbd> interact <span>&middot;</span> Touch controls on mobile</p><small>Progress saves in this browser. No account needed.</small></footer>
    </div>`;
  document.body.appendChild(title);
  // Keyboard players land on the first partner, not the mute button. focusVisible:false keeps the focus ring
  // off until they actually press Tab, so no card shows a frame on load.
  title.querySelector<HTMLButtonElement>(".starter")?.focus({ focusVisible: false } as FocusOptions);
  mountTrailMap(title.querySelector(".starters") as HTMLElement, (id) => beginWith(id, title)); // after focus, so the pin starts at home
}

const UNREADABLE_SAVE = "Your saved game could not be read, so we are starting fresh.";

/** Undo whatever a half-finished resume put in memory, so the title screen starts clean. */
function resetInMemoryState() {
  team.length = 0;
  caught.length = 0;
  seen.clear();
  caughtIds.clear();
  customOwned.length = 0;
  crests.clear();
  world.setCalmedShrines(crests);
  beatenTrainers.clear();
  for (const k of Object.keys(bag)) delete bag[k as ItemId];
  sprigs = 0;
  isChampion = false;
}

// A cache that finishes after the boot timeout must still reach images already on screen.
spriteEvents.addEventListener("sprite-ready", (e) => {
  const { previous, next } = (e as CustomEvent<SpriteReadyDetail>).detail;
  document.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
    if (img.getAttribute("src") === previous) img.src = next;
  });
});

const saved = readSave();
if (saved.status === "ok") {
  // Older saves only hold a remote URL: lazily copy any still-reachable image into IndexedDB.
  // Wait briefly so cached sprites are in place before the first render, but never block boot.
  const hydrating = pruneCustomSprites((saved.data.custom ?? []).map((c) => c.id)).then(() =>
    Promise.all((saved.data.custom ?? []).map(cacheCustomSprite))
  );
  await Promise.race([hydrating, new Promise((r) => setTimeout(r, 1500))]);
  try {
    resumeFromSave(saved.data);
  } catch (err) {
    console.error("resumeFromSave failed", err);
    backupUnreadableSave();
    resetInMemoryState();
    showTitle(UNREADABLE_SAVE);
  }
} else {
  if (saved.status === "corrupt") backupUnreadableSave();
  showTitle(saved.status === "corrupt" ? UNREADABLE_SAVE : undefined);
}


const prompt = document.createElement("button");
prompt.className = "prompt";
prompt.hidden = true;
prompt.addEventListener("click", () => world.interact());
document.body.appendChild(prompt);

// Waypoint: points to the nearest troubled shrine, then to Sol once all three Crests are held.
const waypoint = document.createElement("div");
waypoint.className = "waypoint";
waypoint.hidden = true;
waypoint.setAttribute("aria-hidden", "true");
waypoint.innerHTML = `<span class="waypoint-arrow"></span><span class="waypoint-label"></span>`;
document.body.appendChild(waypoint);
const waypointLabel = waypoint.querySelector<HTMLElement>(".waypoint-label")!;

// Measuring the HUD forces a layout, so do it a few times a second rather than every frame.
let insetCache = { top: 0, bottom: 0 };
let insetAt = -Infinity;
function hudInsets(h: number): { top: number; bottom: number } {
  const now = performance.now();
  if (now - insetAt < 400) return insetCache;
  insetAt = now;
  const insets = { top: 0, bottom: 0 };
  for (const el of document.querySelectorAll<HTMLElement>(".hud, .mute, .touch-controls button")) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    if (r.bottom < h * 0.35) insets.top = Math.max(insets.top, r.bottom);
    else if (r.top > h * 0.65) insets.bottom = Math.max(insets.bottom, h - r.top);
  }
  insetCache = insets;
  return insets;
}

function updateWaypoint(overlayOpen: boolean) {
  const pos = world.getPos();
  const left = WAYPOINTS.filter((w) => (w.id === "Sol" ? crests.size === 3 && !isChampion : !crests.has(w.id)));
  const target = team.length && caughtIds.size >= 2 && !overlayOpen ? nextShrine(pos, left) : null;
  if (!target || Math.hypot(target.x - pos.x, target.z - pos.z) < 7) {
    waypoint.hidden = true;
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  // UI bands to keep clear of: anything sitting in the top or bottom third of the screen.
  const m = world.waypointAt(target.x, target.z, w, h, hudInsets(h));
  waypoint.hidden = false;
  waypoint.classList.toggle("is-edge", !m.onScreen);
  waypoint.classList.toggle("is-right", m.x > w / 2);
  waypoint.style.transform = `translate(${m.x}px, ${m.y}px)`;
  waypoint.style.setProperty("--angle", `${m.angle}rad`);
  waypoint.style.setProperty("--wp", target.id === "Sol" ? "#ffd23a" : ELEMENT_COLOR[target.id]);
  const label = target.id === "Sol" ? "Wellspring" : `${elementLabel(target.id)} Shrine`;
  if (waypointLabel.textContent !== label) waypointLabel.textContent = label;
}

let frozenBehindMenu = false;
let last = performance.now();
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  world.update(dt);
  const hint = world.hint();
  if (hint) {
    prompt.hidden = false;
    prompt.textContent = hint;
    prompt.classList.add("show");
  } else {
    prompt.classList.remove("show");
    prompt.hidden = true;
  }
  const overlayOpen = world.inputBlocked();
  updateWaypoint(overlayOpen);
  // Full-screen blurred menus hide a world that cannot move, so draw it once behind them and then stop.
  const behindMenu = !!document.querySelector(".dex, .interior, .summon");
  if (!document.hidden && !document.querySelector(".title, .battle, .faint, .victory") && !(behindMenu && frozenBehindMenu)) renderScene();
  frozenBehindMenu = behindMenu;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.setTimeout(initSentry, 1500);
// Vercel Web Analytics: page views only, no cookies. Requests go to same-origin /_vercel/insights.
initAnalytics();

window.addEventListener("resize", () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Moving the window to another monitor or zooming changes devicePixelRatio.
  renderer.setPixelRatio(pixelRatio());
  bloomComposer.setPixelRatio(pixelRatio());
  composer.setPixelRatio(pixelRatio());
  renderer.setSize(w, h);
  bloomComposer.setSize(w, h);
  composer.setSize(w, h);
  dream.resize(w, h);
  world.onResize(w / h);
  insetAt = -Infinity;
  frozenBehindMenu = false; // a resize clears the canvas, so redraw the frame behind any open menu
});
