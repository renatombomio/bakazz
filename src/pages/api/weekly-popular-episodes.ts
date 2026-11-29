import type { APIRoute } from "astro";
import { getPersistentCache, getPersistentCacheSnapshot, refreshPersistentCacheSnapshot } from "../../lib/server/persistent-cache";
import { requestAniList } from "../../lib/server/anilist-gateway";
import { getIsoWeekKey, parseAiringPage, type AniListAiringSchedule } from "../../lib/server/weekly-episodes";

type WeeklyEpisode = { animeId: number; title: string; banner: string | null; tint: string | null; format: string | null; episode: number; airingLabel: string | null; popularity: number };
type WeeklyResult = { week: string; window: { from: string; to: string }; episodes: WeeklyEpisode[] };
const MAX_PAGES = 3;
const CACHE_SECONDS = 24 * 60 * 60;
const CACHE_NAMESPACE = "weekly-popular-episodes";
const QUERY = `
  query WeeklyPopularEpisodes($page: Int!, $from: Int!, $to: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, notYetAired: false, sort: TIME) {
        episode airingAt
        media { id title { romaji english } coverImage { large color } bannerImage format popularity isAdult countryOfOrigin }
      }
    }
  }`;

function getCurrentUtcWeekRange(now: Date): { from: number; to: number } {
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const thisMonday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday));
  const nextMonday = new Date(thisMonday.getTime() + 7 * 24 * 60 * 60 * 1000);
  return { from: Math.floor(thisMonday.getTime() / 1000), to: Math.floor(nextMonday.getTime() / 1000) };
}

function getAiringLabel(airingAt: number, now: Date, lang: "es" | "en"): string | null {
  if (airingAt * 1000 <= now.getTime()) return null;
  const locale = lang === "en" ? "en-GB" : "es-ES", date = new Date(airingAt * 1000);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "Europe/Amsterdam" }).format(date);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Amsterdam" }).format(date);
  return `${weekday.charAt(0).toLocaleUpperCase(locale)}${weekday.slice(1)} ${time}`;
}

async function fetchAiringPage(page: number, from: number, to: number) {
  const payload = await requestAniList<unknown>(QUERY, { page, from, to }, { timeoutMs: 12000 });
  return parseAiringPage(payload);
}

async function loadWeek(from: number, to: number, week: string, lang: "es" | "en", now: Date): Promise<WeeklyResult> {
  const schedules: AniListAiringSchedule[] = [];
  let hasNextPage = true;
  for (let page = 1; page <= MAX_PAGES && hasNextPage; page += 1) {
    const result = await fetchAiringPage(page, from, to);
    schedules.push(...result.airingSchedules);
    hasNextPage = Boolean(result.pageInfo?.hasNextPage);
  }
  if (!schedules.length) throw new Error("AniList returned no airing schedules for the requested UTC week.");

  const byAnime = new Map<number, AniListAiringSchedule>();
  for (const schedule of schedules) {
    if (!schedule.media || schedule.media.isAdult) continue;
    const previous = byAnime.get(schedule.media.id);
    if (!previous || schedule.episode > previous.episode) byAnime.set(schedule.media.id, schedule);
  }
  const episodes = [...byAnime.values()].sort((a, b) => b.media.popularity - a.media.popularity).slice(0, 5).map((schedule) => ({
    animeId: schedule.media.id, title: schedule.media.title.romaji || schedule.media.title.english || "Untitled",
    banner: schedule.media.bannerImage || schedule.media.coverImage?.large || null,
    tint: schedule.media.coverImage?.color || "#ec4899", format: schedule.media.format,
    episode: schedule.episode, airingLabel: getAiringLabel(schedule.airingAt, now, lang), popularity: schedule.media.popularity,
  }));
  if (!episodes.length) throw new Error("AniList returned no eligible weekly episodes.");
  return { week, window: { from: new Date(from * 1000).toISOString(), to: new Date(to * 1000).toISOString() }, episodes };
}

export const GET: APIRoute = async ({ request }) => {
  const now = new Date(), lang = new URL(request.url).searchParams.get("lang") === "en" ? "en" : "es";
  const { from, to } = getCurrentUtcWeekRange(now);
  const week = getIsoWeekKey(new Date(from * 1000));
  const dimensions = { week, lang };

  try {
    const cached = await getPersistentCache<WeeklyResult>(CACHE_NAMESPACE, dimensions, CACHE_SECONDS,
      () => loadWeek(from, to, week, lang, now));
    const previousWeek = getIsoWeekKey(new Date((from - 7 * 24 * 60 * 60) * 1000));
    await refreshPersistentCacheSnapshot(CACHE_NAMESPACE, { week: previousWeek, lang }, CACHE_SECONDS);
    return Response.json({ success: true, ...cached.value }, {
      headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": cached.cache },
    });
  } catch (error) {
    console.error("[weekly-popular-episodes] Current week refresh failed:", error);
    const previousMonday = from - 7 * 24 * 60 * 60;
    const previousWeek = getIsoWeekKey(new Date(previousMonday * 1000));
    try {
      const previous = await getPersistentCacheSnapshot<WeeklyResult>(CACHE_NAMESPACE, { week: previousWeek, lang });
      if (previous?.episodes?.length) {
        return Response.json({ success: true, ...previous, stale: true, requestedWeek: week }, {
          headers: { "Cache-Control": "no-store", "X-BAKAZZ-Cache": "STALE-WEEK-FALLBACK" },
        });
      }
    } catch (fallbackError) {
      console.error("[weekly-popular-episodes] Previous week fallback read failed:", fallbackError);
    }
    return Response.json({ success: false, error: "WEEKLY_POPULAR_EPISODES_UNAVAILABLE" }, {
      status: 502, headers: { "Cache-Control": "no-store" },
    });
  }
};
