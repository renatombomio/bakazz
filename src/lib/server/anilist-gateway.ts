import { createClient } from "@supabase/supabase-js";

// Global AniList gateway. Goals: never exceed a shared request budget, stop hammering AniList when it is
// failing, and share one upstream request between identical concurrent calls.
// Uses only the existing anime_search_cache_claim/release RPCs: no migration, no new table.
//
//  - Concurrency: SLOTS shared slots (as before).
//  - Pace: fixed windows, so bursts of up to 2x the budget can happen around a window boundary (not a strict rolling limit).
//    A shared budget of PACE_PER_WINDOW requests per WINDOW_MS window (18/min by default, under AniList's
//    degraded 30/min). Every window uses fresh lock keys, so the 25 s lock expiry never leaks budget across windows.
//  - Circuit breaker: after a 429 / repeated 5xx it opens for COOLDOWN (Retry-After aware), shared between
//    instances through a short-lived cache entry and remembered locally as well. While open, calls fail fast (503) so callers can
//    serve cached/stale data instead of queueing.
//  - Background jobs (cron, weekly refresh) may pass maxPaceWaitMs (e.g. 60000) to queue behind user traffic.
//  - Dedup: identical (query, variables) calls in the same instance share one promise.
const ENDPOINT = "https://graphql.anilist.co";
const SLOTS = 4, WAIT = 250, ATTEMPTS = 12;
const WINDOW_MS = 20_000, PACE_PER_WINDOW = 6, MAX_PACE_WAIT_MS = 8_000;
const MIN_COOLDOWN_MS = 25_000, MAX_COOLDOWN_MS = 120_000;

let localInFlight = 0;
let localOpenUntil = 0;
const localPace = new Map<number, number>();
const inFlight = new Map<string, Promise<unknown>>();

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const key = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
const token = import.meta.env.ANIME_SEARCH_CACHE_TOKEN;
const db = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { headers: { "x-cache-token": token ?? "", "X-Client-Info": "renanime-anilist-gateway" } } }) : null;
const shared = !!(db && token);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function hash(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function claim(name: string, owner: string): Promise<boolean> {
  const { data, error } = await db!.rpc("anime_search_cache_claim", { p_cache_key: await hash(name), p_owner: owner });
  if (error) throw new Error("ANILIST_LIMITER_UNAVAILABLE");
  return data === true;
}
async function release(name: string, owner: string) {
  const { error } = await db!.rpc("anime_search_cache_release", { p_cache_key: await hash(name), p_owner: owner });
  if (error) console.warn("[anilist-gateway] release failed", error.message);
}
function unavailable(retry = "30") {
  return Object.assign(new Error("ANILIST_CIRCUIT_OPEN"), { status: 503, retry });
}

// --- circuit breaker ---
// The shared "open" flag is a tiny cache entry holding the reopen deadline (read with anime_search_cache_get,
// written with anime_search_cache_put: both already exist). Reading never takes a lock, so concurrent calls agree.
async function breakerKey() { return hash("anilist-breaker-open"); }
async function assertClosed() {
  const now = Date.now();
  if (localOpenUntil > now) throw unavailable(String(Math.ceil((localOpenUntil - now) / 1000)));
  if (!shared) return;
  const { data, error } = await db!.rpc("anime_search_cache_get", { p_cache_key: await breakerKey() });
  if (error) return; // if the flag cannot be read, fail open: the pacing limiter still protects the budget
  // The RPC only accepts TTL >= 60 s, so the entry can outlive the cooldown: the real deadline lives in the payload.
  const openUntil = Number((data as { value?: { openUntil?: number } } | null)?.value?.openUntil ?? 0);
  if (openUntil > now) {
    localOpenUntil = Math.min(openUntil, now + 10_000); // re-check the shared flag every 10 s instead of on every call
    throw unavailable(String(Math.max(1, Math.ceil((openUntil - now) / 1000))));
  }
}
async function openBreaker(retryAfterSeconds: number) {
  const ms = Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, retryAfterSeconds * 1000 || 0));
  localOpenUntil = Date.now() + ms;
  if (shared) {
    // anime_search_cache_put rejects p_ttl_seconds < 60 (it returns false instead of raising), so never go below it.
    const ttl = Math.max(60, Math.ceil(ms / 1000));
    const { data, error } = await db!.rpc("anime_search_cache_put", { p_cache_key: await breakerKey(), p_query_type: "search", p_filters: { namespace: "anilist-breaker" }, p_payload: { value: { openUntil: Date.now() + ms } }, p_ttl_seconds: ttl });
    if (error || data !== true) console.warn("[anilist-gateway] could not share breaker state:", error?.message ?? "RPC rejected the entry");
  }
  console.warn("[anilist-gateway] circuit opened for", Math.round(ms / 1000), "s");
}

// --- shared pacing ---
async function takePaceToken(maxWaitMs = MAX_PACE_WAIT_MS) {
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const now = Date.now(), window = Math.floor(now / WINDOW_MS);
    let granted = false;
    if (shared) {
      const owner = crypto.randomUUID(), start = Math.floor(Math.random() * PACE_PER_WINDOW);
      for (let n = 0; n < PACE_PER_WINDOW && !granted; n++) granted = await claim(`anilist-pace:${window}:${(start + n) % PACE_PER_WINDOW}`, owner);
    } else {
      const used = localPace.get(window) ?? 0;
      if (used < Math.max(1, Math.floor(PACE_PER_WINDOW / 2))) { localPace.set(window, used + 1); granted = true; }
      for (const w of localPace.keys()) if (w < window - 1) localPace.delete(w);
    }
    if (granted) return;
    const nextWindow = (window + 1) * WINDOW_MS;
    if (nextWindow > deadline) throw Object.assign(new Error("ANILIST_CAPACITY_EXCEEDED"), { status: 503, retry: "5" });
    await sleep(nextWindow - now + 50);
  }
}

// --- concurrency slots ---
async function acquire(): Promise<() => Promise<void>> {
  const owner = crypto.randomUUID();
  if (shared) {
    const names = Array.from({ length: SLOTS }, (_, i) => "anilist-global-slot:" + i);
    for (let n = 0; n < ATTEMPTS; n++) {
      for (const name of names) if (await claim(name, owner)) return async () => { await release(name, owner); };
      if (n < ATTEMPTS - 1) await sleep(WAIT);
    }
    throw Object.assign(new Error("ANILIST_CAPACITY_EXCEEDED"), { status: 503, retry: "2" });
  }
  if (localInFlight >= 2) throw Object.assign(new Error("ANILIST_CAPACITY_EXCEEDED"), { status: 503, retry: "2" });
  localInFlight++;
  return async () => { localInFlight = Math.max(0, localInFlight - 1); };
}

async function run<T>(query: string, variables: Record<string, unknown>, options: { timeoutMs?: number; attempts?: number; maxPaceWaitMs?: number }): Promise<T> {
  await assertClosed();
  const attempts = Math.max(1, Math.min(3, options.attempts ?? 2));
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    await takePaceToken(options.maxPaceWaitMs);                   // every real upstream call spends budget, retries included
    const releaseSlot = await acquire();
    try {
      const response = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(options.timeoutMs ?? 10000) });
      if (response.status === 429) {
        // A 429 means the budget is gone for about a minute: do not retry, open the breaker.
        const retryAfter = Number(response.headers.get("Retry-After"));
        await openBreaker(retryAfter);
        throw Object.assign(new Error("ANILIST_TEMPORARILY_UNAVAILABLE"), { status: 429, retry: String(Math.max(30, retryAfter || 60)) });
      }
      if (response.status >= 500) throw Object.assign(new Error("ANILIST_TEMPORARILY_UNAVAILABLE"), { status: response.status, retry: response.headers.get("Retry-After") ?? "30", transient: true });
      if (!response.ok) throw Object.assign(new Error("ANILIST_HTTP_" + response.status), { status: response.status });
      const payload = await response.json();
      if (payload.errors?.length) throw new Error("ANILIST_GRAPHQL_ERROR");
      if (!payload.data) throw new Error("ANILIST_EMPTY_RESPONSE");
      return payload.data as T;
    } catch (error) {
      last = error;
      const e = error as { status?: number; transient?: boolean; message?: string };
      // Only retry transient server errors / network failures, never 429, 4xx, or GraphQL errors.
      const retryable = e.transient === true || (e.status === undefined && e.message !== "ANILIST_GRAPHQL_ERROR" && e.message !== "ANILIST_EMPTY_RESPONSE" && e.message !== "ANILIST_LIMITER_UNAVAILABLE");
      if (!retryable || i === attempts - 1) {
        if (e.transient) await openBreaker(30);
        throw error;
      }
      await sleep(500 * (i + 1));
    } finally {
      await releaseSlot();
    }
  }
  throw last ?? new Error("ANILIST_UNAVAILABLE");
}

export function requestAniList<T = any>(query: string, variables: Record<string, unknown>, options: { timeoutMs?: number; attempts?: number; maxPaceWaitMs?: number } = {}): Promise<T> {
  const id = query + "\u0000" + JSON.stringify(variables);
  const existing = inFlight.get(id) as Promise<T> | undefined;
  if (existing) return existing;
  const job = run<T>(query, variables, options).finally(() => inFlight.delete(id));
  inFlight.set(id, job);
  return job;
}
