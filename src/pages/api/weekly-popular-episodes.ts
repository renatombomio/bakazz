import type { APIRoute } from "astro";
import { getPersistentCacheSnapshot } from "../../lib/server/persistent-cache";
import {
  getIsoWeekKey,
  getLastCompleteUtcWeekRange,
  WEEKLY_EPISODES_CRITERION,
  resolveWeeklyFallback,
  type WeeklySelection,
} from "../../lib/server/weekly-episodes";

const CACHE_NAMESPACE = "weekly-popular-episodes";

export const GET: APIRoute = async ({ request }) => {
  const lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "es";
  const target = getLastCompleteUtcWeekRange(new Date());
  const previousWeek = getIsoWeekKey(new Date((target.from - 7 * 24 * 60 * 60) * 1000));

  try {
    const [current, previous] = await Promise.all([
      getPersistentCacheSnapshot<WeeklySelection>(CACHE_NAMESPACE, { week: target.week, lang, criterion: WEEKLY_EPISODES_CRITERION }),
      getPersistentCacheSnapshot<WeeklySelection>(CACHE_NAMESPACE, { week: previousWeek, lang, criterion: WEEKLY_EPISODES_CRITERION }),
    ]);
    const resolved = resolveWeeklyFallback(current, previous);
    if (!resolved) {
      return Response.json({ success: false, error: "WEEKLY_POPULAR_EPISODES_NOT_PREWARMED" }, {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "300" },
      });
    }

    return Response.json({
      success: true,
      ...resolved.value,
      ...(resolved.stale ? { stale: true, requestedWeek: target.week } : {}),
    }, {
      headers: {
        "Cache-Control": "no-store",
        "X-BAKAZZ-Cache": resolved.stale ? "STALE-WEEK-FALLBACK" : "HIT",
      },
    });
  } catch (error) {
    console.error("[weekly-popular-episodes] Cache read failed:", error);
    return Response.json({ success: false, error: "WEEKLY_POPULAR_EPISODES_UNAVAILABLE" }, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
};
