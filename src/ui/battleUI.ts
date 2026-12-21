// DOM battle screen. Player party vs a foe side that may also be a party (trainer battles).
// Wild battles: foe is one dreamling; Befriend (the hum) and Run allowed.
// Trainer battles: foe is a party, no Befriend/Run, foe swaps in the next dreamling on faint.
// Nightmare battles (Keepers, the Waking Dreamer) are trainer battles framed as calming.
import type { Critter, Move } from "../game/battle";
import {
  moveDamage,
  movesFor,
  elementMultiplier,
  checkEvolution,
} from "../game/battle";
import {
  befriendChance,
  calmSucceeds,
  elementLabel,
  foeIntent,
  humAccuracy,
  phaseBoost,
  skyPhase,
  steadyHeal,
  trustAfter,
  ELEMENT_COLOR,
  MAX_TRUST,
  NIGHTMARE_FLOOR,
  STEADY_HUM,
  STIR_FRACTION,
} from "../game/dream";
import { playHum } from "./humGame";
import { spriteUrl } from "../game/customSpecies";
import { switchOptions, reviveOptions, faintFoe, awardBattleXp } from "../game/battleFlow";
import { ITEMS, consume, bagCount } from "../game/items";
import type { Bag, ItemId } from "../game/items";
import { quirkDef } from "../game/traits";
import { sfx, hitSfxFor, setMusicContext } from "../audio";

export type BattleOutcome = "caught" | "won" | "lost" | "ran";

export interface BattleOpts {
  trainerName?: string; // presence = trainer battle (foe party, no befriend/run)
  nightmare?: boolean; // the foe's dreamlings are Nightmares: they are calmed, not defeated
  bag?: Bag; // shared inventory; battle consumes items from it
  restrict?: { noSwitch?: boolean; noItems?: boolean }; // Warden trial constraints (enforced)
}

const MAX_TEAM = 6;

/** Spark burst when a dreamling joins you. Skipped when the user prefers reduced motion. */
function catchConfetti() {
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  const colors = [ELEMENT_COLOR.Ember, ELEMENT_COLOR.Leaf, ELEMENT_COLOR.Aqua, "#fff4d6"];
  for (let i = 0; i < 28; i++) {
    const spark = document.createElement("i");
    const ang = Math.random() * Math.PI * 2;
    const dist = 120 + Math.random() * 180;
    spark.style.setProperty("--tx", `${(Math.cos(ang) * dist).toFixed(0)}px`);
    spark.style.setProperty("--ty", `${(Math.sin(ang) * dist).toFixed(0)}px`);
    spark.style.setProperty("--r", `${(Math.random() * 720 - 360).toFixed(0)}deg`);
    spark.style.setProperty("--p", colors[i % colors.length]);
    spark.style.setProperty("--d", `${(Math.random() * 0.12).toFixed(2)}s`);
    layer.appendChild(spark);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1300);
}

export function runBattle(
  party: Critter[],
  foes: Critter[],
  onEnd: (outcome: BattleOutcome, caught: Critter | null) => void,
  opts: BattleOpts = {}
) {
  const isTrainer = !!opts.trainerName;
  const nightmare = !!opts.nightmare;
  let sky = skyPhase(); // re-read every turn: the sky keeps turning while you battle
  let trust = 0; // earned by hums that did not land; resets when a new foe steps in
  let drowsy = false; // a Nightmare at its floor waits to be calmed with a hum
  let guard = 1; // Steady Hum halves the next hit
  setMusicContext("battle");
  const bag: Bag = opts.bag ?? {};
  const restrict = opts.restrict ?? {};
  let active = party.find((m) => m.hp > 0) ?? party[0];
  let foe = foes.find((m) => m.hp > 0) ?? foes[0];

  const foeLabel = (m: Critter) =>
    nightmare ? `Nightmare ${m.species.name}` : isTrainer ? `${opts.trainerName}'s ${m.species.name}` : `Wild ${m.species.name}`;

  const root = document.createElement("div");
  root.className = `battle sky-${elementLabel(sky.phase).toLowerCase()}${nightmare ? " is-nightmare" : ""}`;
  root.innerHTML = `
    <div class="battle-heading"><span class="eyebrow">${nightmare ? "NIGHTMARE" : isTrainer ? "SPARRING MATCH" : "DREAM ENCOUNTER"}</span><h2>${nightmare ? `Calm ${opts.trainerName}'s dreamlings` : isTrainer ? `Spar · ${opts.trainerName}` : "A wild dreamling"}</h2><span class="sky-badge"></span></div>
    <div class="arena">
      <div class="foe">
        <div class="nameplate"></div>
        <div class="hpbar" role="meter" aria-label="Opponent HP" aria-valuemin="0"><span id="foeHp"></span></div><div class="hp-number" id="foeHpText"></div>
        <div class="trust" id="trust" hidden><span class="trust-label">Trust</span><span class="trust-bar"><span id="trustFill"></span></span></div>
        <div class="intent" id="intent"></div>
        <div class="mon-wrap"><img class="mon foe-mon" id="foeMon" src="" alt=""></div>
      </div>
      <div class="ally">
        <div class="mon-wrap"><img class="mon ally-mon" id="allyMon" src="" alt=""></div>
        <div class="nameplate"></div>
        <div class="hpbar" role="meter" aria-label="Your dreamling HP" aria-valuemin="0"><span id="allyHp"></span></div><div class="hp-number" id="allyHpText"></div>
      </div>
    </div>
    <div class="log" id="log" role="status" aria-live="polite">${nightmare ? `${opts.trainerName}'s dreamlings have turned to Nightmares!` : isTrainer ? `${opts.trainerName} wants to spar!` : `A wild ${foe.species.name} drifts out of the dream!`}</div>
    <div class="actions">
      <div class="moves" role="group" aria-label="Battle moves">
        <button class="move" data-i="0"></button>
        <button class="move" data-i="1"></button>
        <button class="move support" id="steady">${STEADY_HUM.name}<small>Heal ${Math.round(STEADY_HUM.healFrac * 100)}% · halve next hit</small></button>
      </div>
      <div class="menu" role="group" aria-label="Battle tools">
        <button id="befriend"${isTrainer ? " hidden" : ""}>Befriend</button>
        <button id="calm"${nightmare ? "" : " hidden"} disabled title="Weaken the Nightmare first">Calm</button>
        <button id="bag">Bag</button>
        <button id="switch">Switch</button>
        <button id="run"${isTrainer ? " hidden" : ""}>Run</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  root.querySelector<HTMLButtonElement>(".move")?.focus(); // keyboard players start on the first move
  // The action row opens where the touch D-pad was: a walking tap landing just after an encounter
  // must not press Bag, Befriend or Run. Swallow pointer clicks for a moment (keyboard is unaffected).
  const openedAt = performance.now();
  root.addEventListener(
    "click",
    (e: MouseEvent) => {
      if (e.detail > 0 && performance.now() - openedAt < 400) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );

  const flashEl = document.createElement("div");
  flashEl.className = "flash";
  document.body.appendChild(flashEl);
  setTimeout(() => flashEl.remove(), 550);

  const el = (sel: string) => root.querySelector(sel) as HTMLElement;
  const log = (msg: string) => (el("#log").textContent = msg);
  const drawHp = () => {
    el("#foeHp").style.width = `${Math.max(0, (foe.hp / foe.maxHp) * 100)}%`;
    el("#allyHp").style.width = `${Math.max(0, (active.hp / active.maxHp) * 100)}%`;
    for (const [id, critter] of [["foe", foe], ["ally", active]] as const) {
      el(`#${id}HpText`).textContent = `${Math.max(0, critter.hp)} / ${critter.maxHp} HP`;
      const meter = el(`#${id}Hp`).parentElement!;
      meter.setAttribute("aria-valuemax", String(critter.maxHp));
      meter.setAttribute("aria-valuenow", String(Math.max(0, critter.hp)));
    }
  };

  /** Re-reads the sky; returns true when it turned since the last read. */
  const updateSky = (): boolean => {
    const next = skyPhase();
    const turned = next.phase !== sky.phase;
    sky = next;
    root.classList.remove("sky-dawn", "sky-dusk", "sky-deep");
    root.classList.add(`sky-${elementLabel(sky.phase).toLowerCase()}`);
    const badge = el(".sky-badge");
    badge.textContent = `${elementLabel(sky.phase).toUpperCase()} SKY · ${Math.max(1, Math.ceil(sky.msLeft / 60000))} MIN`;
    badge.title = `${elementLabel(sky.phase)} moves hit 25% harder right now`;
    return turned;
  };

  // The move drawn in the intent line; foeTurn uses exactly this one, even if the sky turned since.
  let shownIntent: ReturnType<typeof foeIntent> | null = null;
  const drawIntent = (): void => {
    if (drowsy) {
      shownIntent = null;
      el("#intent").textContent = `${foe.species.name} is drowsy. Calm it with a hum.`;
      return;
    }
    const m = foeIntent(foe, active, sky.phase);
    shownIntent = m;
    const mult = elementMultiplier(m.element, active.species.element);
    el("#intent").textContent = `Next: ${m.name} (${elementLabel(m.element)}${mult > 1 ? ", strong vs you" : mult < 1 ? ", resisted" : ""})`;
  };

  const drawTrust = (): void => {
    const t = el("#trust");
    t.hidden = isTrainer || trust <= 0;
    el("#trustFill").style.width = `${Math.round((trust / MAX_TRUST) * 100)}%`;
    t.title = `Earlier hums add ${Math.round(trust * 100)}% to your next befriend chance`;
  };

  const drawMoves = (): void => {
    const moves = movesFor(active.species.id);
    drawIntent();
    root.querySelectorAll<HTMLButtonElement>(".move[data-i]").forEach((btn) => {
      const m = moves[Number(btn.dataset.i)];
      const multiplier = elementMultiplier(m.element, foe.species.element);
      const lit = phaseBoost(m.element, sky.phase) > 1 ? " · sky +25%" : "";
      btn.innerHTML = `${m.name}<small>${elementLabel(m.element)} · ${multiplier > 1 ? "Strong matchup" : multiplier < 1 ? "Resisted" : "Neutral matchup"}${lit}</small>`;
    });
  };

  const renderFoe = () => {
    drawMoves();
    (el("#foeMon") as HTMLImageElement).src = spriteUrl(foe.species.id);
    (el("#foeMon") as HTMLImageElement).alt = foe.species.name;
    const fq = quirkDef(foe.quirk);
    el(".foe .nameplate").innerHTML =
      `${foe.species.name} <small>Lv${foe.level}</small> · ${elementLabel(foe.species.element)}${fq.emoji ? ` <span title="${fq.name}: ${fq.desc}">${fq.emoji}</span>` : ""}`;
    drawHp();
  };
  const renderActive = () => {
    (el("#allyMon") as HTMLImageElement).src = spriteUrl(active.species.id);
    (el("#allyMon") as HTMLImageElement).alt = active.species.name;
    const aq = quirkDef(active.quirk);
    el(".ally .nameplate").innerHTML =
      `${active.species.name} <small id="allyLv">Lv${active.level}</small> · ${elementLabel(active.species.element)}${aq.emoji ? ` <span title="${aq.name}: ${aq.desc}">${aq.emoji}</span>` : ""}`;
    drawMoves();
    drawHp();
  };
  updateSky();
  renderFoe();
  renderActive();

  // Warden trial constraints: physically remove the disallowed actions.
  if (restrict.noItems) (el("#bag") as HTMLElement).hidden = true;
  if (restrict.noSwitch) (el("#switch") as HTMLElement).hidden = true;

  const setBusy = (b: boolean) => {
    root.querySelectorAll<HTMLButtonElement>(".actions button").forEach((x) => (x.disabled = b));
    if (!b) {
      const canSwitch = party.filter((m) => m.hp > 0 && m !== active).length > 0;
      (el("#switch") as HTMLButtonElement).disabled = !canSwitch;
      (el("#calm") as HTMLButtonElement).disabled = !drowsy;
      if (updateSky()) {
        log(`The sky turns to ${elementLabel(sky.phase)}. ${elementLabel(sky.phase)} moves now hit 25% harder.`);
        drawMoves();
      }
      // Disabling the buttons during a turn drops keyboard focus to <body>; hand it back to the first move.
      if (!root.contains(document.activeElement)) root.querySelector<HTMLButtonElement>(".move:not(:disabled)")?.focus();
    }
  };

  const flash = (id: string, cls = "hit") => {
    const m = el("#" + id);
    m.classList.remove(cls);
    void m.offsetWidth;
    m.classList.add(cls);
  };
  const shake = () => {
    root.classList.remove("shake");
    void root.offsetWidth;
    root.classList.add("shake");
  };
  const popDamage = (side: "foe" | "ally", dmg: number, mult = 1) => {
    const n = document.createElement("div");
    n.className = mult > 1 ? "dmg strong" : mult < 1 ? "dmg weak" : "dmg";
    n.textContent = "-" + dmg;
    el("." + side).appendChild(n);
    setTimeout(() => n.remove(), 950);
  };
  const strike = (side: "foe" | "ally", monId: string, dmg: number, element: Move["element"], mult = 1) => {
    flash(monId);
    popDamage(side, dmg, mult);
    shake();
    // A burst in the move's sky color; bigger when the matchup is strong.
    const burst = document.createElement("div");
    burst.className = `impact${mult > 1 ? " strong" : ""}`;
    burst.style.setProperty("--c", ELEMENT_COLOR[element]);
    el("." + side + " .mon-wrap").appendChild(burst);
    setTimeout(() => burst.remove(), 600);
    sfx(hitSfxFor(element));
  };
  const effLabel = (mult: number) =>
    mult > 1 ? " It's super effective!" : mult < 1 ? " It's not very effective..." : "";

  // Quirk modifiers (per-individual traits). Pure battle math stays in battle.ts; this
  // is the battle-layer that reads quirks and adjusts the final numbers.
  const adjustDamage = (attacker: Critter, defender: Critter, raw: number, move: Move) => {
    const a = quirkDef(attacker.quirk);
    const d = quirkDef(defender.quirk);
    const boost = phaseBoost(move.element, sky.phase); // a type hits harder under its own sky
    const dmg = Math.max(1, Math.round(raw * boost * a.dealtMult * d.takenMult - d.takenFlat));
    const recoil = d.recoilFrac > 0 ? Math.max(1, Math.round(dmg * d.recoilFrac)) : 0; // thornskin
    return { dmg, recoil };
  };
  const endTurnHeal = (c: Critter) => {
    const q = quirkDef(c.quirk);
    if (q.healFrac > 0 && c.hp > 0 && c.hp < c.maxHp) {
      c.hp = Math.min(c.maxHp, c.hp + Math.max(1, Math.round(c.maxHp * q.healFrac)));
      drawHp();
    }
  };

  const finish = (outcome: BattleOutcome, caught: Critter | null) => {
    setBusy(true);
    const banner = document.createElement("div");
    banner.className = "result " + outcome;
    banner.textContent =
      outcome === "lost"
        ? "Your dreamlings drift to sleep. Your lantern carries you back to Sprout Hollow."
        : outcome === "won"
          ? nightmare
            ? `The Nightmares fade. ${opts.trainerName} wakes!`
            : isTrainer
              ? `You out-sparred ${opts.trainerName}!`
              : "The dreamling drifts away, calm."
          : outcome === "caught"
            ? `${caught?.species.name} hums along and joins you!`
            : "You slip back into the waking world.";
    root.appendChild(banner);
    setTimeout(
      () => {
        root.remove();
        setMusicContext("field");
        onEnd(outcome, caught);
      },
      outcome === "lost" || outcome === "caught" || (outcome === "won" && isTrainer) ? 1600 : 1000
    );
  };

  const REWARD_CARD_MS = 3200;
  // Level-ups and evolutions stack up as cards so a later log line never hides them.
  const rewardCard = (title: string, detail: string, monId: string): void => {
    let stack = root.querySelector<HTMLElement>(".reward-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "reward-stack";
      stack.setAttribute("role", "status");
      root.appendChild(stack);
    }
    const card = document.createElement("div");
    card.className = "reward-card";
    card.innerHTML = `<img alt="" src="${spriteUrl(monId)}"><div><strong></strong><small></small></div>`;
    card.querySelector("strong")!.textContent = title;
    card.querySelector("small")!.textContent = detail;
    stack.appendChild(card);
    // Each card stays long enough to read, then fades so cards never pile up across foes.
    window.setTimeout(() => {
      card.classList.add("leaving");
      window.setTimeout(() => card.remove(), 400);
    }, REWARD_CARD_MS + stack.childElementCount * 600);
  };

  const announceXp = (via: string, levels: number) => {
    if (levels > 0) {
      el("#allyLv").textContent = `Lv${active.level}`;
      flash("allyMon", "levelup");
      sfx("levelup");
      log(`${via} ${active.species.name} grew to Lv${active.level}!`);
      rewardCard(`Lv ${active.level}`, `${active.species.name} grew brighter`, active.species.id);
      const evolvedTo = checkEvolution(active);
      if (evolvedTo) {
        renderActive();
        flash("allyMon", "levelup");
        sfx("levelup");
        log(`What? ${active.species.name} evolved!`);
        rewardCard("Evolved!", `Now ${active.species.name}`, active.species.id);
      }
    } else {
      log(via);
    }
  };

  // player switch menu
  const openSwitchMenu = (forced: boolean) => {
    const menu = document.createElement("div");
    menu.className = "switch-menu";
    const options = switchOptions(party, active);
    menu.innerHTML =
      `<div class="switch-title">${forced ? `${active.species.name} fell asleep! Send out...` : "Choose a dreamling"}</div>` +
      options
        .map(
          ({ index, critter: m }) =>
            `<button data-i="${index}" style="--c:${m.species.color}">
               <img src="${spriteUrl(m.species.id)}" alt="">
               <span>${m.species.name} <small>Lv${m.level}</small></span>
               <span class="sw-hp">${m.hp}/${m.maxHp}</span>
             </button>`
        )
        .join("") +
      (forced ? "" : `<button class="sw-cancel" data-i="">Back</button>`);
    root.appendChild(menu);
    menu.querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = btn.dataset.i;
        menu.remove();
        if (!idx) {
          setBusy(false);
          return;
        }
        active = party[Number(idx)];
        renderActive();
        log(`Go, ${active.species.name}!`);
        if (forced) setBusy(false);
        else setTimeout(foeTurn, 650); // switching costs your turn
      });
    });
  };

  const playerFaint = () => {
    if (party.some((m) => m.hp > 0)) {
      sfx("hit");
      openSwitchMenu(true);
    } else {
      log(`${active.species.name} fell asleep!`);
      finish("lost", null);
    }
  };

  const announceRewards = (via: string, { levels, benchLevels }: ReturnType<typeof awardBattleXp>): void => {
    announceXp(via, levels);
    for (const { critter, levels: gained } of benchLevels) {
      if (gained > 0) {
        log(`${critter.species.name} grew to Lv${critter.level}!`);
        rewardCard(`Lv ${critter.level}`, `${critter.species.name} grew from the bench`, critter.species.id);
        const evolvedTo = checkEvolution(critter);
        if (evolvedTo) {
          log(`What? ${critter.species.name} evolved!`);
          rewardCard("Evolved!", `Now ${critter.species.name}`, critter.species.id);
        }
      }
    }
    drawHp();
  };

  const foeFaint = () => {
    if (nightmare) el("#foeMon").classList.add("calmed"); // its colors return as it settles
    // XP is earned for EVERY foe that faints, not only the last one of a trainer's team.
    const earned = faintFoe(foes, active, foe, party);
    announceRewards(nightmare ? `${foeLabel(foe)} is calmed!` : `${foeLabel(foe)} fainted!`, earned);
    const { next } = earned;
    if (isTrainer && next) {
      setTimeout(() => {
        el("#foeMon").classList.remove("calmed");
        foe = next;
        trust = 0;
        drowsy = false;
        el("#foeMon").classList.remove("drowsy");
        drawTrust();
        renderFoe();
        log(nightmare ? `Another Nightmare stirs: ${foe.species.name}!` : `${opts.trainerName} sent out ${foe.species.name}!`);
        // A double knockout (recoil) leaves our side down too: switch or lose before acting again.
        if (active.hp <= 0) playerFaint();
        else setBusy(false);
      }, 900);
    } else if (!party.some((m) => m.hp > 0)) {
      setTimeout(() => finish("lost", null), 700); // both sides fell and nobody is left standing
    } else {
      setTimeout(() => finish("won", null), 700);
    }
  };

  /** A Nightmare is never knocked out: at its floor it turns drowsy and waits for a calming hum. */
  const holdNightmare = (): void => {
    if (!nightmare || foe.hp > NIGHTMARE_FLOOR) return;
    foe.hp = NIGHTMARE_FLOOR;
    if (!drowsy) {
      drowsy = true;
      el("#foeMon").classList.add("drowsy");
    }
  };

  const foeTurn = () => {
    updateSky();
    const move = shownIntent ?? foeIntent(foe, active, sky.phase); // the move the player was shown
    shownIntent = null;
    const adjusted = adjustDamage(foe, active, moveDamage(foe, active, move), move);
    const dmg = Math.max(1, Math.round(adjusted.dmg * guard));
    const guarded = guard < 1;
    guard = 1;
    const { recoil } = adjusted;
    const mult = elementMultiplier(move.element, active.species.element);
    active.hp = Math.max(0, active.hp - dmg);
    strike("ally", "allyMon", dmg, move.element, mult);
    if (recoil > 0 && foe.hp > 0) foe.hp = Math.max(0, foe.hp - recoil); // thornskin bites back
    holdNightmare();
    if (!drowsy) endTurnHeal(foe);
    drawHp();
    drawIntent();
    if (guarded) log(`${active.species.name} hummed steady and took only ${dmg}.`);
    if (foe.hp <= 0) {
      // Resolve the foe first; foeFaint then handles our own knockout on a double KO.
      log(`${foeLabel(foe)} used ${move.name}, but the thorns lulled it!`);
      setTimeout(foeFaint, 650);
    } else if (active.hp <= 0) {
      log(`${foeLabel(foe)} used ${move.name}!${effLabel(mult)}`);
      setTimeout(playerFaint, 650);
    } else {
      if (!guarded) log(`${foeLabel(foe)} used ${move.name}!${effLabel(mult)} Your move.`);
      setBusy(false);
    }
  };

  const useMove = (move: Move) => {
    setBusy(true);
    const { dmg, recoil } = adjustDamage(active, foe, moveDamage(active, foe, move), move);
    const mult = elementMultiplier(move.element, foe.species.element);
    foe.hp = Math.max(0, foe.hp - dmg);
    strike("foe", "foeMon", dmg, move.element, mult);
    const wasDrowsy = drowsy;
    holdNightmare();
    log(
      drowsy && !wasDrowsy
        ? `${active.species.name} used ${move.name}!${effLabel(mult)} ${foe.species.name} grows drowsy. Calm it with a hum!`
        : `${active.species.name} used ${move.name}!${effLabel(mult)}`
    );
    if (recoil > 0 && active.hp > 0) active.hp = Math.max(0, active.hp - recoil); // foe's thornskin
    endTurnHeal(active);
    drawHp();
    drawIntent();
    if (foe.hp <= 0) setTimeout(foeFaint, 550);
    else if (active.hp <= 0) setTimeout(playerFaint, 650); // died to recoil
    else setTimeout(foeTurn, 700);
  };

  root.querySelectorAll<HTMLButtonElement>(".move[data-i]").forEach((btn) => {
    btn.addEventListener("click", () => useMove(movesFor(active.species.id)[Number(btn.dataset.i)]));
  });

  // Steady Hum: a support move every dreamling knows. Heals a little and softens the next hit.
  el("#steady").addEventListener("click", () => {
    setBusy(true);
    const heal = steadyHeal(active);
    active.hp += heal;
    guard = STEADY_HUM.guard;
    flash("allyMon", "levelup");
    sfx("levelup");
    drawHp();
    log(heal > 0 ? `${active.species.name} hums steady and recovers ${heal} HP.` : `${active.species.name} hums steady and braces.`);
    setTimeout(foeTurn, 700);
  });

  // Calm (Nightmares only): once a Nightmare is drowsy, a clean hum settles it for good.
  el("#calm").addEventListener("click", async () => {
    if (!drowsy) return;
    setBusy(true);
    const grades = await playHum(root, {
      speciesId: foe.species.id,
      level: foe.level,
      sprite: spriteUrl(foe.species.id),
      name: foe.species.name,
      color: foe.species.color,
      widen: 1.25,
      mode: "calm",
    });
    const acc = humAccuracy(grades);
    if (calmSucceeds(acc)) {
      drowsy = false;
      foe.hp = 0;
      el("#foeMon").classList.remove("drowsy");
      drawHp();
      foeFaint();
    } else {
      drowsy = false;
      el("#foeMon").classList.remove("drowsy");
      foe.hp = Math.min(foe.maxHp, NIGHTMARE_FLOOR + Math.round(foe.maxHp * STIR_FRACTION));
      drawHp();
      log(`The hum wavers. ${foe.species.name} stirs back up!`);
      setTimeout(foeTurn, 650);
    }
  });

  el("#switch").addEventListener("click", () => {
    setBusy(true);
    openSwitchMenu(false);
  });

  // Befriend (wild only): ring a chime, hum along, then roll the befriend chance.
  const befriend = async (id: ItemId) => {
    if (party.length >= MAX_TEAM) {
      log("Your lantern can't hold more dreamlings right now (6 max).");
      setBusy(false);
      return;
    }
    if (!consume(bag, id)) {
      setBusy(false);
      return;
    }
    const chime = ITEMS[id];
    const star = chime.power >= 1.8;
    const grades = await playHum(root, {
      speciesId: foe.species.id,
      level: foe.level,
      sprite: spriteUrl(foe.species.id),
      name: foe.species.name,
      color: foe.species.color,
      widen: star ? 1.5 : 1,
    });
    const acc = humAccuracy(grades);
    const chance = befriendChance(foe, chime.power, acc, trust);
    const pct = Math.round(chance * 100);
    const perfect = grades.filter((g) => g === "perfect").length;
    const tune = `${perfect}/${grades.length} perfect`;
    if (Math.random() < chance) {
      el("#foeMon").classList.add("caught");
      sfx("catch");
      catchConfetti();
      setTimeout(() => {
        announceRewards(`${foe.species.name} hums back! (${tune}, ${pct}% chance)`, awardBattleXp(active, foe, party));
        setTimeout(() => finish("caught", foe), 700);
      }, 400);
    } else {
      trust = trustAfter(trust, acc);
      drawTrust();
      log(`${foe.species.name} isn't ready yet (${tune}, ${pct}% chance), but it trusts you more.`);
      setTimeout(foeTurn, 650);
    }
  };

  // use a potion on the active critter (costs a turn)
  const usePotion = (id: ItemId) => {
    if (active.hp >= active.maxHp) {
      log(`${active.species.name} is already at full HP.`);
      setBusy(false);
      return;
    }
    if (!consume(bag, id)) {
      setBusy(false);
      return;
    }
    const heal = Math.min(ITEMS[id].power, active.maxHp - active.hp);
    active.hp = Math.min(active.maxHp, active.hp + heal);
    drawHp();
    log(`${active.species.name} recovered ${heal} HP!`);
    sfx("levelup");
    setTimeout(foeTurn, 650);
  };

  // revive a chosen fainted party member (costs a turn)
  const useRevive = (id: ItemId) => {
    const fainted = reviveOptions(party);
    if (!fainted.length) {
      log("No sleeping dreamling to wake.");
      setBusy(false);
      return;
    }
    const menu = document.createElement("div");
    menu.className = "switch-menu";
    menu.innerHTML =
      `<div class="switch-title">Wake which dreamling?</div>` +
      fainted
        .map(
          ({ index, critter: m }) =>
            `<button data-i="${index}" style="--c:${m.species.color}">
               <img src="${spriteUrl(m.species.id)}" alt="">
               <span>${m.species.name} <small>Lv${m.level}</small></span>
             </button>`
        )
        .join("") +
      `<button class="sw-cancel" data-i="">Back</button>`;
    root.appendChild(menu);
    menu.querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rid = btn.dataset.i;
        menu.remove();
        if (!rid) {
          setBusy(false);
          return;
        }
        const target = party[Number(rid)];
        if (!consume(bag, id)) {
          setBusy(false);
          return;
        }
        target.hp = Math.max(1, Math.round(target.maxHp * ITEMS[id].power));
        log(`${target.species.name} woke up!`);
        sfx("levelup");
        setTimeout(foeTurn, 650);
      });
    });
  };

  const openBagMenu = () => {
    const usable = (Object.keys(bag) as ItemId[]).filter((id) => {
      const n = bag[id] ?? 0;
      if (n <= 0) return false;
      if (ITEMS[id].kind === "ball") return false; // chimes ring from the Befriend button
      return true;
    });
    const menu = document.createElement("div");
    menu.className = "switch-menu bag-menu";
    if (!usable.length) {
      menu.innerHTML =
        `<div class="switch-title">Your bag is empty</div>` +
        `<button class="sw-cancel" data-id="">Back</button>`;
    } else {
      menu.innerHTML =
        `<div class="switch-title">Bag</div>` +
        usable
          .map((id) => {
            const it = ITEMS[id];
            const extra = "";
            return `<button data-id="${id}" style="--c:#39c6ff">
                <span class="bag-emoji">${it.emoji}</span>
                <span>${it.name} <small>x${bag[id]}</small>${extra}</span>
              </button>`;
          })
          .join("") +
        `<button class="sw-cancel" data-id="">Back</button>`;
    }
    root.appendChild(menu);
    menu.querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id as ItemId | "";
        menu.remove();
        if (!id) {
          setBusy(false);
          return;
        }
        const kind = ITEMS[id].kind;
        if (kind === "ball") void befriend(id);
        else if (kind === "heal") usePotion(id);
        else useRevive(id);
      });
    });
  };

  el("#bag").addEventListener("click", () => {
    setBusy(true);
    const nonChimes = (Object.keys(bag) as ItemId[]).filter((id) => (bag[id] ?? 0) > 0 && ITEMS[id].kind !== "ball");
    if (bagCount(bag) === 0 || !nonChimes.length) {
      log("No Dewdrops or Waking Bells. Buy them at the Trading Post.");
      setBusy(false);
      return;
    }
    openBagMenu();
  });

  // The Befriend button lists your chimes with the odds a clean hum would give.
  el("#befriend").addEventListener("click", () => {
    setBusy(true);
    const chimes = (Object.keys(bag) as ItemId[]).filter((id) => (bag[id] ?? 0) > 0 && ITEMS[id].kind === "ball");
    if (!chimes.length) {
      log("You have no chimes. Buy a Hum Chime at the Trading Post.");
      setBusy(false);
      return;
    }
    const menu = document.createElement("div");
    menu.className = "switch-menu bag-menu";
    menu.innerHTML =
      `<div class="switch-title">Ring a chime, then hum along</div>` +
      chimes
        .map((id) => {
          const it = ITEMS[id];
          const best = Math.round(befriendChance(foe, it.power, 1, trust) * 100);
          return `<button data-id="${id}" style="--c:${foe.species.color}">
              <span class="bag-emoji">${it.emoji}</span>
              <span>${it.name} <small>x${bag[id]}</small> <small>up to ${best}%</small></span>
            </button>`;
        })
        .join("") +
      `<button class="sw-cancel" data-id="">Back</button>`;
    root.appendChild(menu);
    menu.querySelector<HTMLButtonElement>("button")?.focus();
    menu.querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.id as ItemId | "";
        menu.remove();
        if (!id) {
          setBusy(false);
          return;
        }
        void befriend(id);
      });
    });
  });

  if (!isTrainer) {
    el("#run").addEventListener("click", () => {
      log("You slip back into the waking world.");
      finish("ran", null);
    });
  }

  setBusy(false);
}
