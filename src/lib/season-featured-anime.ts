import { getPersistentCache } from "./server/persistent-cache";
import { requestAniList } from "./server/anilist-gateway";

type AniListAnime = {
  id: number;
  title: { romaji: string | null; english: string | null };
  coverImage: { extraLarge: string | null; large: string | null; color: string | null };
  bannerImage: string | null;
  format: string | null;
  popularity: number;
};
type AniListResponse = {
  Page?: {
    pageInfo?: { hasNextPage: boolean };
    media?: AniListAnime[];
  };
};
type SeasonKey = { season: "WINTER" | "SPRING" | "SUMMER" | "FALL"; year: number };
export type SeasonalAnime = { id: number; title: string; cover: string; tint: string; popularity: number };
type SeasonalResult = { season: SeasonKey; anime: SeasonalAnime[] };

function getCurrentSeason(date: Date): SeasonKey {
  const month = date.getUTCMonth() + 1;
  if (month === 12) return { season: "WINTER", year: date.getUTCFullYear() + 1 };
  if (month <= 2) return { season: "WINTER", year: date.getUTCFullYear() };
  if (month <= 5) return { season: "SPRING", year: date.getUTCFullYear() };
  if (month <= 8) return { season: "SUMMER", year: date.getUTCFullYear() };
  return { season: "FALL", year: date.getUTCFullYear() };
}

function getPreviousSeason(current: SeasonKey): SeasonKey {
  switch (current.season) {
    case "WINTER": return { season: "FALL", year: current.year - 1 };
    case "SPRING": return { season: "WINTER", year: current.year };
    case "SUMMER": return { season: "SPRING", year: current.year };
    case "FALL": return { season: "SUMMER", year: current.year };
  }
}

async function loadSeason(season: SeasonKey): Promise<AniListAnime[]> {
  const allMedia: AniListAnime[] = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage) {
    const payload = await requestAniList<AniListResponse>(
      `query SeasonalAnime($season: MediaSeason!, $year: Int!, $page: Int!) {
        Page(page: $page, perPage: 50) {
          pageInfo { hasNextPage }
          media(type: ANIME, season: $season, seasonYear: $year, status: RELEASING, isAdult: false, sort: POPULARITY_DESC) {
            id title { romaji english }
            coverImage { extraLarge large color }
            bannerImage format popularity
          }
        }
      }`,
      { season: season.season, year: season.year, page },
      { timeoutMs: 12000 },
    );

    const pageData = payload.Page;
    if (!pageData || !Array.isArray(pageData.media)) {
      throw new Error(`Invalid seasonal anime response for ${season.season} ${season.year}.`);
    }
    allMedia.push(...pageData.media);
    hasNextPage = pageData.pageInfo?.hasNextPage ?? false;
    page += 1;
  }

  return allMedia;
}

export async function getSeasonFeaturedAnime(): Promise<SeasonalResult> {
  const current = getCurrentSeason(new Date());
  const previous = getPreviousSeason(current);
  const dimensions = { current, previous };

  const cached = await getPersistentCache<SeasonalResult>("season-featured", dimensions, 3600, async () => {
    const [currentMedia, previousMedia] = await Promise.all([
      loadSeason(current),
      loadSeason(previous),
    ]);

    const byId = new Map<number, AniListAnime>();
    for (const item of [...currentMedia, ...previousMedia]) {
      const existing = byId.get(item.id);
      if (!existing || item.popularity > existing.popularity) byId.set(item.id, item);
    }

    const deduplicated = [...byId.values()];
    const anime = deduplicated
      .map((item) => ({
        id: item.id,
        title: item.title.romaji || item.title.english || "Untitled",
        cover: item.coverImage?.extraLarge || item.coverImage?.large || item.bannerImage || "",
        tint: item.coverImage?.color || "#ec4899",
        popularity: item.popularity,
      }))
      .filter((item) => Boolean(item.cover))
      .sort((a, b) => b.popularity - a.popularity || a.id - b.id)
      .slice(0, 20);

    console.info("[season-featured] Seasonal results:", {
      seasons: [
        { ...current, results: currentMedia.length },
        { ...previous, results: previousMedia.length },
      ],
      deduplicated: deduplicated.length,
      afterCoverFilter: deduplicated.filter((item) =>
        Boolean(item.coverImage?.extraLarge || item.coverImage?.large || item.bannerImage),
      ).length,
      returned: anime.length,
      sample: anime.slice(0, 10).map(({ id, title }) => ({ id, title })),
    });

    return { season: current, anime };
  });

  return cached.value;
}
