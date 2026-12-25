export type AniListAiringSchedule = {
  episode: number;
  airingAt: number;
  media: {
    id: number;
    title: { romaji: string | null; english: string | null };
    coverImage: { large: string | null; color: string | null };
    bannerImage: string | null;
    format: string | null;
    popularity: number;
    isAdult: boolean;
    countryOfOrigin: string | null;
  };
};

export type AniListAiringPage = {
  pageInfo?: { hasNextPage?: boolean };
  airingSchedules: AniListAiringSchedule[];
};

export type AniListMediaTrend = { mediaId: number; date: number; trending: number };
export type AniListMediaTrendPage = { pageInfo?: { hasNextPage?: boolean }; mediaTrends: AniListMediaTrend[] };

export type WeeklyEpisode = {
  animeId: number;
  title: string;
  banner: string | null;
  tint: string | null;
  format: string | null;
  episode: number;
  airingLabel: string | null;
  popularity: number;
  trendScore: number;
};

export type WeeklyWindow = { from: number; to: number; week: string };
export type WeeklySelection = {
  week: string;
  window: { from: string; to: string };
  generatedAt: string;
  criterion: typeof WEEKLY_EPISODES_CRITERION;
  diagnostics: {
    airingEntries: number;
    airingPages: number;
    trendEntries: number;
    trendPages: number;
    candidates: number;
    phases?: {
      airingMs: number;
      candidateSelectionMs: number;
      trendsMs: number;
      rankingMs: number;
      totalMs: number;
    };
  };
  episodes: WeeklyEpisode[];
};

// The existing cache RPC caps TTL at 24h; the daily cron extends this same weekly entry.
export const WEEKLY_EPISODES_CACHE_TTL_SECONDS = 24 * 60 * 60;
export const WEEKLY_EPISODES_CRITERION = "weekly-media-trend-sum-v1" as const;

/** One language-neutral selection is cached and shared by every locale. */
export function weeklyEpisodesCacheDimensions(week: string): { week: string; criterion: typeof WEEKLY_EPISODES_CRITERION } {
  return { week, criterion: WEEKLY_EPISODES_CRITERION };
}

/** Legacy locale-scoped cache keys are read-only fallbacks during migration. */
export function weeklyLegacyCacheDimensions(week: string, lang: "es" | "en") {
  return [
    { week, lang, criterion: WEEKLY_EPISODES_CRITERION },
    { week, lang },
  ];
}
export const WEEKLY_AIRING_MAX_PAGES = 10;
export const WEEKLY_TREND_MAX_PAGES = 10;
export const WEEKLY_CANDIDATE_LIMIT = 40;

/** requestAniList returns GraphQL's data object directly, not the outer HTTP envelope. */
export function parseAiringPage(payload: unknown): AniListAiringPage {
  if (!payload || typeof payload !== "object" || !("Page" in payload)) {
    throw new Error("AniList returned an invalid airing schedule response.");
  }
  const page = (payload as { Page?: unknown }).Page;
  if (!page || typeof page !== "object" || !("airingSchedules" in page) ||
      !Array.isArray((page as { airingSchedules?: unknown }).airingSchedules)) {
    throw new Error("AniList returned an invalid airing schedule response.");
  }
  return page as AniListAiringPage;
}

export function parseMediaTrendPage(payload: unknown): AniListMediaTrendPage {
  if (!payload || typeof payload !== "object" || !("Page" in payload)) {
    throw new Error("AniList returned an invalid media trend response.");
  }
  const page = (payload as { Page?: unknown }).Page;
  if (!page || typeof page !== "object" || !("mediaTrends" in page) ||
      !Array.isArray((page as { mediaTrends?: unknown }).mediaTrends)) {
    throw new Error("AniList returned an invalid media trend response.");
  }
  return page as AniListMediaTrendPage;
}

export function getIsoWeekKey(date: Date): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const year = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Monday 00:00 UTC to the following Monday 00:00 UTC, for the last fully completed week. */
export function getLastCompleteUtcWeekRange(now: Date): WeeklyWindow {
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const currentMonday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday);
  const to = Math.floor(currentMonday / 1000);
  const from = to - 7 * 24 * 60 * 60;
  return { from, to, week: getIsoWeekKey(new Date(from * 1000)) };
}

export function assertPaginationComplete(hasNextPage: boolean, page: number, maxPages: number, kind: string): void {
  if (page >= maxPages && hasNextPage) {
    throw new Error(`WEEKLY_${kind.toUpperCase()}_PAGINATION_LIMIT_REACHED`);
  }
}

/** Keep only non-adult titles and the last schedule actually aired in the window for each anime. */
export function selectLatestAiringPerAnime(schedules: AniListAiringSchedule[]): AniListAiringSchedule[] {
  const latest = new Map<number, AniListAiringSchedule>();
  for (const schedule of schedules) {
    if (!schedule.media || schedule.media.isAdult) continue;
    const previous = latest.get(schedule.media.id);
    if (!previous || schedule.airingAt > previous.airingAt ||
        (schedule.airingAt === previous.airingAt && schedule.episode > previous.episode)) {
      latest.set(schedule.media.id, schedule);
    }
  }
  return [...latest.values()];
}

export function selectWeeklyCandidates(
  schedules: AniListAiringSchedule[],
  limit = WEEKLY_CANDIDATE_LIMIT,
): AniListAiringSchedule[] {
  return selectLatestAiringPerAnime(schedules)
    .sort((a, b) => b.media.popularity - a.media.popularity || a.media.id - b.media.id)
    .slice(0, limit);
}

/** Sum one daily trending value per anime/day; absent history naturally scores zero. */
export function sumWeeklyTrends(
  mediaIds: number[],
  trends: AniListMediaTrend[],
  from: number,
  to: number,
): Map<number, number> {
  const allowed = new Set(mediaIds);
  const seen = new Set<string>();
  const totals = new Map<number, number>(mediaIds.map((id) => [id, 0]));
  for (const trend of trends) {
    if (!allowed.has(trend.mediaId) || trend.date < from || trend.date >= to) continue;
    const key = `${trend.mediaId}:${trend.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    totals.set(trend.mediaId, (totals.get(trend.mediaId) ?? 0) + Math.max(0, trend.trending || 0));
  }
  return totals;
}

export function rankWeeklyEpisodes(
  candidates: AniListAiringSchedule[],
  trends: AniListMediaTrend[],
  from: number,
  to: number,
  limit = 5,
): WeeklyEpisode[] {
  const scores = sumWeeklyTrends(candidates.map((item) => item.media.id), trends, from, to);
  return [...candidates]
    .map((schedule) => ({
      animeId: schedule.media.id,
      title: schedule.media.title.romaji || schedule.media.title.english || "Untitled",
      banner: schedule.media.bannerImage || schedule.media.coverImage?.large || null,
      tint: schedule.media.coverImage?.color || "#ec4899",
      format: schedule.media.format,
      episode: schedule.episode,
      airingLabel: null,
      popularity: schedule.media.popularity,
      trendScore: scores.get(schedule.media.id) ?? 0,
    }))
    .sort((a, b) => b.trendScore - a.trendScore || b.popularity - a.popularity || a.animeId - b.animeId)
    .slice(0, limit);
}

export function resolveWeeklyFallback<T extends { episodes: unknown[] }>(
  current: T | null,
  previous: T | null,
): { value: T; stale: boolean } | null {
  if (current?.episodes?.length) return { value: current, stale: false };
  if (previous?.episodes?.length) return { value: previous, stale: true };
  return null;
}
