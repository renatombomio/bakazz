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
  return candidates.find((value) => Boolean(value?.episodes?.length)) ?? null;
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

    // Legacy keys are read only as a temporary display fallback. Their original
    // window metadata is returned unchanged; no old ranking is relabelled.
    const fallback = await readLegacyFallback(lang, target.week, previousWeek);
    if (fallback) {
      return Response.json({
        success: true,
        ...fallback,
        stale: true,
        requestedWeek: target.week,
      }, {
        headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": "STALE-LEGACY-FALLBACK" },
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
