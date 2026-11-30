import type { APIRoute } from "astro";
import { getPersistentCache } from "../../../lib/server/persistent-cache";
import { generateWeeklyEpisodes } from "../../../lib/server/weekly-episodes-service";
import {
  getLastCompleteUtcWeekRange,
  WEEKLY_EPISODES_CACHE_TTL_SECONDS,
  weeklyEpisodesCacheDimensions,
} from "../../../lib/server/weekly-episodes";

export const prerender = false;

/** Optional prewarm. On-demand generation remains the primary recovery path. */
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
  try {
    const cached = await getPersistentCache(
      "weekly-popular-episodes",
      weeklyEpisodesCacheDimensions(target.week),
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
