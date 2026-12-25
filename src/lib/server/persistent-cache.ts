import { createClient } from "@supabase/supabase-js";

type CacheStatus = "HIT" | "MISS" | "BYPASS";
type CacheWriteStatus = "STORED" | "FAILED" | "SKIPPED" | "NOT_ATTEMPTED";
type CacheResult<T> = { value: T; cache: CacheStatus; writeStatus: CacheWriteStatus };
type CacheEnvelope<T> = { value: T };
const pending = new Map<string, Promise<CacheResult<unknown>>>();

const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
const supabaseKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
const cacheToken = import.meta.env.ANIME_SEARCH_CACHE_TOKEN;
const client = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-cache-token": cacheToken ?? "", "X-Client-Info": "renanime-discovery-cache" } },
    })
  : null;

async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function read(key: string): Promise<unknown | null> {
  if (!client || !cacheToken) return null;
  const { data, error } = await client.rpc("anime_search_cache_get", { p_cache_key: key });
  if (error) {
    console.warn("[discovery-cache] read failed:", error.message);
    return null;
  }
  if (!data || typeof data !== "object" || !("value" in data)) return null;
  return (data as CacheEnvelope<unknown>).value;
}

async function write(
  key: string,
  namespace: string,
  dimensions: Record<string, unknown>,
  value: unknown,
  ttl: number,
): Promise<CacheWriteStatus> {
  if (!client || !cacheToken) return "SKIPPED";
  const startedAt = Date.now();
  try {
    const { data, error } = await client.rpc("anime_search_cache_put", {
      p_cache_key: key,
      p_query_type: "search",
      p_filters: { namespace, ...dimensions },
      p_payload: { value },
      p_ttl_seconds: ttl,
    });
    const status: CacheWriteStatus = error || data !== true ? "FAILED" : "STORED";
    if (namespace === "weekly-popular-episodes") {
      const details = {
        namespace,
        status,
        durationMs: Date.now() - startedAt,
        error: error?.message ?? (data !== true ? "CACHE_RPC_REJECTED_PAYLOAD" : undefined),
      };
      if (status === "FAILED") console.error("[discovery-cache] weekly cache write failed:", details);
      else console.info("[discovery-cache] weekly cache write completed:", details);
    }
    return status;
  } catch (error) {
    if (namespace === "weekly-popular-episodes") {
      console.error("[discovery-cache] weekly cache write threw:", {
        namespace,
        status: "FAILED",
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
    }
    return "FAILED";
  }
}

async function claim(key: string, owner: string): Promise<boolean> {
  if (!client || !cacheToken) return false;
  const { data, error } = await client.rpc("anime_search_cache_claim", { p_cache_key: key, p_owner: owner });
  if (error) {
    console.warn("[discovery-cache] lock claim failed:", error.message);
    return false;
  }
  return data === true;
}

async function release(key: string, owner: string) {
  if (!client || !cacheToken) return;
  const { error } = await client.rpc("anime_search_cache_release", { p_cache_key: key, p_owner: owner });
  if (error) console.warn("[discovery-cache] lock release failed:", error.message);
}

export async function getPersistentCacheSnapshot<T>(
  namespace: string,
  dimensions: Record<string, unknown>,
): Promise<T | null> {
  if (!client || !cacheToken) return null;
  const key = await digest("discovery:" + JSON.stringify({ namespace, dimensions }));
  return await read(key) as T | null;
}


export async function refreshPersistentCacheSnapshot(
  namespace: string,
  dimensions: Record<string, unknown>,
  ttlSeconds: number,
): Promise<boolean> {
  if (!client || !cacheToken) return false;
  const key = await digest("discovery:" + JSON.stringify({ namespace, dimensions }));
  const value = await read(key);
  if (value === null) return false;
  return (await write(key, namespace, dimensions, value, ttlSeconds)) === "STORED";
}

export async function getPersistentCache<T>(
  namespace: string,
  dimensions: Record<string, unknown>,
  ttlSeconds: number,
  loader: () => Promise<T>,
): Promise<CacheResult<T>> {
  if (!client || !cacheToken) {
    const startedAt = Date.now();
    const value = await loader();
    if (namespace === "weekly-popular-episodes") {
      console.warn("[discovery-cache] weekly cache bypassed:", {
        reason: !client ? "SUPABASE_CLIENT_UNAVAILABLE" : "CACHE_TOKEN_MISSING",
        generationDurationMs: Date.now() - startedAt,
      });
    }
    return { value, cache: "BYPASS", writeStatus: "SKIPPED" };
  }

  const key = await digest("discovery:" + JSON.stringify({ namespace, dimensions }));
  let job = pending.get(key) as Promise<CacheResult<T>> | undefined;
  if (!job) {
    job = (async () => {
      const cached = await read(key);
      if (cached !== null) return { value: cached as T, cache: "HIT" as const, writeStatus: "NOT_ATTEMPTED" as const };

      const owner = crypto.randomUUID();
      let ownsLock = await claim(key, owner);
      const lockWaitStartedAt = Date.now();
      if (!ownsLock) {
        for (let attempt = 0; attempt < 24; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const shared = await read(key);
          if (shared !== null) return { value: shared as T, cache: "HIT" as const, writeStatus: "NOT_ATTEMPTED" as const };
          if (attempt === 12) ownsLock = await claim(key, owner);
          if (ownsLock) break;
        }
      }
      if (!ownsLock && namespace === "weekly-popular-episodes") {
        console.warn("[discovery-cache] weekly generation lock remains held:", {
          namespace,
          waitedMs: Date.now() - lockWaitStartedAt,
          attempts: 24,
          retryClaimAtAttempt: 13,
        });
        throw new Error("CACHE_REFRESH_IN_PROGRESS");
      }

      try {
        const secondHit = await read(key);
        if (secondHit !== null) return { value: secondHit as T, cache: "HIT" as const, writeStatus: "NOT_ATTEMPTED" as const };
        const generationStartedAt = Date.now();
        let value: T;
        try {
          value = await loader();
        } catch (error) {
          if (namespace === "weekly-popular-episodes") {
            const generationDurationMs = Date.now() - generationStartedAt;
            console.error("[discovery-cache] weekly generation failed:", {
              namespace,
              generationDurationMs,
              lockLeaseMs: 25_000,
              lockLeaseExceeded: generationDurationMs >= 25_000,
              error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
            });
          }
          throw error;
        }
        const generationDurationMs = Date.now() - generationStartedAt;
        const emptySeasonalResult = namespace === "season-featured" &&
          value !== null && typeof value === "object" &&
          "anime" in value && Array.isArray((value as { anime?: unknown }).anime) &&
          (value as { anime: unknown[] }).anime.length === 0;
        const writeStatus = emptySeasonalResult
          ? "SKIPPED" as const
          : await write(key, namespace, dimensions, value, ttlSeconds);
        if (emptySeasonalResult) {
          console.warn("[discovery-cache] seasonal cache write skipped:", {
            namespace,
            reason: "EMPTY_SEASONAL_RESULT",
            generationDurationMs,
          });
        }
        if (namespace === "weekly-popular-episodes") {
          const diagnostics = value && typeof value === "object" && "diagnostics" in value
            ? (value as { diagnostics?: unknown }).diagnostics
            : undefined;
          const lockLeaseExceeded = generationDurationMs >= 25_000;
          const details = {
            namespace,
            generationDurationMs,
            lockLeaseMs: 25_000,
            lockLeaseExceeded,
            writeStatus,
            diagnostics,
          };
          if (lockLeaseExceeded) {
            console.warn("[discovery-cache] weekly generation exceeded lock lease:", details);
          } else {
            console.info("[discovery-cache] weekly generation finished:", details);
          }
        }
        // A valid generated selection is useful even when persistence fails.
        // The caller receives the value and can serve it for this request.
        return { value, cache: "MISS" as const, writeStatus };
      } finally {
        if (ownsLock) await release(key, owner);
      }
    })();
    pending.set(key, job);
  }

  try {
    return await job;
  } finally {
    if (pending.get(key) === job) pending.delete(key);
  }
}
