import type { APIRoute } from "astro";
import { createSupabaseSsrClient } from "../../../lib/supabase-ssr";

export const prerender = false;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function validAnimeId(value: string | null) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function mentionNames(content: string): string[] {
  const found = new Set<string>();
  const pattern = /(^|[\\s(])@([A-Za-z0-9._]{1,20})/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) && found.size < 6) found.add(match[2].toLowerCase());
  return [...found];
}

async function resolveMentions(supabase: ReturnType<typeof createSupabaseSsrClient>, contents: string[]) {
  const names = [...new Set(contents.flatMap(mentionNames))];
  if (!names.length) return new Map<string, { id: string; username: string }>();
  const { data } = await supabase.from("profiles").select("id,aka").in("aka", names).eq("is_private", false);
  return new Map<string, { id: string; username: string }>((data ?? []).filter((p) => p.aka).map((p) => [String(p.aka).toLowerCase(), { id: p.id, username: p.aka! }] as const));
}

function authorOf(value: any) {
  const p = Array.isArray(value.profiles) ? value.profiles[0] : value.profiles;
  return { id: value.user_id, username: p?.aka ?? "usuario", ...(p?.name ? { displayName: p.name } : {}), avatarUrl: p?.avatar_url ?? null };
}

export const GET: APIRoute = async ({ request, cookies }) => {
  const url = new URL(request.url);
  const idsParam = url.searchParams.get("ids");
  if (idsParam !== null) {
    const parsedIds = idsParam.split(",").map((value) => validAnimeId(value));
    if (!parsedIds.length || parsedIds.length > 100 || parsedIds.some((id) => id === null)) {
      return json({ ok: false, error: "INVALID_ANIME_IDS" }, 400);
    }
    const animeIds = [...new Set(parsedIds as number[])];
    try {
      const supabase = createSupabaseSsrClient(request, cookies);
      const results = await Promise.all(animeIds.map(async (animeId) => {
        const { count, error } = await supabase.from("anime_comments").select("id", { count: "exact", head: true }).eq("anime_id", animeId);
        if (error) throw error;
        return [String(animeId), count ?? 0] as const;
      }));
      return json({ ok: true, counts: Object.fromEntries(results) });
    } catch (error) {
      console.warn("Anime comment counts read failed:", error);
      return json({ ok: false, error: "COMMENT_COUNTS_UNAVAILABLE" }, 503);
    }
  }

  const animeId = validAnimeId(url.searchParams.get("animeId"));
  if (!animeId) return json({ ok: false, error: "INVALID_ANIME_ID" }, 400);
  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const [{ data: authData }, { data, error }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("anime_comments")
        .select("id,anime_id,user_id,parent_comment_id,content,created_at,profiles!inner(id,aka,name,avatar_url,is_private)")
        .eq("anime_id", animeId).eq("profiles.is_private", false)
        .order("created_at", { ascending: true }).limit(100),
    ]);
    if (error) {
      console.warn("Anime comments read failed:", error.code);
      return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
    }
    const rows = data ?? [];
    const parentById = new Map(rows.map((row) => [row.id, row.parent_comment_id]));
    const rootParentId = (parentId: string | null) => {
      if (!parentId) return null;
      let current = parentId;
      const seen = new Set<string>();
      while (parentById.has(current) && parentById.get(current)) {
        if (seen.has(current)) return null;
        seen.add(current);
        current = parentById.get(current)!;
      }
      return parentById.has(current) ? current : null;
    };
    const mentionMap = await resolveMentions(supabase, rows.map((row) => row.content));
    const commentIds = rows.map((row) => row.id);
    const { data: reactions, error: reactionsError } = commentIds.length
      ? await supabase.from("anime_comment_reactions").select("comment_id,user_id")
          .in("comment_id", commentIds).eq("emoji", "❤️")
      : { data: [], error: null };
    if (reactionsError) return json({ ok: false, error: "COMMENT_LIKES_UNAVAILABLE" }, 503);
    const likeCounts = new Map<string, number>();
    const likedIds = new Set<string>();
    for (const reaction of reactions ?? []) {
      likeCounts.set(reaction.comment_id, (likeCounts.get(reaction.comment_id) ?? 0) + 1);
      if (authData.user?.id === reaction.user_id) likedIds.add(reaction.comment_id);
    }
    const comments = rows.map((row) => ({
      id: row.id,
      parentId: rootParentId(row.parent_comment_id),
      author: authorOf(row),
      body: row.content,
      createdAt: row.created_at,
      replyTo: null,
      mentions: mentionNames(row.content).slice(0, 5).flatMap((name) => {
        const hit = mentionMap.get(name);
        return hit ? [hit] : [];
      }),
      likeCount: likeCounts.get(row.id) ?? 0,
      liked: likedIds.has(row.id),
    }));
    return json({ ok: true, comments, viewerId: authData.user?.id ?? null });
  } catch (error) {
    console.error("Anime comments read failed:", error);
    return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
  }
};

export const POST: APIRoute = async ({ request, cookies }) => {
  let body: { animeId?: unknown; body?: unknown; content?: unknown; parentId?: unknown; parentCommentId?: unknown; replyToUserId?: unknown };
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "INVALID_REQUEST" }, 400); }

  const animeId = Number(body.animeId);
  let content = typeof body.body === "string" ? body.body.trim() : typeof body.content === "string" ? body.content.trim() : "";
  const parentValue = body.parentId ?? body.parentCommentId ?? null;
  const replyToUserId = body.replyToUserId ?? null;
  if (!Number.isInteger(animeId) || animeId <= 0) return json({ ok: false, error: "INVALID_ANIME_ID" }, 400);
  if (!content || Array.from(content).length > 500) return json({ ok: false, error: "INVALID_COMMENT" }, 400);
  if (parentValue !== null && (typeof parentValue !== "string" || !/^[0-9a-f-]{36}$/i.test(parentValue))) return json({ ok: false, error: "INVALID_PARENT_COMMENT" }, 400);
  if (replyToUserId !== null && (typeof replyToUserId !== "string" || !/^[0-9a-f-]{36}$/i.test(replyToUserId))) return json({ ok: false, error: "INVALID_REPLY_TARGET" }, 400);

  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return json({ ok: false, error: "AUTH_REQUIRED" }, 401);

    let rootCommentId: string | null = null;
    let parentAuthorId: string | null = null;
    if (parentValue) {
      const { data: parent, error: parentError } = await supabase.from("anime_comments")
        .select("id,anime_id,user_id,parent_comment_id").eq("id", parentValue).eq("anime_id", animeId).maybeSingle();
      if (parentError || !parent) return json({ ok: false, error: "PARENT_COMMENT_NOT_FOUND" }, 404);
      parentAuthorId = parent.user_id;
      let cursor = parent;
      const visited = new Set<string>([parent.id]);
      while (cursor.parent_comment_id) {
        if (visited.has(cursor.parent_comment_id)) return json({ ok: false, error: "INVALID_COMMENT_THREAD" }, 400);
        visited.add(cursor.parent_comment_id);
        const { data: ancestor, error: ancestorError } = await supabase.from("anime_comments")
          .select("id,anime_id,user_id,parent_comment_id").eq("id", cursor.parent_comment_id)
          .eq("anime_id", animeId).maybeSingle();
        if (ancestorError || !ancestor) return json({ ok: false, error: "PARENT_COMMENT_NOT_FOUND" }, 404);
        cursor = ancestor;
      }
      rootCommentId = cursor.id;
    }

    let recipientId = parentAuthorId;
    if (replyToUserId) {
      if (!rootCommentId) return json({ ok: false, error: "REPLY_TARGET_REQUIRES_PARENT" }, 400);
      const { data: targetComments, error: targetError } = await supabase.from("anime_comments")
        .select("id,parent_comment_id").eq("anime_id", animeId).eq("user_id", replyToUserId).limit(500);
      if (targetError) return json({ ok: false, error: "REPLY_TARGET_LOOKUP_FAILED" }, 503);
      let targetInThread = false;
      for (const candidate of targetComments ?? []) {
        let cursor = candidate;
        const visited = new Set<string>([candidate.id]);
        while (cursor.parent_comment_id) {
          if (cursor.parent_comment_id === rootCommentId) { targetInThread = true; break; }
          if (visited.has(cursor.parent_comment_id)) break;
          visited.add(cursor.parent_comment_id);
          const { data: ancestor, error: ancestorError } = await supabase.from("anime_comments")
            .select("id,parent_comment_id").eq("id", cursor.parent_comment_id).eq("anime_id", animeId).maybeSingle();
          if (ancestorError) return json({ ok: false, error: "REPLY_TARGET_LOOKUP_FAILED" }, 503);
          if (!ancestor) break;
          cursor = ancestor;
        }
        if (targetInThread || cursor.id === rootCommentId) { targetInThread = true; break; }
      }
      if (!targetInThread) return json({ ok: false, error: "REPLY_TARGET_NOT_IN_THREAD" }, 400);
      const { data: targetProfile, error: targetProfileError } = await supabase.from("profiles")
        .select("id,aka,is_private").eq("id", replyToUserId).maybeSingle();
      if (targetProfileError || !targetProfile?.aka || targetProfile.is_private) return json({ ok: false, error: "REPLY_TARGET_UNAVAILABLE" }, 400);
      content = `@${targetProfile.aka} ${content}`;
      recipientId = replyToUserId;
    }

    if (mentionNames(content).length > 5) return json({ ok: false, error: "TOO_MANY_MENTIONS" }, 400);
    if (Array.from(content).length > 500) return json({ ok: false, error: "INVALID_COMMENT" }, 400);
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count, error: rateError } = await supabase.from("anime_comments")
      .select("id", { count: "exact", head: true }).eq("user_id", authData.user.id).gte("created_at", since);
    if (rateError) return json({ ok: false, error: "RATE_LIMIT_CHECK_FAILED" }, 503);
    if ((count ?? 0) >= 10) return json({ ok: false, error: "RATE_LIMITED" }, 429);

    const { data: inserted, error } = await supabase.from("anime_comments").insert({
      anime_id: animeId, user_id: authData.user.id, parent_comment_id: rootCommentId, content,
    }).select("id,anime_id,user_id,parent_comment_id,content,created_at,profiles!inner(id,aka,name,avatar_url,is_private)").single();
    if (error || !inserted) {
      console.warn("Anime comment create failed:", error?.code);
      return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
    }
    const mentionMap = await resolveMentions(supabase, [inserted.content]);
    const created = {
      id: inserted.id, parentId: inserted.parent_comment_id, author: authorOf(inserted),
      body: inserted.content, createdAt: inserted.created_at, replyTo: null,
      mentions: mentionNames(inserted.content).flatMap((name) => {
        const hit = mentionMap.get(name);
        return hit ? [hit] : [];
      }),
    };
    if (recipientId && recipientId !== authData.user.id) {
      const { error: notificationError } = await supabase.from("notifications").insert({
        recipient_id: recipientId, actor_id: authData.user.id, comment_id: inserted.id, type: "comment_reply",
      });
      if (notificationError) console.warn("Reply notification create failed:", notificationError.code);
    }
    return json({ ok: true, comment: created }, 201);
  } catch (error) {
    console.error("Anime comment create failed:", error);
    return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
  }
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  let body: { id?: unknown; content?: unknown };
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "INVALID_REQUEST" }, 400); }

  const id = typeof body.id === "string" ? body.id : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !content || content.length > 1000) {
    return json({ ok: false, error: "INVALID_COMMENT" }, 400);
  }

  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return json({ ok: false, error: "AUTH_REQUIRED" }, 401);

    const { data, error } = await supabase.from("anime_comments")
      .update({ content, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", authData.user.id)
      .select("id")
      .maybeSingle();
    if (error) return json({ ok: false, error: "COMMENT_UPDATE_FAILED" }, 503);
    if (!data) return json({ ok: false, error: "COMMENT_NOT_FOUND" }, 404);
    return json({ ok: true });
  } catch (error) {
    console.error("Anime comment update failed:", error);
    return json({ ok: false, error: "COMMENT_UPDATE_FAILED" }, 503);
  }
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  let body: { id?: unknown };
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "INVALID_REQUEST" }, 400); }

  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: "INVALID_COMMENT_ID" }, 400);

  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return json({ ok: false, error: "AUTH_REQUIRED" }, 401);

    const { data, error } = await supabase.from("anime_comments")
      .delete()
      .eq("id", id)
      .eq("user_id", authData.user.id)
      .select("id")
      .maybeSingle();
    if (error) return json({ ok: false, error: "COMMENT_DELETE_FAILED" }, 503);
    if (!data) return json({ ok: false, error: "COMMENT_NOT_FOUND" }, 404);
    return json({ ok: true });
  } catch (error) {
    console.error("Anime comment delete failed:", error);
    return json({ ok: false, error: "COMMENT_DELETE_FAILED" }, 503);
  }
};
