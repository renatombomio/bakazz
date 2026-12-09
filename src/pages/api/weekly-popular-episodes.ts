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

  // Search a bounded history of existing weekly keys. Expired entries are not
  // resurrected here; durable retention is a separate storage/migration decision.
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

export const GET: APIRoute = async ({ request }) => {
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "es";
  const target = getLastCompleteUtcWeekRange(new Date());
  const previousWeek = getIsoWeekKey(new Date((target.from - 7 * 24 * 60 * 60) * 1000));
  const dimensions = weeklyEpisodesCacheDimensions(target.week);

  try {
    const current = await getPersistentCacheSnapshot<WeeklySelection>(CACHE_NAMESPACE, dimensions);
    if (current?.episodes?.length) {
      return Response.json({ success: true, ...current }, {
        headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": "HIT" },
      });
    }

    // A cache miss never blocks the visitor. getPersistentCache provides the
    // distributed weekly lock and deduplicates work within this server instance.
    const generation = getPersistentCache(
      CACHE_NAMESPACE,
      dimensions,
      WEEKLY_EPISODES_CACHE_TTL_SECONDS,
      () => generateWeeklyEpisodes(),
    ).then(({ value, cache }) => {
      console.info("[weekly-popular-episodes] Background generation completed:", {
        week: value.week, cache, ...value.diagnostics,
      });
    }).catch((error) => {
      console.error("[weekly-popular-episodes] Background generation failed:", error);
    });
    waitUntil(generation);

    // Keep serving the newest still-available weekly selection while the
    // requested week is generated. The original week/window metadata is kept.
    const fallback = await readLatestAvailableFallback(
      lang,
      target.week,
      previousWeek,
      target.from,
    );
    if (fallback) {
      return Response.json({
        success: true,
        ...fallback,
        stale: true,
        requestedWeek: target.week,
      }, {
        headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": "STALE-FALLBACK" },
      });
    }

    return Response.json({
      success: false,
      episodes: [],
      generating: true,
      requestedWeek: target.week,
    }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "30", "X-BAKAZZ-Cache": "GENERATING" },
    });
  } catch (error) {
    console.error("[weekly-popular-episodes] Cache read failed:", error);
    return Response.json({ success: false, error: "WEEKLY_POPULAR_EPISODES_UNAVAILABLE" }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
};
