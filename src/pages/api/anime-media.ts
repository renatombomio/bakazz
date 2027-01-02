import type { APIRoute } from "astro";
import { requestAniList } from "../../lib/server/anilist-gateway";
import { getPersistentCache } from "../../lib/server/persistent-cache";

// Lightweight, cached AniList lookups for the browser.
//   GET /api/anime-media?ids=1,2,3   -> card data (title, cover, format, start date) for up to 24 ids
//   GET /api/anime-media?mal=12345   -> canonical AniList id for a MyAnimeList id
// The browser never talks to AniList directly: results are cached in the CDN,
// in the shared Supabase cache and AniList is only asked on a cache miss.

const MAX_IDS = 24;
const MEDIA_TTL = 7 * 24 * 60 * 60;
const MAL_TTL = 30 * 24 * 60 * 60;
const FIELDS = "id title { romaji english } startDate { year month day } format coverImage { extraLarge large }";

const OK_HEADERS = {
  "Cache-Control": "public, max-age=300",
  "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  "Vercel-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
};

function fail(error: string, status: number, retry?: string) {
  const headers = new Headers({ "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store" });
  if (retry) headers.set("Retry-After", retry);
  return Response.json({ success: false, error }, { status, headers });
}

function positiveInt(value: string) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export const GET: APIRoute = async ({ url }) => {
  const mal = url.searchParams.get("mal");
  if (mal !== null) {
    const malId = positiveInt(mal.trim());
    if (!malId) return fail("INVALID_MAL_ID", 400);
    try {
      const { value } = await getPersistentCache("anime-mal-id", { malId }, MAL_TTL, async () => {
        const data = await requestAniList<{ Media: { id: number } | null }>(
          "query ResolveMalId($idMal: Int!) { Media(idMal: $idMal, type: ANIME) { id } }",
          { idMal: malId },
        );
        if (!data.Media?.id) throw Object.assign(new Error("NOT_FOUND"), { status: 404 });
        return { id: data.Media.id };
      });
      return Response.json({ success: true, id: value.id }, { headers: OK_HEADERS });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (status === 404) return fail("NOT_FOUND", 404);
      console.error("[anime-media] mal lookup failed:", error);
      return fail("ANIME_MEDIA_UNAVAILABLE", 503, (error as { retry?: string })?.retry ?? "5");
    }
  }

  const raw = (url.searchParams.get("ids") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const ids = [...new Set(raw.map(positiveInt))];
  if (!raw.length || ids.length > MAX_IDS || ids.some((id) => id === null)) return fail("INVALID_IDS", 400);
  const list = (ids as number[]).sort((a, b) => a - b);

  try {
    const { value } = await getPersistentCache("anime-media", { ids: list }, MEDIA_TTL, async () => {
      const variables: Record<string, number> = {};
      const fields = list.map((id, i) => { variables["id" + i] = id; return `a${i}: Media(id: $id${i}, type: ANIME) { ${FIELDS} }`; }).join("\n");
      const definitions = list.map((_, i) => `$id${i}: Int!`).join(", ");
      try {
        const data = await requestAniList<Record<string, unknown>>(`query AnimeMedia(${definitions}) { ${fields} }`, variables);
        return list.map((_, i) => data["a" + i]).filter(Boolean);
      } catch (error) {
        // One missing/removed id makes AniList answer with a GraphQL error for the whole batch: resolve ids one by one.
        if (!(error instanceof Error) || error.message !== "ANILIST_GRAPHQL_ERROR") throw error;
        const items: unknown[] = [];
        for (const id of list) {
          try {
            const one = await requestAniList<{ Media: unknown }>(`query AnimeMediaOne($id: Int!) { Media(id: $id, type: ANIME) { ${FIELDS} } }`, { id });
            if (one.Media) items.push(one.Media);
          } catch (inner) {
            if (!(inner instanceof Error) || inner.message !== "ANILIST_GRAPHQL_ERROR") throw inner;
          }
        }
        return items;
      }
    });
    return Response.json({ success: true, items: value }, { headers: OK_HEADERS });
  } catch (error) {
    console.error("[anime-media] lookup failed:", error);
    return fail("ANIME_MEDIA_UNAVAILABLE", 503, (error as { retry?: string })?.retry ?? "5");
  }
};
