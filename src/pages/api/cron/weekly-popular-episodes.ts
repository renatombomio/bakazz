import type { APIRoute } from "astro";
import { getPersistentCache } from "../../../lib/server/persistent-cache";
import { generateWeeklyEpisodes } from "../../../lib/server/weekly-episodes-service";
import {
  getLastCompleteUtcWeekRange,
  WEEKLY_EPISODES_CACHE_TTL_SECONDS,
  WEEKLY_EPISODES_CRITERION,
} from "../../../lib/server/weekly-episodes";

export const prerender = false;

/**
 * Pre-generates the last fully completed UTC week for both locales.
 * Visitors only read the frozen cache; they never wait for provider pagination.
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
  const results: Array<{
    lang: "es" | "en";
    success: boolean;
    cache: string;
    airingEntries?: number;
    airingPages?: number;
    trendEntries?: number;
    trendPages?: number;
    candidates?: number;
    error?: string;
  }> = [];

  for (const lang of ["es", "en"] as const) {
    try {
      const cached = await getPersistentCache(
        "weekly-popular-episodes",
        { week: target.week, lang, criterion: WEEKLY_EPISODES_CRITERION },
        WEEKLY_EPISODES_CACHE_TTL_SECONDS,
        () => generateWeeklyEpisodes(lang, now),
      );
      results.push({
        lang,
        success: true,
        cache: cached.cache,
        airingEntries: cached.value.diagnostics.airingEntries,
        airingPages: cached.value.diagnostics.airingPages,
        trendEntries: cached.value.diagnostics.trendEntries,
        trendPages: cached.value.diagnostics.trendPages,
        candidates: cached.value.diagnostics.candidates,
      });
    } catch (error) {
      console.error(`[weekly-popular-episodes-cron] Generation failed for ${lang}:`, error);
      results.push({ lang, success: false, cache: "ERROR", error: "WEEKLY_GENERATION_FAILED" });
    }
  }

  const success = results.every((result) => result.success);
  return Response.json({
    success,
    week: target.week,
    window: { from: new Date(target.from * 1000).toISOString(), to: new Date(target.to * 1000).toISOString() },
    generatedAt: now.toISOString(),
    results,
  }, {
    status: success ? 200 : 502,
    headers: { "Cache-Control": "no-store" },
  });
};
