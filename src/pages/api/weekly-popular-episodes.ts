import type { APIRoute } from "astro";
import { waitUntil } from "@vercel/functions";
import { getPersistentCache, getPersistentCacheSnapshot } from "../../lib/server/persistent-cache";
import { generateWeeklyEpisodes } from "../../lib/server/weekly-episodes-service";
import {
  getIsoWeekKey,
  getLastCompleteUtcWeekRange,
  WEEKLY_EPISODES_CACHE_TTL_SECONDS,
  weeklyEpisodesCacheDimensions,
  weeklyLegacyCacheDimensions,
  type WeeklySelection,
} from "../../lib/server/weekly-episodes";

const CACHE_NAMESPACE = "weekly-popular-episodes";
const FAILURE_COOLDOWN_MS = 15 * 60 * 1000;

// This cooldown is intentionally instance-local: it prevents repeated retries
// in a warm function instance without introducing a database/schema change.
const generationCooldown = new Map<string, number>();

async function readLegacyFallback(lang: "es" | "en", currentWeek: string, previousWeek: string): Promise<WeeklySelection | null> {
  const otherLang = lang === "es" ? "en" : "es";
  const dimensions = [
    ...weeklyLegacyCacheDimensions(currentWeek, lang),
    ...weeklyLegacyCacheDimensions(currentWeek, otherLang),
    ...weeklyLegacyCacheDimensions(previousWeek, lang),
    ...weeklyLegacyCacheDimensions(previousWeek, otherLang),
  ];
  const candidates = await Promise.all(
    dimensions.map((entry) => getPersistentCacheSnapshot<WeeklySelection>(CACHE_NAMESPACE, entry)),
  );
  return candidates
    .filter((value): value is WeeklySelection => Boolean(value?.episodes?.length))
    .sort((a, b) => Date.parse(b.window.from) - Date.parse(a.window.from))[0] ?? null;
}

async function readLatestAvailableFallback(
  lang: "es" | "en",
  currentWeek: string,
  previousWeek: string,
  currentWeekFrom: number,
): Promise<WeeklySelection | null> {
  const [previous, legacy] = await Promise.all([
    getPersistentCacheSnapshot<WeeklySelection>(
      CACHE_NAMESPACE,
      weeklyEpisodesCacheDimensions(previousWeek),
    ),
    readLegacyFallback(lang, currentWeek, previousWeek),
  ]);

  const recent = [previous, legacy]
    .filter((value): value is WeeklySelection => Boolean(value?.episodes?.length))
    .sort((a, b) => Date.parse(b.window.from) - Date.parse(a.window.from))[0];
  if (recent) return recent;

  const secondsPerWeek = 7 * 24 * 60 * 60;
  for (let weeksBack = 2; weeksBack <= 8; weeksBack += 1) {
    const week = getIsoWeekKey(new Date((currentWeekFrom - weeksBack * secondsPerWeek) * 1000));
    const candidate = await getPersistentCacheSnapshot<WeeklySelection>(
      CACHE_NAMESPACE,
      weeklyEpisodesCacheDimensions(week),
    );
    if (candidate?.episodes?.length) return candidate;
  }
  return null;
}

function responseForSelection(
  selection: WeeklySelection,
  cacheStatus: string,
  extra: Record<string, unknown> = {},
): Response {
  return Response.json({ success: true, ...selection, ...extra }, {
    headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": cacheStatus },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const startedAt = Date.now();
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "es";
  const target = getLastCompleteUtcWeekRange(new Date());
  const previousWeek = getIsoWeekKey(new Date((target.from - 7 * 24 * 60 * 60) * 1000));
  const dimensions = weeklyEpisodesCacheDimensions(target.week);
  const cooldownKey = target.week;

  try {
    const current = await getPersistentCacheSnapshot<WeeklySelection>(CACHE_NAMESPACE, dimensions);
    if (new URL(request.url).searchParams.get("status") === "1") {
      if (current?.episodes?.length) return responseForSelection(current, "HIT");
      return Response.json({ success: true, episodes: [], generating: true, requestedWeek: target.week }, {
        status: 202,
        headers: { "Cache-Control": "no-store", "Retry-After": "2", "X-BAKAZZ-Cache": "GENERATING" },
      });
    }
    if (current?.episodes?.length) {
      console.info("[weekly-popular-episodes] Request completed:", {
        status: "HIT",
        week: target.week,
        episodes: current.episodes.length,
        durationMs: Date.now() - startedAt,
      });
      return responseForSelection(current, "HIT");
    }

    const cooldownUntil = generationCooldown.get(cooldownKey) ?? 0;
    if (cooldownUntil > Date.now()) {
      const fallback = await readLatestAvailableFallback(lang, target.week, previousWeek, target.from);
      console.warn("[weekly-popular-episodes] Request completed:", {
        status: "COOLDOWN",
        week: target.week,
        cooldownRemainingMs: cooldownUntil - Date.now(),
        fallbackEpisodes: fallback?.episodes.length ?? 0,
        durationMs: Date.now() - startedAt,
      });
      if (fallback) {
        return responseForSelection(fallback, "STALE-FALLBACK", {
          stale: true,
          requestedWeek: target.week,
        });
      }
      return Response.json({ success: false, episodes: [], generating: false, requestedWeek: target.week }, {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "300", "X-BAKAZZ-Cache": "COOLDOWN" },
      });
    }

    const generationStartedAt = Date.now();
    const generation = getPersistentCache(
      CACHE_NAMESPACE,
      dimensions,
      WEEKLY_EPISODES_CACHE_TTL_SECONDS,
      () => generateWeeklyEpisodes(),
    ).then((result) => {
      generationCooldown.delete(cooldownKey);
      console.info("[weekly-popular-episodes] Background generation completed:", {
        status: "GENERATED",
        week: result.value.week,
        episodes: result.value.episodes.length,
        cache: result.cache,
        writeStatus: result.writeStatus,
        generationDurationMs: Date.now() - generationStartedAt,
        diagnostics: result.value.diagnostics,
      });
      return result;
    }).catch((error) => {
      const lockContention = error instanceof Error && error.message === "CACHE_REFRESH_IN_PROGRESS";
      if (!lockContention) {
        generationCooldown.set(cooldownKey, Date.now() + FAILURE_COOLDOWN_MS);
      }
      const details = {
        status: lockContention ? "LOCK_CONTENTION" : "FAILED",
        week: target.week,
        generationDurationMs: Date.now() - generationStartedAt,
        ...(lockContention ? {} : { cooldownMs: FAILURE_COOLDOWN_MS }),
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      };
      if (lockContention) console.warn("[weekly-popular-episodes] Background generation is owned by another instance:", details);
      else console.error("[weekly-popular-episodes] Background generation failed:", details);
      throw error;
    });

    // Vercel keeps this task alive after the response; visitors never wait for
    // the weekly generation or its distributed-lock polling.
    waitUntil(generation);
    const fallbackPromise = readLatestAvailableFallback(lang, target.week, previousWeek, target.from).catch(() => null);
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const fallback = await Promise.race([
      fallbackPromise,
      new Promise<null>((resolve) => {
        fallbackTimer = setTimeout(() => resolve(null), 300);
      }),
    ]);
    if (fallbackTimer) clearTimeout(fallbackTimer);

    console.info("[weekly-popular-episodes] Request completed:", {
      status: fallback ? "GENERATION_SCHEDULED_WITH_FALLBACK" : "GENERATION_SCHEDULED",
      week: target.week,
      fallbackEpisodes: fallback?.episodes.length ?? 0,
      durationMs: Date.now() - startedAt,
    });
    if (fallback) {
      return responseForSelection(fallback, "STALE-FALLBACK", {
        stale: true,
        requestedWeek: target.week,
        generating: true,
      });
    }
    return Response.json({
      success: true,
      episodes: [],
      generating: true,
      requestedWeek: target.week,
    }, {
      headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": "GENERATING" },
    });
  } catch (error) {
    const fallback = await readLatestAvailableFallback(lang, target.week, previousWeek, target.from).catch(() => null);
    console.error("[weekly-popular-episodes] Request completed:", {
      status: "FAILED_WITH_FALLBACK",
      week: target.week,
      fallbackEpisodes: fallback?.episodes.length ?? 0,
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
    });
    if (fallback) {
      return responseForSelection(fallback, "STALE-FALLBACK", {
        stale: true,
        requestedWeek: target.week,
      });
    }
    return Response.json({ success: false, error: "WEEKLY_POPULAR_EPISODES_UNAVAILABLE" }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
};
