import { describe, expect, it } from "vitest";
import {
  assertPaginationComplete,
  getIsoWeekKey,
  getLastCompleteUtcWeekRange,
  parseAiringPage,
  parseMediaTrendPage,
  rankWeeklyEpisodes,
  resolveWeeklyFallback,
  selectLatestAiringPerAnime,
  selectWeeklyCandidates,
  sumWeeklyTrends,
  weeklyEpisodesCacheDimensions,\n  weeklyLegacyCacheDimensions,\n  WEEKLY_EPISODES_CACHE_TTL_SECONDS,
  type AniListAiringSchedule,
  type AniListMediaTrend,
} from "./weekly-episodes";

const ts = (value: string) => Math.floor(new Date(value).getTime() / 1000);
function airing(id: number, episode: number, airingAt: string, popularity: number, isAdult = false): AniListAiringSchedule {
  return {
    episode, airingAt: ts(airingAt),
    media: {
      id, title: { romaji: `Anime ${id}`, english: null },
      coverImage: { large: null, color: null }, bannerImage: null,
      format: "TV", popularity, isAdult, countryOfOrigin: "JP",
    },
  };
}

describe("weekly episode response contract", () => {
  it("uses one cache key per week independent of locale", () => {
    expect(weeklyEpisodesCacheDimensions("2026-W48")).toEqual({ week: "2026-W48", criterion: "weekly-media-trend-sum-v1" });
    expect(Object.keys(weeklyEpisodesCacheDimensions("2026-W48"))).not.toContain("lang");
  });
  it("accepts the data object returned directly by requestAniList", () => {
    const payload = { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [] } };
    expect(parseAiringPage(payload)).toEqual(payload.Page);
  });

  it("rejects the outer GraphQL HTTP envelope", () => {
    expect(() => parseAiringPage({ data: { Page: { airingSchedules: [] } } }))
      .toThrow("AniList returned an invalid airing schedule response.");
  });

  it("parses MediaTrend pages returned by the gateway", () => {
    const payload = { Page: { pageInfo: { hasNextPage: false }, mediaTrends: [{ mediaId: 1, date: 1, trending: 4 }] } };
    expect(parseMediaTrendPage(payload)).toEqual(payload.Page);
  });

  it("uses ISO week keys across year boundaries", () => {
    expect(getIsoWeekKey(new Date("2026-12-28T12:00:00Z"))).toBe("2026-W53");
    expect(getIsoWeekKey(new Date("2027-01-04T12:00:00Z"))).toBe("2027-W01");
  });
});

describe("last complete UTC week", () => {
  it("uses the previous Monday-to-Monday window when invoked on Monday", () => {
    const range = getLastCompleteUtcWeekRange(new Date("2026-11-30T00:15:00Z"));
    expect(range).toEqual({
      from: ts("2026-11-23T00:00:00Z"),
      to: ts("2026-11-30T00:00:00Z"),
      week: "2026-W48",
    });
  });

  it("does not change the target window during the same ISO week", () => {
    const monday = getLastCompleteUtcWeekRange(new Date("2026-11-30T00:15:00Z"));
    const friday = getLastCompleteUtcWeekRange(new Date("2026-12-04T20:00:00Z"));
    expect(friday).toEqual(monday);
    expect(getLastCompleteUtcWeekRange(new Date("2026-12-07T00:15:00Z")).week).toBe("2026-W49");
  });

  it("includes Friday schedules in the complete prior week", () => {
    const range = getLastCompleteUtcWeekRange(new Date("2026-11-30T00:15:00Z"));
    const friday = airing(9, 10, "2026-11-27T18:00:00Z", 900);
    expect(friday.airingAt).toBeGreaterThanOrEqual(range.from);
    expect(friday.airingAt).toBeLessThan(range.to);
  });
});

describe("weekly candidate and trend ranking", () => {
  it("keeps the last aired episode per anime and excludes adult titles", () => {
    const schedules = [
      airing(1, 8, "2026-11-23T12:00:00Z", 500),
      airing(1, 9, "2026-11-27T12:00:00Z", 500),
      airing(2, 4, "2026-11-28T12:00:00Z", 900, true),
    ];
    const result = selectLatestAiringPerAnime(schedules);
    expect(result).toHaveLength(1);
    expect(result[0].episode).toBe(9);
    expect(result[0].media.id).toBe(1);
  });

  it("caps the candidate pool at 40 ordered by popularity", () => {
    const schedules = Array.from({ length: 45 }, (_, i) =>
      airing(i + 1, 1, "2026-11-25T12:00:00Z", 100 + i));
    expect(selectWeeklyCandidates(schedules)).toHaveLength(40);
    expect(selectWeeklyCandidates(schedules)[0].media.popularity).toBe(144);
  });

  it("sums seven daily trend values per anime and ignores out-of-window/duplicate days", () => {
    const from = ts("2026-11-23T00:00:00Z"), to = ts("2026-11-30T00:00:00Z");
    const trends: AniListMediaTrend[] = [
      ...Array.from({ length: 7 }, (_, i) => ({ mediaId: 1, date: from + i * 86400, trending: i + 1 })),
      { mediaId: 1, date: from, trending: 999 },
      { mediaId: 1, date: to, trending: 1000 },
      { mediaId: 2, date: from, trending: 5 },
    ];
    const totals = sumWeeklyTrends([1, 2, 3], trends, from, to);
    expect(totals.get(1)).toBe(28);
    expect(totals.get(2)).toBe(5);
    expect(totals.get(3)).toBe(0);
  });

  it("ranks by weekly trend sum, breaks ties by popularity, and gives new titles zero", () => {
    const from = ts("2026-11-23T00:00:00Z"), to = ts("2026-11-30T00:00:00Z");
    const candidates = [
      airing(1, 1, "2026-11-23T10:00:00Z", 500),
      airing(2, 1, "2026-11-24T10:00:00Z", 900),
      airing(3, 1, "2026-11-25T10:00:00Z", 700),
    ];
    const trends: AniListMediaTrend[] = [
      { mediaId: 1, date: from, trending: 10 },
      { mediaId: 2, date: from, trending: 10 },
      { mediaId: 3, date: from, trending: 12 },
    ];
    const ranked = rankWeeklyEpisodes(candidates, trends, from, to);
    expect(ranked.map((item) => item.animeId)).toEqual([3, 2, 1]);
    expect(ranked[0].trendScore).toBe(12);
    expect(ranked[1].trendScore).toBe(10);
    const noHistory = rankWeeklyEpisodes([airing(4, 1, "2026-11-26T10:00:00Z", 100)], [], from, to);
    expect(noHistory[0].trendScore).toBe(0);
  });

  it("never duplicates anime in the ranked output", () => {
    const candidates = selectWeeklyCandidates([
      airing(1, 8, "2026-11-25T10:00:00Z", 500),
      airing(1, 9, "2026-11-28T10:00:00Z", 500),
      airing(2, 1, "2026-11-27T10:00:00Z", 300),
    ]);
    const ranked = rankWeeklyEpisodes(candidates, [], ts("2026-11-23T00:00:00Z"), ts("2026-11-30T00:00:00Z"));
    expect(new Set(ranked.map((item) => item.animeId)).size).toBe(ranked.length);
    expect(ranked.find((item) => item.animeId === 1)?.episode).toBe(9);
  });
});

describe("pagination and fallback", () => {
  it("rejects a result truncated at the tenth page", () => {
    expect(() => assertPaginationComplete(true, 10, 10, "airing")).toThrow("WEEKLY_AIRING_PAGINATION_LIMIT_REACHED");
    expect(() => assertPaginationComplete(false, 10, 10, "airing")).not.toThrow();
  });

  it("uses the previous complete cached selection if current generation is unavailable", () => {
    const current = { week: "2026-W49", episodes: [] };
    const previous = { week: "2026-W48", episodes: [{ animeId: 1 }] };
    expect(resolveWeeklyFallback(current, previous)).toEqual({ value: previous, stale: true });
    expect(resolveWeeklyFallback(current, null)).toBeNull();
  });
});
