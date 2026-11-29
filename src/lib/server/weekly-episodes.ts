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

export function getIsoWeekKey(date: Date): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const year = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}
