// The befriend minigame: the dreamling hums a short song, and the player taps as each ring
// closes on it. Scoring lives in game/dream.ts; this file only times taps and draws rings.
import { humPattern, judgeTap } from "../game/dream";
import type { TapGrade } from "../game/dream";
import { humNote } from "../audio";

const LEAD_MS = 1100; // how long a ring takes to close on its beat
const START_DELAY_MS = 900; // a breath before the first ring appears
const GOOD_TAIL_MS = 300; // after this past a beat with no tap, the note counts as a miss

export interface HumOptions {
  speciesId: string;
  level: number;
  sprite: string;
  name: string;
  color: string;
  /** 1.5 for a Star Chime: wider timing windows. */
  widen: number;
  /** "calm" settles a drowsy Nightmare; the default befriends a wild dreamling. */
  mode?: "befriend" | "calm";
}

const TUTORIAL_KEY = "cv-hum-tutorial-seen";
const TUTORIAL_DELAY_MS = 2600; // the first hum waits long enough to read how it works

/** True until the player has finished one hum. Storage can be blocked, so fall back to "seen once per load". */
let seenThisLoad = false;
function needsTutorial(): boolean {
  if (seenThisLoad) return false;
  try {
    return localStorage.getItem(TUTORIAL_KEY) !== "1";
  } catch {
    return true;
  }
}
function markTutorialSeen(): void {
  seenThisLoad = true;
  try {
    localStorage.setItem(TUTORIAL_KEY, "1");
  } catch {
    /* private mode: the in-memory flag covers this load */
  }
}

/** Runs the hum in an overlay and resolves with one grade per note. */
export function playHum(host: HTMLElement, opts: HumOptions): Promise<TapGrade[]> {
  const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const beats = humPattern(opts.speciesId, opts.level);
  const grades: (TapGrade | null)[] = beats.map(() => null);
  const root = 260 + (beats.length * 37 + opts.level * 3) % 140; // each dreamling hums in its own key

  const layer = document.createElement("div");
  layer.className = `hum${reduced ? " hum-reduced" : ""}`;
  layer.style.setProperty("--c", opts.color);
  layer.setAttribute("role", "dialog");
  layer.setAttribute("aria-label", `Hum with ${opts.name}`);
  const tutorial = needsTutorial();
  const calm = opts.mode === "calm";
  layer.innerHTML = `
    <div class="hum-title"><span class="eyebrow">${calm ? "CALM THE NIGHTMARE" : "BEFRIEND"}</span><strong></strong></div>
    ${tutorial ? `<p class="hum-tip">Each ring shrinks onto the dreamling. Tap <b>Hum</b> (or press Space) the moment it lands. Early or late by a little still counts.</p>` : ""}
    <div class="hum-stage">
      <div class="hum-rings" aria-hidden="true"></div>
      <img class="hum-mon" alt="">
      <div class="hum-grade" aria-live="assertive"></div>
    </div>
    <div class="hum-track" aria-hidden="true">${beats.map(() => "<i></i>").join("")}</div>
    <button class="hum-tap" type="button">Hum <small>Space · tap</small></button>`;
  // Names can be player-chosen (summoned dreamlings), so they go in as text, never markup.
  layer.querySelector(".hum-title strong")!.textContent = calm ? `Hum ${opts.name} back to sleep` : `Hum with ${opts.name}`;
  layer.querySelector<HTMLImageElement>(".hum-mon")!.src = opts.sprite;
  host.appendChild(layer);
  const ringsEl = layer.querySelector<HTMLElement>(".hum-rings")!;
  const gradeEl = layer.querySelector<HTMLElement>(".hum-grade")!;
  const dots = [...layer.querySelectorAll<HTMLElement>(".hum-track i")];
  const tapBtn = layer.querySelector<HTMLButtonElement>(".hum-tap")!;
  tapBtn.focus({ preventScroll: true });

  const rings = beats.map(() => {
    const r = document.createElement("i");
    ringsEl.appendChild(r);
    return r;
  });

  return new Promise((resolve) => {
    let t0 = performance.now() + (tutorial ? TUTORIAL_DELAY_MS : START_DELAY_MS) + LEAD_MS;
    // A hidden tab stops animation frames: slide the beat clock past the gap so the
    // player does not come back to every beat already marked a miss.
    let hiddenAt = 0;
    const onVisibility = (): void => {
      if (document.visibilityState === "hidden") hiddenAt = performance.now();
      else if (hiddenAt) {
        t0 += performance.now() - hiddenAt;
        hiddenAt = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const sounded = beats.map(() => false);
    let raf = 0;
    let done = false;

    const show = (i: number, g: TapGrade): void => {
      grades[i] = g;
      dots[i].className = g;
      rings[i].className = `gone ${g}`;
      gradeEl.textContent = g === "perfect" ? "Perfect!" : g === "good" ? "Good" : "Miss";
      gradeEl.className = `hum-grade ${g}`;
      if (g !== "miss") humNote(i, root * 2, true);
    };

    const finish = (): void => {
      if (done) return;
      done = true;
      markTutorialSeen();
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVisibility);
      setTimeout(() => {
        layer.remove();
        resolve(grades.map((g) => g ?? "miss"));
      }, 650);
    };

    const tap = (): void => {
      if (done) return;
      const now = performance.now() - t0;
      // Judge against the nearest note still waiting for a tap.
      let best = -1;
      let bestOff = Infinity;
      beats.forEach((b, i) => {
        if (grades[i]) return;
        const off = now - b;
        if (Math.abs(off) < Math.abs(bestOff)) {
          best = i;
          bestOff = off;
        }
      });
      if (best < 0 || Math.abs(bestOff) > 450 * opts.widen) return; // tap far from any note: ignore
      show(best, judgeTap(bestOff, opts.widen));
      if (grades.every(Boolean)) finish();
    };

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) tap();
      }
    };
    window.addEventListener("keydown", onKey, true);
    tapBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      tap();
    });
    tapBtn.addEventListener("click", (e) => e.preventDefault()); // keyboard handled above; avoid double taps
    layer.querySelector(".hum-stage")!.addEventListener("pointerdown", () => tap());

    const frame = (): void => {
      const now = performance.now() - t0;
      beats.forEach((b, i) => {
        const until = b - now;
        if (!sounded[i] && until <= 0) {
          sounded[i] = true;
          humNote(i, root);
          dots[i].classList.add("on");
        }
        if (grades[i]) return;
        if (until > LEAD_MS) {
          rings[i].style.opacity = "0";
          return;
        }
        const k = Math.max(0, until / LEAD_MS); // 1 when it appears, 0 on the beat
        if (reduced) {
          // No scaling: the ring brightens as its beat nears and flashes on the beat.
          rings[i].style.transform = "translate(-50%, -50%) scale(1)";
          rings[i].style.opacity = String(until <= 60 ? 1 : 0.15 + (1 - k) * 0.5);
        } else {
          rings[i].style.transform = `translate(-50%, -50%) scale(${1 + k * 2.2})`;
          rings[i].style.opacity = String(Math.min(1, (1 - k) * 1.6));
        }
        if (-until > GOOD_TAIL_MS * opts.widen) show(i, "miss");
      });
      if (grades.every(Boolean)) finish();
      else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
}
