import type { APIRoute } from "astro";
import { requestAniList } from "../../lib/server/anilist-gateway";
import { getPersistentCache } from "../../lib/server/persistent-cache";

// Server-side anime detail lookups for the browser and SSR pages. The browser never talks to AniList.
//   GET /api/anime-detail?id=N            full detail (relations, characters, recommendations...)
//   GET /api/anime-detail?id=N&lite=1     reduced fields (franchise cards)
//   GET /api/anime-detail?idMal=N         detail resolved from a MyAnimeList id
//   GET /api/anime-detail?search=TEXT     up to 10 candidates; the client picks the best match (add &lite=1 for reduced fields)
// All AniList traffic goes through requestAniList (shared pacing, circuit breaker, dedup). Retention is kept at the
// values already in use (7 days for id/idMal, 24 h for searches): do NOT raise them without written AniList approval.

const FULL_FIELDS = "id idMal isAdult title{romaji english native} description(asHtml:false) genres startDate{year month day} format status episodes duration averageScore seasonYear studios(isMain:true){nodes{name}} coverImage{extraLarge large} bannerImage trailer{id site thumbnail} characters(page:1,perPage:12,sort:ROLE){edges{role node{id name{full} image{large}}}} relations{edges{relationType(version:2) node{id type format status episodes duration isAdult title{romaji english} startDate{year month day} coverImage{large} relations{edges{relationType(version:2) node{id type isAdult}}}}}} recommendations(sort:RATING_DESC,page:1,perPage:12){nodes{mediaRecommendation{id title{romaji english native} coverImage{extraLarge large} format startDate{year}}}}";
const MAL_FIELDS = "id idMal isAdult title{romaji english native} description(asHtml:false) genres startDate{year month day} format status episodes duration averageScore seasonYear studios(isMain:true){nodes{name}} coverImage{extraLarge large} bannerImage trailer{id site thumbnail}";
const LITE_FIELDS = "id title{romaji english native} synonyms description(asHtml:false) genres startDate{year month day} format status episodes duration studios(isMain:true){nodes{name}} coverImage{extraLarge large} bannerImage trailer{id site thumbnail}";

const ID_TTL = 7 * 24 * 60 * 60;
const SEARCH_TTL = 24 * 60 * 60;
const OK_HEADERS = {
  "Cache-Control": "public, max-age=300",
  "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
  "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
};

function fail(error: string, status: number, retry?: string) {
  const headers = new Headers({ "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": status === 404 ? "public, s-maxage=300" : "no-store" });
  if (retry) headers.set("Retry-After", retry);
  return Response.json({ success: false, error }, { status, headers });
}
const positiveInt = (value: string | null) => {
  if (value === null || !/^\d{1,9}$/.test(value.trim())) return null;
  const n = Number(value);
  return n > 0 && n < 2147483647 ? n : null;
};
const notFound = () => Object.assign(new Error("NOT_FOUND"), { status: 404 });

export const GET: APIRoute = async ({ url }) => {
  const p = url.searchParams;
  const lite = p.get("lite") === "1";
  try {
    if (p.has("id")) {
      const id = positiveInt(p.get("id"));
      if (!id) return fail("INVALID_ID", 400);
      const { value } = await getPersistentCache("anime-detail", { id, lite }, ID_TTL, async () => {
        const data = await requestAniList<{ Media: unknown }>(`query DetailById($id:Int!){Media(id:$id,type:ANIME){${lite ? LITE_FIELDS : FULL_FIELDS}}}`, { id }, { attempts: 2 });
        if (!data.Media) throw notFound();
        return { media: data.Media };
      });
      return Response.json({ success: true, media: value.media }, { headers: OK_HEADERS });
    }
    if (p.has("idMal")) {
      const idMal = positiveInt(p.get("idMal"));
      if (!idMal) return fail("INVALID_MAL_ID", 400);
      const { value } = await getPersistentCache("anime-detail-mal", { idMal }, ID_TTL, async () => {
        const data = await requestAniList<{ Media: unknown }>(`query DetailByMalId($idMal:Int!){Media(idMal:$idMal,type:ANIME){${MAL_FIELDS}}}`, { idMal }, { attempts: 2 });
        if (!data.Media) throw notFound();
        return { media: data.Media };
      });
      return Response.json({ success: true, media: value.media }, { headers: OK_HEADERS });
    }
    if (p.has("search")) {
      const search = (p.get("search") ?? "").replace(/\s+/g, " ").trim();
      if (search.length < 1 || search.length > 150) return fail("INVALID_SEARCH", 400);
      const { value } = await getPersistentCache("anime-detail-search", { search: search.toLowerCase(), lite }, SEARCH_TTL, async () => {
        const data = await requestAniList<{ Page: { media: unknown[] } }>(`query DetailBySearch($search:String!){Page(page:1,perPage:10){media(search:$search,type:ANIME,sort:SEARCH_MATCH){${lite ? LITE_FIELDS : FULL_FIELDS}}}}`, { search }, { attempts: 2 });
        return { candidates: data.Page?.media ?? [] };
      });
      return Response.json({ success: true, candidates: value.candidates }, { headers: OK_HEADERS });
    }
    return fail("MISSING_QUERY", 400);
  } catch (error) {
    const e = error as { status?: number; retry?: string };
    if (e.status === 404) return fail("NOT_FOUND", 404);
    console.error("[anime-detail] lookup failed:", error);
    return fail("ANIME_DETAIL_UNAVAILABLE", 503, e.retry ?? "5");
  }
};