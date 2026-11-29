import type { APIRoute } from "astro";
import { requestAniList } from "../../../lib/server/anilist-gateway";

type AnimeMedia = {
  id: number;
  idMal?: number | null;
  title?: { romaji?: string | null; english?: string | null; native?: string | null };
  description?: string | null;
  genres?: string[];
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  duration?: number | null;
  averageScore?: number | null;
  seasonYear?: number | null;
  studios?: { nodes?: { name: string }[] };
  coverImage?: { extraLarge?: string | null; large?: string | null };
  bannerImage?: string | null;
  trailer?: { id?: string | null; site?: string | null; thumbnail?: string | null } | null;
  characters?: { edges?: { role?: string | null; node?: { id: number; name?: { full?: string | null }; image?: { large?: string | null } } | null }[] } | null;
  recommendations?: { nodes?: { mediaRecommendation?: { id: number; title?: { romaji?: string | null; english?: string | null; native?: string | null }; coverImage?: { extraLarge?: string | null; large?: string | null }; format?: string | null; startDate?: { year?: number | null } | null } | null }[] } | null;
  relations?: { edges?: { relationType?: string | null; node?: { id: number; type?: string | null; format?: string | null; title?: { romaji?: string | null; english?: string | null }; coverImage?: { extraLarge?: string | null; large?: string | null } } }[] } | null;
};

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { value: AnimeMedia; savedAt: number }>();
const pending = new Map<string, Promise<AnimeMedia | null>>();
const MEDIA_FIELDS = `
  id idMal title { romaji english native }
  description(asHtml:false) genres startDate { year month day }
  format status episodes duration averageScore seasonYear
  studios(isMain:true) { nodes { name } }
  coverImage { extraLarge large } bannerImage
  trailer { id site thumbnail }
  characters(sort:[ROLE,FAVOURITES_DESC],page:1,perPage:25) {
    edges { role node { id name { full native } image { large } } }
  }
  relations {
    edges { relationType node { id type format title { romaji english } coverImage { large } } }
  }
  recommendations(sort:RATING_DESC,page:1,perPage:12) {
    nodes { mediaRecommendation { id title { romaji english native } coverImage { extraLarge large } format startDate { year } } }
  }
`;

async function loadById(id: number): Promise<AnimeMedia | null> {
  const query = `query AnimeDetail($id:Int!){Media(id:$id,type:ANIME){${MEDIA_FIELDS}}}`;
  const data = await requestAniList<{ Media: AnimeMedia | null }>(query, { id }, { timeoutMs: 12000, attempts: 2 });
  return data.Media ?? null;
}

async function loadBySearch(search: string): Promise<AnimeMedia | null> {
  const query = `query AnimeDetailSearch($search:String!){Page(page:1,perPage:1){media(search:$search,type:ANIME,sort:SEARCH_MATCH){${MEDIA_FIELDS}}}}`;
  const data = await requestAniList<{ Page?: { media?: AnimeMedia[] } }>(query, { search }, { timeoutMs: 12000, attempts: 2 });
  return data.Page?.media?.[0] ?? null;
}

async function getCached(key: string, load: () => Promise<AnimeMedia | null>) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.savedAt < TTL_MS) return hit.value;
  const active = pending.get(key);
  if (active) return active;
  const job = load().then((value) => {
    if (value) cache.set(key, { value, savedAt: Date.now() });
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

function unavailable(error: unknown) {
  const status = Number((error as { status?: number })?.status);
  const retry = (error as { retry?: string })?.retry;
  const responseStatus = status === 429 ? 503 : status >= 400 && status < 500 ? status : 502;
  const headers = new Headers({ "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store" });
  if (retry) headers.set("Retry-After", retry);
  return Response.json({ ok: false, error: responseStatus === 503 ? "ANILIST_RATE_LIMITED" : "ANILIST_UNAVAILABLE" }, { status: responseStatus, headers });
}

export const GET: APIRoute = async ({ params, url }) => {
  const id = Number(params.id);
  const search = (url.searchParams.get("search") ?? "").trim().replace(/\\s+/g, " ");
  if ((!Number.isSafeInteger(id) || id <= 0) && (!search || search.length < 2 || search.length > 100)) {
    return Response.json({ ok: false, error: "INVALID_ANIME_ID" }, { status: 400 });
  }
  const key = Number.isSafeInteger(id) && id > 0 ? `id:${id}` : `search:${search.toLocaleLowerCase("en")}`;
  try {
    const media = await getCached(key, () => Number.isSafeInteger(id) && id > 0 ? loadById(id) : loadBySearch(search));
    if (!media) return Response.json({ ok: false, error: "ANIME_NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return Response.json({ ok: true, media }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600", "Vercel-CDN-Cache-Control": "max-age=300, stale-while-revalidate=600" } });
  } catch (error) {
    console.error("[anime-detail] AniList request failed", error instanceof Error ? error.message : String(error));
    return unavailable(error);
  }
};
