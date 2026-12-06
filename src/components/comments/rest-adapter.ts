import type { Comment, CommentAdapter, UserHit } from "./CommentThread";

type Context = { base: string; params: Record<string, string>; usersEndpoint?: string };

type RawProfile = { id?: string; aka?: string | null; name?: string | null; avatar_url?: string | null };
type RawComment = {
  id: string;
  parentId?: string | null;
  parent_comment_id?: string | null;
  author?: Comment["author"];
  user_id?: string;
  author_id?: string;
  body?: string;
  content?: string;
  createdAt?: string;
  created_at?: string;
  replyTo?: Comment["replyTo"];
  reply_to_user_id?: string | null;
  reply_to_profile?: RawProfile | RawProfile[] | null;
  mentions?: Comment["mentions"];
  likeCount?: number;
  liked?: boolean;
  profiles?: RawProfile | RawProfile[] | null;
};

function profile(value: RawProfile | RawProfile[] | null | undefined) {
  const item = Array.isArray(value) ? value[0] : value;
  return item ?? null;
}

function normalize(row: RawComment): Comment {
  const author = row.author ?? {
    id: row.user_id ?? row.author_id ?? "",
    username: profile(row.profiles)?.aka ?? "usuario",
    ...(profile(row.profiles)?.name ? { displayName: profile(row.profiles)!.name! } : {}),
    avatarUrl: profile(row.profiles)?.avatar_url ?? null,
  };
  const replyProfile = profile(row.reply_to_profile);
  return {
    id: row.id,
    parentId: row.parentId ?? row.parent_comment_id ?? null,
    author,
    body: row.body ?? row.content ?? "",
    createdAt: row.createdAt ?? row.created_at ?? "",
    ...(row.replyTo ? { replyTo: row.replyTo } : {}),
    ...(row.reply_to_user_id && replyProfile ? {
      replyTo: {
        id: row.reply_to_user_id,
        username: replyProfile.aka ?? "usuario",
        ...(replyProfile.name ? { displayName: replyProfile.name } : {}),
        avatarUrl: replyProfile.avatar_url ?? null,
      },
    } : {}),
    mentions: row.mentions ?? [],
    ...(typeof row.likeCount === "number" ? { likeCount: row.likeCount } : {}),
    ...(typeof row.liked === "boolean" ? { liked: row.liked } : {}),
  };
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || (payload && payload.ok === false)) {
    throw new Error(payload?.error || `HTTP ${response.status}`);
  }
  return payload as T;
}

export function createRestAdapter(options: Context): CommentAdapter {
  const query = new URLSearchParams(options.params).toString();
  const endpoint = query ? `${options.base}?${query}` : options.base;
  const list = async (signal?: AbortSignal): Promise<Comment[]> => {
    const payload = await readJson<{ comments?: RawComment[] }>(await fetch(endpoint, {
      credentials: "same-origin", cache: "no-store", signal,
    }));
    return (payload.comments ?? []).map(normalize);
  };

  return {
    list,
    async create(input) {
      const params = options.params;
      const body: Record<string, unknown> = {
        ...params,
        body: input.body,
        parentId: input.parentId,
        replyToUserId: input.replyToUserId,
        // Legacy aliases keep the adapter usable while the migration/API rollout is staged.
        content: input.body,
        parentCommentId: input.parentId,
      };
      if (params.animeId) body.animeId = Number(params.animeId);
      const payload = await readJson<{ comment?: RawComment; id?: string }>(await fetch(options.base, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }));
      if (payload.comment) return normalize(payload.comment);
      if (payload.id) {
        const comments = await list();
        const created = comments.find(comment => comment.id === payload.id);
        if (created) return created;
      }
      throw new Error("COMMENT_RESPONSE_MISSING");
    },
    async searchUsers(q, signal) {
      const url = new URL(options.usersEndpoint ?? "/api/community/users", window.location.origin);
      url.searchParams.set("q", q);
      url.searchParams.set("limit", "5");
      const payload = await readJson<{ users?: UserHit[] }>(await fetch(url, {
        credentials: "same-origin", cache: "no-store", signal,
      }));
      return payload.users ?? [];
    },
  };
}
