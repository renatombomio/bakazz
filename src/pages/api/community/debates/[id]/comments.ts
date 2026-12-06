import type { APIRoute } from "astro";
import { createSupabaseSsrClient } from "../../../../../lib/supabase-ssr";

export const prerender = false;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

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
  return new Map<string, { id: string; username: string }>((data ?? []).filter((profile) => profile.aka).map((profile) => [String(profile.aka).toLowerCase(), { id: profile.id, username: profile.aka! }] as const));
}

function authorOf(row: any) {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return { id: row.author_id, username: profile?.aka ?? "usuario", ...(profile?.name ? { displayName: profile.name } : {}), avatarUrl: profile?.avatar_url ?? null };
}

function publicComment(row: any, mentionMap: Map<string, { id: string; username: string }>) {
  return {
    id: row.id,
    parentId: row.parent_comment_id,
    author: authorOf(row),
    body: row.status === "removed" ? "" : row.content,
    createdAt: row.created_at,
    replyTo: null,
    mentions: mentionNames(row.content).slice(0, 5).flatMap((name) => {
      const hit = mentionMap.get(name);
      return hit ? [hit] : [];
    }),
  };
}

export const GET: APIRoute = async ({ request, cookies, params }) => {
  const debateId = params.id;
  if (!debateId || !/^[0-9a-f-]{36}$/i.test(debateId)) return json({ ok: false, error: "INVALID_DEBATE" }, 400);
  try {
    const supabase = createSupabaseSsrClient(request, cookies);
    const [{ data: auth }, { data: rows, error }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.from("community_debate_comments")
        .select("id,debate_id,author_id,parent_comment_id,content,status,created_at,profiles!inner(id,aka,name,avatar_url,is_private)")
        .eq("debate_id", debateId).eq("status", "visible").eq("profiles.is_private", false)
        .order("created_at", { ascending: true }).order("id", { ascending: true }).limit(100),
    ]);
    if (error) return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
    const commentsRows = rows ?? [];
    const parentById = new Map(commentsRows.map((row) => [row.id, row.parent_comment_id]));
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
    const mentionMap = await resolveMentions(supabase, commentsRows.map((row) => row.content));
    return json({
      ok: true,
      comments: commentsRows.map((row) => publicComment({ ...row, parent_comment_id: rootParentId(row.parent_comment_id) }, mentionMap)),
      viewerId: auth.user?.id ?? null,
    });
  } catch (error) {
    console.error("Debate comments read failed:", error);
    return json({ ok: false, error: "COMMENTS_UNAVAILABLE" }, 503);
  }
};

export const POST: APIRoute = async ({ request, cookies, params }) => {
  const debateId = params.id;
  if (!debateId || !/^[0-9a-f-]{36}$/i.test(debateId)) return json({ ok: false, error: "INVALID_DEBATE" }, 400);
  let payload: { body?: unknown; content?: unknown; parentId?: unknown; parentCommentId?: unknown; replyToUserId?: unknown };
  try { payload = await request.json(); }
  catch { return json({ ok: false, error: "INVALID_REQUEST" }, 400); }

  let content = typeof payload.body === "string" ? payload.body.trim() : typeof payload.content === "string" ? payload.content.trim() : "";
  const parentValue = payload.parentId ?? payload.parentCommentId ?? null;
  const replyToUserId = payload.replyToUserId ?? null;
  if (!content || Array.from(content).length > 1000) return json({ ok: false, error: "INVALID_CONTENT" }, 400);
  if (parentValue !== null && (typeof parentValue !== "string" || !/^[0-9a-f-]{36}$/i.test(parentValue))) return json({ ok: false, error: "INVALID_PARENT_COMMENT" }, 400);
  if (replyToUserId !== null && (typeof replyToUserId !== "string" || !/^[0-9a-f-]{36}$/i.test(replyToUserId))) return json({ ok: false, error: "INVALID_REPLY_TARGET" }, 400);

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
    let parentAuthorId: string | null = null;
    if (parentValue) {
      const { data: parent, error: parentError } = await supabase.from("community_debate_comments")
        .select("id,debate_id,parent_comment_id,author_id,status")
        .eq("id", parentValue).eq("debate_id", debateId).eq("status", "visible").maybeSingle();
      if (parentError || !parent) return json({ ok: false, error: "PARENT_COMMENT_NOT_FOUND" }, 404);
      parentAuthorId = parent.author_id;
      let cursor = parent;
      const visited = new Set<string>([parent.id]);
      while (cursor.parent_comment_id) {
        if (visited.has(cursor.parent_comment_id)) return json({ ok: false, error: "INVALID_COMMENT_THREAD" }, 400);
        visited.add(cursor.parent_comment_id);
        const { data: ancestor, error: ancestorError } = await supabase.from("community_debate_comments")
          .select("id,debate_id,parent_comment_id,author_id,status").eq("id", cursor.parent_comment_id)
          .eq("debate_id", debateId).eq("status", "visible").maybeSingle();
        if (ancestorError || !ancestor) return json({ ok: false, error: "PARENT_COMMENT_NOT_FOUND" }, 404);
        cursor = ancestor;
      }
      rootCommentId = cursor.id;
    }

    let recipientId = parentAuthorId;
    if (replyToUserId) {
      if (!rootCommentId) return json({ ok: false, error: "REPLY_TARGET_REQUIRES_PARENT" }, 400);
      const { data: targetComments, error: targetError } = await supabase.from("community_debate_comments")
        .select("id,parent_comment_id").eq("debate_id", debateId).eq("author_id", replyToUserId)
        .eq("status", "visible").limit(500);
      if (targetError) return json({ ok: false, error: "REPLY_TARGET_LOOKUP_FAILED" }, 503);
      let targetInThread = false;
      for (const candidate of targetComments ?? []) {
        let cursor = candidate;
        const visited = new Set<string>([candidate.id]);
        while (cursor.parent_comment_id) {
          if (cursor.parent_comment_id === rootCommentId) { targetInThread = true; break; }
          if (visited.has(cursor.parent_comment_id)) break;
          visited.add(cursor.parent_comment_id);
          const { data: ancestor, error: ancestorError } = await supabase.from("community_debate_comments")
            .select("id,parent_comment_id").eq("id", cursor.parent_comment_id).eq("debate_id", debateId)
            .eq("status", "visible").maybeSingle();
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
    if (Array.from(content).length > 1000) return json({ ok: false, error: "INVALID_CONTENT" }, 400);
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count, error: countError } = await supabase.from("community_debate_comments")
      .select("id", { count: "exact", head: true }).eq("author_id", auth.user.id).gte("created_at", since);
    if (countError) return json({ ok: false, error: "RATE_LIMIT_CHECK_FAILED" }, 503);
    if ((count ?? 0) >= 10) return json({ ok: false, error: "RATE_LIMITED" }, 429);

    const { data: inserted, error } = await supabase.from("community_debate_comments").insert({
      debate_id: debateId, author_id: auth.user.id, parent_comment_id: rootCommentId, content, status: "visible",
    }).select("id,debate_id,author_id,parent_comment_id,content,status,created_at,profiles!inner(id,aka,name,avatar_url,is_private)").single();
    if (error || !inserted) return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
    const mentionMap = await resolveMentions(supabase, [inserted.content]);
    if (recipientId && recipientId !== auth.user.id) {
      // Debate reply notifications require the separately reviewed notifications migration.
    }
    return json({ ok: true, comment: publicComment(inserted, mentionMap) }, 201);
  } catch (error) {
    console.error("Debate comment create failed:", error);
    return json({ ok: false, error: "COMMENT_CREATE_FAILED" }, 503);
  }
};
