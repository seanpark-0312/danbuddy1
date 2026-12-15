import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/** At most `limit` requests per `windowSec` seconds (sliding window). */
export interface Limit {
  limit: number;
  windowSec: number;
}

// Upstash Redis (free tier) keeps one counter shared by every Vercel instance.
// The Vercel Marketplace integration sets KV_REST_API_*; a database made on upstash.com gives UPSTASH_REDIS_REST_*.
const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;

const limiters = new Map<string, Ratelimit>();
function upstash(l: Limit) {
  const id = `${l.limit}/${l.windowSec}`;
  let r = limiters.get(id);
  if (!r) {
    r = new Ratelimit({
      redis: redis!,
      limiter: Ratelimit.slidingWindow(l.limit, `${l.windowSec} s`),
      prefix: "danbuddy:rl",
      ephemeralCache: new Map(), // blocked keys are refused without a Redis call until their window ends
    });
    limiters.set(id, r);
  }
  return r;
}

// Fallback when Upstash is not set up (or not reachable): a counter in this server instance's memory.
// Each Vercel instance counts on its own and a cold start resets it, so it is a loose limit only.
const memory = new Map<string, number[]>();
function inMemory(key: string, l: Limit) {
  const now = Date.now();
  const from = now - l.windowSec * 1000;
  const hits = (memory.get(key) ?? []).filter((t) => t > from);
  const ok = hits.length < l.limit;
  if (ok) hits.push(now);
  memory.set(key, hits);
  if (memory.size > 5000) for (const [k, v] of memory) if (!v.some((t) => t > from)) memory.delete(k);
  return { ok, reset: (hits[0] ?? now) + l.windowSec * 1000 };
}

export async function rateLimit(key: string, l: Limit): Promise<{ ok: boolean; reset: number }> {
  if (redis) {
    try {
      const r = await upstash(l).limit(key);
      return { ok: r.success, reset: r.reset };
    } catch (e) {
      console.error("[ratelimit] upstash failed, using memory", e);
    }
  }
  return inMemory(key, l);
}
