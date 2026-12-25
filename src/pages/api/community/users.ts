import type { APIRoute } from "astro";
import { createSupabaseSsrClient } from "../../../lib/supabase-ssr";

export const prerender = false;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

export const GET: APIRoute = async ({ request, cookies }) => {
  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return json({ ok: false, error: "AUTH_REQUIRED" }, 401);

    const url = new URL(request.url);
    const raw = (url.searchParams.get("q") ?? "").trim().replace(/^@+/, "");
    const query = raw.slice(0, 20);
    const requestedLimit = Number(url.searchParams.get("limit") ?? 5);
    const limit = Number.isFinite(requestedLimit) ? Math.min(5, Math.max(1, Math.floor(requestedLimit))) : 5;
    if (!query) return json({ ok: true, users: [] });

    // Escape LIKE metacharacters and the escape character itself. '_' is valid in usernames.
    const escaped = query.replace(/[\\%_]/g, "\\$&");
    const { data, error } = await supabase.from("profiles")
      .select("id,aka,name,avatar_url")
      .eq("is_private", false)
      .not("aka", "is", null)
      .ilike("aka", escaped + "%")
      .neq("id", auth.user.id)
      .order("aka", { ascending: true })
      .limit(limit);
    if (error) {
      console.warn("Comment user search failed:", error.code);
      return json({ ok: false, error: "USER_SEARCH_UNAVAILABLE" }, 503);
    }
    const users = (data ?? []).filter(row => row.aka).map(row => ({
      id: row.id,
      username: row.aka,
      displayName: row.name ?? undefined,
      avatarUrl: row.avatar_url ?? null,
    }));
    return json({ ok: true, users });
  } catch (error) {
    console.error("Comment user search failed:", error);
    return json({ ok: false, error: "USER_SEARCH_UNAVAILABLE" }, 503);
  }
};
