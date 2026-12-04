import type { APIRoute } from "astro";
import { createSupabaseSsrClient } from "../../../../../lib/supabase-ssr";

export const prerender = false;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

export const GET: APIRoute = async ({ request, cookies, params }) => {
  const debateId = params.id;
  if (!debateId || !/^[0-9a-f-]{36}$/i.test(debateId)) return json({ ok: false, error: "INVALID_DEBATE" }, 400);
  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const [{ data: auth }, { data: rows, error }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("community_debate_comments")
        .select("id, debate_id, author_id, parent_comment_id, content, status, created_at, updated_at, profiles!inner(aka,avatar_url,is_private)")
        .eq("debate_id", debateId)
        .eq("profiles.is_private", false)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(100),
    ]);
    if (error) return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
    const comments = (rows ?? []).map(row => ({
      id: row.id,
      user_id: row.author_id,
      parent_comment_id: row.parent_comment_id,
      content: row.status === "removed" ? "" : row.content,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      profiles: row.profiles,
    }));
    return json({ ok: true, comments, viewerId: auth.user?.id ?? null });
  } catch (error) {
    console.error("Debate comments read failed:", error);
    return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
  }
};

export const POST: APIRoute = async ({ request, cookies, params }) => {
  const debateId = params.id;
  if (!debateId || !/^[0-9a-f-]{36}$/i.test(debateId)) return json({ ok: false, error: "INVALID_DEBATE" }, 400);
  let payload: { content?: unknown; parentCommentId?: unknown };
  try { payload = await request.json(); }
  catch { return json({ ok: false, error: "INVALID_REQUEST" }, 400); }
  const content = typeof payload.content === "string" ? payload.content.trim() : "";
  if (!content || Array.from(content).length > 1000) return json({ ok: false, error: "INVALID_CONTENT" }, 400);
  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return json({ ok: false, error: "AUTH_REQUIRED" }, 401);
    const { data: profile, error: profileError } = await supabase.from("profiles")
      .select("id,is_private").eq("id", auth.user.id).maybeSingle();
    if (profileError || !profile || profile.is_private) return json({ ok: false, error: "PUBLIC_PROFILE_REQUIRED" }, 403);
    const { data: debate, error: debateError } = await supabase.from("community_debates")
      .select("id").eq("id", debateId).eq("status", "published").maybeSingle();
    if (debateError || !debate) return json({ ok: false, error: "DEBATE_NOT_FOUND" }, 404);

    let rootCommentId: string | null = null;
    if (payload.parentCommentId !== undefined && payload.parentCommentId !== null) {
      if (typeof payload.parentCommentId !== "string" || !/^[0-9a-f-]{36}$/i.test(payload.parentCommentId)) {
        return json({ ok: false, error: "INVALID_PARENT_COMMENT" }, 400);
      }
      const { data: parent, error: parentError } = await supabase.from("community_debate_comments")
        .select("id, debate_id, parent_comment_id, status")
        .eq("id", payload.parentCommentId).eq("debate_id", debateId).maybeSingle();
      if (parentError || !parent || parent.status !== "visible") return json({ ok: false, error: "PARENT_COMMENT_NOT_FOUND" }, 404);
      rootCommentId = parent.parent_comment_id ?? parent.id;
    }

    // Temporary application-side guard. The approved database function will
    // replace this count/insert pair to serialize concurrent requests.
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count, error: countError } = await supabase.from("community_debate_comments")
      .select("id", { count: "exact", head: true })
      .eq("author_id", auth.user.id).gte("created_at", since);
    if (countError) return json({ ok: false, error: "RATE_LIMIT_CHECK_FAILED" }, 503);
    if ((count ?? 0) >= 10) return json({ ok: false, error: "RATE_LIMITED" }, 429);

    const { data: inserted, error } = await supabase.from("community_debate_comments").insert({
      debate_id: debateId, author_id: auth.user.id, parent_comment_id: rootCommentId, content, status: "visible",
    }).select("id").single();
    if (error || !inserted) return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
    return json({ ok: true, id: inserted.id }, 201);
  } catch (error) {
    console.error("Debate comment create failed:", error);
    return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
  }
};
