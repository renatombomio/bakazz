import { requestAniList } from "./anilist-gateway";
import {
  assertPaginationComplete,
  getLastCompleteUtcWeekRange,
  parseAiringPage,
  parseMediaTrendPage,
  rankWeeklyEpisodes,
  selectWeeklyCandidates,
  WEEKLY_AIRING_MAX_PAGES,
  WEEKLY_CANDIDATE_LIMIT,
  WEEKLY_TREND_MAX_PAGES,
  WEEKLY_EPISODES_CRITERION,
  type AniListAiringSchedule,
  type AniListMediaTrend,
  type WeeklySelection,
} from "./weekly-episodes";

const AIRING_QUERY = `
  query WeeklyCompletedAiringSchedules($page: Int!, $from: Int!, $to: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, notYetAired: false, sort: TIME) {
        episode airingAt
        media { id title { romaji english } coverImage { large color } bannerImage format popularity isAdult countryOfOrigin }
      }
    }
  }`;

const TREND_QUERY = `
  query WeeklyMediaTrends($page: Int!, $mediaIds: [Int!]!, $from: Int!, $to: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      mediaTrends(mediaId_in: $mediaIds, date_greater: $from, date_lesser: $to) {
        mediaId date trending
      }
    }
  }`;

async function loadAiringSchedules(from: number, to: number): Promise<{ schedules: AniListAiringSchedule[]; pages: number }> {
  const schedules: AniListAiringSchedule[] = [];
  let hasNextPage = true, page = 0;
  while (hasNextPage && page < WEEKLY_AIRING_MAX_PAGES) {
    page += 1;
    const pageStartedAt = Date.now();
    let payload: unknown;
    try {
      payload = await requestAniList<unknown>(AIRING_QUERY, { page, from: from - 1, to }, { timeoutMs: 12000, maxPaceWaitMs: 60000 });
    } catch (error) {
      console.error("[weekly-popular-episodes] Airing page request failed:", {
        page, durationMs: Date.now() - pageStartedAt,
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
      throw error;
    }
    const result = parseAiringPage(payload);
    schedules.push(...result.airingSchedules);
    hasNextPage = Boolean(result.pageInfo?.hasNextPage);
    assertPaginationComplete(hasNextPage, page, WEEKLY_AIRING_MAX_PAGES, "airing");
  }
  if (!schedules.length) throw new Error("AniList returned no aired schedules for the last complete UTC week.");
  return { schedules, pages: page };
}

async function loadMediaTrends(mediaIds: number[], from: number, to: number): Promise<{ trends: AniListMediaTrend[]; pages: number }> {
  if (!mediaIds.length) return { trends: [], pages: 0 };
  const trends: AniListMediaTrend[] = [];
  let hasNextPage = true, page = 0;
  while (hasNextPage && page < WEEKLY_TREND_MAX_PAGES) {
    page += 1;
    const pageStartedAt = Date.now();
    let payload: unknown;
    try {
      payload = await requestAniList<unknown>(TREND_QUERY, { page, mediaIds, from: from - 1, to }, { timeoutMs: 12000, maxPaceWaitMs: 60000 });
    } catch (error) {
      console.error("[weekly-popular-episodes] Trend page request failed:", {
        page, durationMs: Date.now() - pageStartedAt, candidateIds: mediaIds.length,
        error: error instanceof Error ? { name: error.name, message: error.message } : String(error),
      });
      throw error;
    }
    const result = parseMediaTrendPage(payload);
    trends.push(...result.mediaTrends);
    hasNextPage = Boolean(result.pageInfo?.hasNextPage);
    assertPaginationComplete(hasNextPage, page, WEEKLY_TREND_MAX_PAGES, "trend");
  }
  return { trends, pages: page };
}

export async function generateWeeklyEpisodes(now = new Date()): Promise<WeeklySelection> {
  const totalStartedAt = Date.now();
  const { from, to, week } = getLastCompleteUtcWeekRange(now);

  const airingStartedAt = Date.now();
  const airing = await loadAiringSchedules(from, to);
  const airingDurationMs = Date.now() - airingStartedAt;
  console.info("[weekly-popular-episodes] Airing phase completed:", {
    week, durationMs: airingDurationMs, pages: airing.pages, entries: airing.schedules.length,
  });

  const candidateStartedAt = Date.now();
  const candidates = selectWeeklyCandidates(airing.schedules, WEEKLY_CANDIDATE_LIMIT);
  const candidateDurationMs = Date.now() - candidateStartedAt;
  console.info("[weekly-popular-episodes] Candidate phase completed:", {
    week, durationMs: candidateDurationMs, inputEntries: airing.schedules.length, candidates: candidates.length,
  });

  const trendStartedAt = Date.now();
  const trendData = await loadMediaTrends(candidates.map((item) => item.media.id), from, to);
  const trendDurationMs = Date.now() - trendStartedAt;
  console.info("[weekly-popular-episodes] Trend phase completed:", {
    week, durationMs: trendDurationMs, pages: trendData.pages, entries: trendData.trends.length,
    candidates: candidates.length,
  });

  const rankingStartedAt = Date.now();
  const episodes = rankWeeklyEpisodes(candidates, trendData.trends, from, to, 5);
  const rankingDurationMs = Date.now() - rankingStartedAt;
  if (!episodes.length) throw new Error("No eligible episodes were found for the last complete UTC week.");

  const result: WeeklySelection = {
    week,
    window: { from: new Date(from * 1000).toISOString(), to: new Date(to * 1000).toISOString() },
    generatedAt: now.toISOString(),
    criterion: WEEKLY_EPISODES_CRITERION,
    diagnostics: {
      airingEntries: airing.schedules.length,
      airingPages: airing.pages,
      trendEntries: trendData.trends.length,
      trendPages: trendData.pages,
      candidates: candidates.length,
      phases: {
        airingMs: airingDurationMs,
        candidateSelectionMs: candidateDurationMs,
        trendsMs: trendDurationMs,
        rankingMs: rankingDurationMs,
        totalMs: Date.now() - totalStartedAt,
      },
    },
    episodes,
  };
  console.info("[weekly-popular-episodes] Weekly selection generated:", {
    week, ...result.diagnostics, uniqueAnime: new Set(episodes.map((item) => item.animeId)).size,
  });
  return result;
}
