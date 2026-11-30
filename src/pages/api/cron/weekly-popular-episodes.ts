import type { APIRoute } from "astro";
import { getPersistentCache, getPersistentCacheSnapshot, refreshPersistentCacheSnapshot } from "../../../lib/server/persistent-cache";
import { generateWeeklyEpisodes } from "../../../lib/server/weekly-episodes-service";
import {
  getLastCompleteUtcWeekRange,
  WEEKLY_EPISODES_CACHE_TTL_SECONDS,
  weeklyEpisodesCacheDimensions,
  type WeeklySelection,
} from "../../../lib/server/weekly-episodes";

export const prerender = false;

/**
 * Daily cache keepalive and Monday prewarm. It refreshes the existing frozen
 * weekly selection without regenerating it; only a missing/expired key triggers
 * the distributed-lock-protected generator. This also works on Hobby schedules,
 * which may execute within the configured hour rather than at its exact minute.
 */
export const GET: APIRoute = async ({ request }) => {
  const cronSecret = import.meta.env.CRON_SECRET;
  if (!cronSecret) {
    console.error("[weekly-popular-episodes-cron] Cron authorization is not configured.");
    return Response.json({ success: false, error: "CRON_CONFIGURATION_MISSING" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const now = new Date();
  const target = getLastCompleteUtcWeekRange(now);
  const dimensions = weeklyEpisodesCacheDimensions(target.week);
  try {
    const refreshed = await refreshPersistentCacheSnapshot(
      "weekly-popular-episodes",
      dimensions,
      WEEKLY_EPISODES_CACHE_TTL_SECONDS,
    );
    if (refreshed) {
      const value = await getPersistentCacheSnapshot<WeeklySelection>("weekly-popular-episodes", dimensions);
      if (value?.episodes?.length) {
        return Response.json({
          success: true,
          week: target.week,
          window: value.window,
          generatedAt: value.generatedAt,
          cache: "REFRESHED",
          diagnostics: value.diagnostics,
          episodes: value.episodes,
        }, { headers: { "Cache-Control": "no-store" } });
      }
    }

    const cached = await getPersistentCache(
      "weekly-popular-episodes",
      dimensions,
      WEEKLY_EPISODES_CACHE_TTL_SECONDS,
      () => generateWeeklyEpisodes(now),
    );
    return Response.json({
      success: true,
      week: target.week,
      window: cached.value.window,
      generatedAt: cached.value.generatedAt,
      cache: cached.cache,
      diagnostics: cached.value.diagnostics,
      episodes: cached.value.episodes,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[weekly-popular-episodes-cron] Prewarm failed:", error);
    return Response.json({ success: false, error: "WEEKLY_GENERATION_FAILED" }, { status: 502 });
  }
};
