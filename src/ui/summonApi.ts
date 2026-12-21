// Shared client for the /api/summon proxy. Both the Summon Lab and Wellspring Fusion
// use this: start a gen, poll it, background-remove, poll again, return the final URL.
import type { Element } from "../game/critters";

/** In-game Sprigs, passed in by main.ts so the labs can charge before a paid generation. */
export interface Wallet {
  balance(): number;
  spend(amount: number): boolean;
  refund(amount: number): void;
}

async function startOp(body: Record<string, unknown>): Promise<string> {
  const r = await fetch("/api/summon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // 429 and 503 carry a sentence written for the player (quota spent, resting for today).
    const shown = (r.status === 429 || r.status === 503) && typeof data.error === "string";
    throw shown ? new SummonError(data.error) : new Error(`request failed ${r.status}`);
  }
  return data.runId;
}

/** A failure whose message is written for the player. */
export class SummonError extends Error {}

/** What to show when a summon or fusion fails; the caller has already refunded the Motes. */
export function failureMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message === "timed out") return "That took too long. Your Motes were returned.";
  const reason = err instanceof SummonError ? err.message : fallback;
  return `${reason} Your Motes were returned.`;
}

// About 45 s of consecutive errors (at 3 s per poll) before giving up on a paid run.
const MAX_POLL_FAILURES = 15;

async function poll(runId: string, cancelled: () => boolean, timeoutMs = 180_000): Promise<string[]> {
  const deadline = Date.now() + timeoutMs;
  let failures = 0; // consecutive non-ok responses
  for (;;) {
    if (cancelled()) throw new Error("cancelled");
    const r = await fetch(`/api/summon?runId=${encodeURIComponent(runId)}`);
    if (r.ok) {
      failures = 0;
      const d = await r.json();
      if (d.status === "done") return d.result ?? [];
      if (d.status === "failed") throw new Error("generation failed");
    } else if (r.status !== 429 && ++failures >= MAX_POLL_FAILURES) {
      throw new SummonError("Could not check on your summon.");
    }
    if (Date.now() > deadline) throw new Error("timed out");
    // A 429 is the poll throttle, not a failure: wait it out instead of counting it.
    await new Promise((res) => setTimeout(res, r.status === 429 ? 6000 : 3000));
  }
}

/** Generate a critter image (gen -> poll -> bg-remove -> poll). Returns the final image URL. */
export async function generateCritter(
  description: string,
  element: Element,
  cancelled: () => boolean = () => false
): Promise<string> {
  const genRun = await startOp({ op: "gen", description, element });
  const [raw] = await poll(genRun, cancelled);
  if (!raw) throw new Error("no image");
  // Background removal is a nicety: if the server refuses it (budget, throttle), keep the raw image.
  try {
    const bgRun = await startOp({ op: "bg", runId: genRun });
    const [clean] = await poll(bgRun, cancelled);
    return clean ?? raw;
  } catch (err) {
    if (cancelled()) throw err;
    return raw;
  }
}
