// Spend guards for api/summon.js. The underscore keeps Vercel from serving this as a function.
// Two implementations share one async-friendly interface (throttled / pollThrottled /
// takeIpQuota / takeBudget / claimGenRun / releaseGenRun / recordRun / runKind):
//  - createGuard: in-memory, per warm instance. It bounds what one instance can spend, but a cold
//    start or a second instance starts fresh. Used only when no Redis env is configured.
//  - createRedisGuard: Upstash Redis, shared across every instance and cold start.
// selectGuard picks Redis when its env vars are set and memory otherwise; with Redis configured
// a Redis failure fails closed (503), never back to memory.

const WINDOW_MS = 60_000;
const DAY_MS = 86_400_000;

/** Paid runs (gen and bg each count) one IP may start per UTC day. */
export const DAILY_IP_QUOTA = 8;
/** Status polls one IP may make per minute; a single client polls 20 times a minute. */
export const POLLS_PER_MINUTE = 60;

const utcDay = (t) => new Date(t).toISOString().slice(0, 10);

export function createGuard({ perMinute = 6, dailyCap = 50, now = () => Date.now() } = {}) {
  const usedGenRuns = new Set(); // gen runIds already sent to background removal
  const runs = new Map(); // runIds this endpoint started -> "gen" | "bg"
  let day = { start: now(), count: 0 };
  let ipDay = { date: utcDay(now()), counts: new Map() };

  const slidingWindow = (limit) => {
    const hits = new Map(); // ip -> timestamps in the last minute
    return (ip) => {
      const t = now();
      const recent = (hits.get(ip) ?? []).filter((x) => t - x < WINDOW_MS);
      hits.set(ip, recent);
      if (recent.length >= limit) return true;
      recent.push(t);
      return false;
    };
  };

  return {
    /** True when this IP has made too many paid requests in the last minute. */
    throttled: slidingWindow(perMinute),
    /** True when this IP has polled too often in the last minute. */
    pollThrottled: slidingWindow(POLLS_PER_MINUTE),
    /** Reserves one paid run against this IP's quota for the UTC day; false when used up. */
    takeIpQuota(ip) {
      const date = utcDay(now());
      if (date !== ipDay.date) ipDay = { date, counts: new Map() };
      const count = ipDay.counts.get(ip) ?? 0;
      if (count >= DAILY_IP_QUOTA) return false;
      ipDay.counts.set(ip, count + 1);
      return true;
    },
    /** Reserves one paid run against the daily budget; false when the budget is spent. */
    takeBudget() {
      const t = now();
      if (t - day.start >= DAY_MS) day = { start: t, count: 0 };
      if (day.count >= dailyCap) return false;
      day.count += 1;
      return true;
    },
    /** Each generated image may be background-removed once. */
    claimGenRun(runId) {
      if (usedGenRuns.has(runId)) return false;
      usedGenRuns.add(runId);
      return true;
    },
    /** Gives a claim back when the paid run it was for was refused. */
    releaseGenRun(runId) {
      usedGenRuns.delete(runId);
    },
    recordRun(runId, kind) {
      runs.set(runId, kind);
    },
    /**
     * "gen" or "bg" for a run this endpoint started. Memory is per instance, so a poll or bg
     * request that lands on another instance (or after a cold start) would miss a run that was
     * already paid for: an unknown id is treated as a gen run here, as before run records
     * existed. Only the shared Redis guard enforces the run record strictly.
     */
    runKind(runId) {
      return runs.get(runId) ?? "gen";
    },
    kind: "memory",
  };
}

const DAY_SECONDS = 86_400;
const REDIS_TIMEOUT_MS = 1500;

/** Thrown when the shared store is configured but unreachable; the paid route must refuse. */
export class GuardUnavailableError extends Error {
  constructor() {
    super("spend guard unavailable");
    this.name = "GuardUnavailableError";
  }
}

/**
 * Redis-backed guard. `limiter` is an @upstash/ratelimit instance (sliding window per IP) and
 * `redis` an @upstash/redis client. Fails CLOSED: a Redis error throws GuardUnavailableError,
 * because falling back to per-instance memory would silently lift the shared spend cap.
 */
export function createRedisGuard({
  redis,
  limiter,
  pollLimiter,
  envName = "dev",
  dailyCap = 50,
  now = () => Date.now(),
  timeoutMs = REDIS_TIMEOUT_MS,
}) {
  // Every key carries the deploy environment so previews never share production's counters.
  const ns = `${envName}:cv`;
  // Every Redis call is time-bounded: a stalled store must not hang the route or let requests through.
  const bounded = (p) =>
    Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error("redis timeout")), timeoutMs).unref?.())]);
  const closed = async (fn) => {
    try {
      return await fn();
    } catch {
      throw new GuardUnavailableError();
    }
  };
  const limited = (l, ip) =>
    closed(async () => {
      const r = await bounded(l.limit(ip));
      // @upstash/ratelimit resolves {success:true, reason:"timeout"} instead of throwing when
      // Redis stalls; that is a failure here, not an allow.
      if (r.reason === "timeout") throw new Error("ratelimit timeout");
      return !r.success;
    });
  return {
    throttled: (ip) => limited(limiter, ip),
    pollThrottled: (ip) => limited(pollLimiter, ip),
    takeIpQuota: (ip) =>
      closed(async () => {
        const t = now();
        const key = `${ns}:ipquota:${utcDay(t)}:${ip}`;
        const n = await bounded(redis.incr(key));
        // Expires at the end of the UTC day.
        if (n === 1) await bounded(redis.expire(key, Math.ceil((DAY_MS - (t % DAY_MS)) / 1000)));
        return n <= DAILY_IP_QUOTA;
      }),
    takeBudget: () =>
      closed(async () => {
        // One counter per UTC day; the date in the key keeps a missed EXPIRE harmless.
        const key = `${ns}:budget:${utcDay(now())}`;
        const n = await bounded(redis.incr(key));
        if (n === 1) await bounded(redis.expire(key, DAY_SECONDS));
        return n <= dailyCap;
      }),
    claimGenRun: (runId) =>
      closed(async () => (await bounded(redis.set(`${ns}:genrun:${runId}`, 1, { nx: true, ex: DAY_SECONDS }))) === "OK"),
    releaseGenRun: (runId) => closed(async () => void (await bounded(redis.del(`${ns}:genrun:${runId}`)))),
    recordRun: (runId, kind) =>
      closed(async () => void (await bounded(redis.set(`${ns}:run:${runId}`, kind, { ex: DAY_SECONDS })))),
    runKind: (runId) => closed(async () => (await bounded(redis.get(`${ns}:run:${runId}`))) ?? null),
    kind: "redis",
  };
}

/** Upstash credentials from either the Upstash or the Vercel KV env names, or null. */
export function redisEnv(env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

/** True when exactly one of URL/token is set: a misconfigured store, not an absent one. */
export function redisEnvPartial(env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return Boolean(url) !== Boolean(token);
}

/**
 * Chooses the guard for this deploy: memory only when no Redis env is present, otherwise Redis
 * (throwing it also throws when the env is only half set; GuardUnavailableError if it cannot be set up). `loadDeps` is injectable for tests; by default the Upstash
 * packages are imported only when credentials exist.
 */
export async function selectGuard(
  env,
  { perMinute = 6, dailyCap = 50, envName = "dev", loadDeps = defaultLoadDeps, timeoutMs = REDIS_TIMEOUT_MS } = {}
) {
  const creds = redisEnv(env);
  if (!creds) {
    // A half-set config is a deployment mistake; silently using per-instance memory would hide it.
    if (redisEnvPartial(env)) throw new GuardUnavailableError();
    return createGuard({ perMinute, dailyCap });
  }
  try {
    const { Redis, Ratelimit } = await loadDeps();
    const redis = new Redis(creds);
    const window = (limit, prefix) =>
      new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(limit, "60 s"),
        prefix: `${envName}:cv:${prefix}`,
        timeout: timeoutMs, // default is 5s, then it silently ALLOWS the request
      });
    const limiter = window(perMinute, "rl");
    const pollLimiter = window(POLLS_PER_MINUTE, "rlpoll");
    return createRedisGuard({ redis, limiter, pollLimiter, envName, dailyCap, timeoutMs });
  } catch {
    throw new GuardUnavailableError(); // creds are set: never degrade to per-instance memory
  }
}

async function defaultLoadDeps() {
  const [{ Redis }, { Ratelimit }] = await Promise.all([import("@upstash/redis"), import("@upstash/ratelimit")]);
  return { Redis, Ratelimit };
}

/** Browsers always send Origin on POST; require it and only accept our own host. Not proof against curl. */
export function sameOrigin(headers) {
  const origin = headers.origin;
  if (!origin) return false;
  const host = String(headers["x-forwarded-host"] || headers.host || "");
  try {
    return new URL(String(origin)).host === host;
  } catch {
    return false;
  }
}

// Spiral run ids are UUIDs.
export const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
