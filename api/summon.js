// Serverless proxy for the Critter Vale "Summon Lab".
// Holds SPIRAL_API_KEY server-side so the browser never sees it. Image generation
// takes far longer than a serverless request may run, so this is a small state
// machine the client orchestrates by polling (start -> poll -> bg-remove -> poll).
//
// Requests (same origin):
//   POST { op:"gen", description, element }  -> { runId }        (starts image gen)
//   GET  ?runId=<id>                         -> { status, result }  (poll a run this endpoint started)
//   POST { op:"bg", runId }                  -> { runId }        (bg removal on that gen's image)
//
// status is "pending" | "done" | "failed"; result is the Spiral output URL array.

import { GuardUnavailableError, RUN_ID, sameOrigin, selectGuard } from "./_guard.js";

const BASE = "https://api.spiral.ai";
const PENDING = new Set(["queued", "running"]);
// Image gen via fal's hosted GPT Image 2.5 Flare: same inputs as gpt-image-2 (retired
// 2027-02-10), about $0.069 per square HD image at high quality instead of $0.274, and ~35s
// instead of ~140s. Background removal via wavespeed (flat $0.0052/run, cheaper than fal BEN v2
// at $0.0325/MP, takes an image URL and returns a cutout).
const GEN = { provider: "fal", model: "openai/gpt-image-2.5/flare/text-to-image" };
const BG = { provider: "wavespeed", model: "wavespeed-ai/image-background-remover" };
const ELEMENTS = new Set(["Ember", "Aqua", "Leaf"]);

const STYLE =
  "original creature-collector monster mascot, chibi proportions, single full-body character centered, " +
  "expressive friendly eyes, painterly HD-2D video game sprite, vibrant saturated colors, soft rim light, " +
  "clean flat solid light-gray studio background, no text, no words, no border, no shadow on ground";

// Paid runs are guarded by a per-IP throttle and daily quota, a daily budget and a same-origin
// check. Polling and background removal only work on runs this endpoint started. See ./_guard.js.
// With Upstash credentials in env the limits are shared across instances; otherwise per instance.
let guardPromise;
const getGuard = () =>
  (guardPromise ??= selectGuard(process.env, {
    perMinute: 6,
    envName: process.env.VERCEL_ENV || "dev",
    dailyCap: Number(process.env.SUMMON_DAILY_CAP) || 50,
  }));

const SPIRAL_TIMEOUT_MS = 15_000;
const RESTING_TODAY = "The Wellspring is resting for today. Try again tomorrow.";
const IP_QUOTA_SPENT = "You have used all of today's summons. Try again tomorrow.";

/** One structured line per refusal or failure. Never pass the key, prompt text or an IP. */
function log(level, { op, status, reason, errorName }) {
  console[level](JSON.stringify({ op, status, reason, errorName }));
}

/** Logs and sends a refusal. */
function refuse(res, op, status, reason, error) {
  log("warn", { op, status, reason });
  res.status(status).json({ error });
}

/** Takes this IP's quota and then the shared budget; sends the refusal and returns false if either is spent. */
async function reservePaidRun(guard, ip, op, res) {
  // Quota first, so an IP that is over its quota cannot drain the shared budget.
  if (!(await guard.takeIpQuota(ip))) {
    refuse(res, op, 429, "ip_quota", IP_QUOTA_SPENT);
    return false;
  }
  if (!(await guard.takeBudget())) {
    refuse(res, op, 503, "daily_budget", RESTING_TODAY);
    return false;
  }
  return true;
}

const clientIp = (req) => (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() || "anon";

function spiralHeaders(key, extra = {}) {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extra };
}

async function getRun(key, runId) {
  const r = await fetch(`${BASE}/v1/runs/${encodeURIComponent(runId)}?wait_seconds=0`, {
    headers: spiralHeaders(key),
    signal: AbortSignal.timeout(SPIRAL_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`getRun ${r.status}`);
  return r.json();
}

/** First image URL of a run's output, or undefined. */
function firstImageUrl(run) {
  return run.output?.items?.find((it) => it?.type === "image" && typeof it.url === "string")?.url;
}

async function startRun(key, { provider, model }, input) {
  const res = await fetch(`${BASE}/v1/runs`, {
    method: "POST",
    headers: spiralHeaders(key, { "Idempotency-Key": crypto.randomUUID() }),
    body: JSON.stringify({ provider, model, input }),
    signal: AbortSignal.timeout(SPIRAL_TIMEOUT_MS),
  });
  if (res.status !== 200 && res.status !== 202) throw new Error(`run start ${res.status}`);
  const { id } = await res.json();
  if (!id) throw new Error("no run id");
  return id;
}

export default async function handler(req, res) {
  const key = process.env.SPIRAL_API_KEY;
  if (!key) {
    res.status(500).json({ error: "Summoning is not configured on this deploy." });
    return;
  }

  let op; // for the log line; only ever one of our own labels
  try {
    if (req.method === "GET") {
      op = "poll";
      const runId = req.query.runId;
      // Strict allowlist: runIds are UUIDs. Reject anything else so a crafted
      // value can't path-traverse to other authenticated Spiral endpoints via our key.
      if (typeof runId !== "string" || !RUN_ID.test(runId)) {
        res.status(400).json({ error: "bad runId" });
        return;
      }
      const guard = await getGuard();
      if (await guard.pollThrottled(clientIp(req))) {
        refuse(res, op, 429, "poll_throttle", "Slow down a moment, then try summoning again.");
        return;
      }
      if (!(await guard.runKind(runId))) {
        res.status(400).json({ error: "bad runId" });
        return;
      }
      const run = await getRun(key, runId);
      if (PENDING.has(run.status)) {
        res.status(200).json({ status: "pending" });
      } else if (run.status !== "completed" || run.error) {
        res.status(200).json({ status: "failed" });
      } else {
        const url = firstImageUrl(run);
        res.status(200).json(url ? { status: "done", result: [url] } : { status: "failed" });
      }
      return;
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      op = body.op === "gen" || body.op === "bg" ? body.op : "unknown";
      if (!sameOrigin(req.headers)) {
        res.status(403).json({ error: "forbidden" });
        return;
      }
      const guard = await getGuard();
      const ip = clientIp(req);
      if (await guard.throttled(ip)) {
        refuse(res, op, 429, "throttle", "Slow down a moment, then try summoning again.");
        return;
      }

      if (body.op === "gen") {
        const description = String(body.description ?? "").trim();
        const element = String(body.element ?? "");
        if (description.length < 3 || description.length > 200) {
          res.status(400).json({ error: "Describe your critter in 3 to 200 characters." });
          return;
        }
        if (!ELEMENTS.has(element)) {
          res.status(400).json({ error: "Pick an element: Ember, Aqua, or Leaf." });
          return;
        }
        if (!(await reservePaidRun(guard, ip, op, res))) return;
        const flavor = element === "Ember" ? "fiery" : element === "Aqua" ? "aquatic" : "leafy plant";
        const prompt = `a ${flavor} creature: ${description}. ${STYLE}`;
        const runId = await startRun(key, GEN, {
          prompt,
          image_size: "square_hd",
          output_format: "png",
          num_images: 1,
        });
        await guard.recordRun(runId, "gen");
        res.status(200).json({ runId });
        return;
      }

      if (body.op === "bg") {
        // Take the image from our own finished gen run instead of a client-supplied URL, so
        // this cannot be used as a free background remover for arbitrary images.
        const genRunId = body.runId;
        if (typeof genRunId !== "string" || !RUN_ID.test(genRunId) || (await guard.runKind(genRunId)) !== "gen") {
          res.status(400).json({ error: "bad runId" });
          return;
        }
        const gen = await getRun(key, genRunId);
        const imageUrl = firstImageUrl(gen);
        if (gen.status !== "completed" || typeof imageUrl !== "string") {
          res.status(409).json({ error: "That summon has no finished image yet." });
          return;
        }
        if (!(await guard.claimGenRun(genRunId))) {
          res.status(409).json({ error: "That image was already cleaned up." });
          return;
        }
        // A refusal must not burn the one-time claim.
        if (!(await reservePaidRun(guard, ip, op, res))) {
          await guard.releaseGenRun(genRunId);
          return;
        }
        const runId = await startRun(key, BG, { image: imageUrl });
        await guard.recordRun(runId, "bg");
        res.status(200).json({ runId });
        return;
      }

      res.status(400).json({ error: "unknown op" });
      return;
    }

    res.status(405).json({ error: "method not allowed" });
  } catch (err) {
    const unavailable = err instanceof GuardUnavailableError;
    // Only our own upstream messages are logged: others (e.g. JSON parse errors) can quote the request.
    const known = /^(getRun|run start) \d+$|^no run id$/.test(err?.message);
    log("error", {
      op,
      status: unavailable ? 503 : 502,
      reason: unavailable ? "guard_unavailable" : known ? err.message : "exception",
      errorName: err?.name,
    });
    if (unavailable) {
      guardPromise = undefined; // retry setup on the next request
      res.status(503).json({ error: "The Wellspring is resting. Try again in a moment." });
      return;
    }
    res.status(502).json({ error: "The summoning failed. Try again." });
  }
}
