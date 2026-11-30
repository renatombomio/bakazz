import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { Lang } from "../../i18n";

export type CommentThreadContext = "anime" | "debate";

type ThreadProfile = { id?: string; aka?: string | null; avatar_url?: string | null };
type ThreadComment = {
  id: string;
  user_id: string;
  parent_comment_id: string | null;
  reply_to_user_id?: string | null;
  content: string;
  created_at: string;
  deleted_at?: string | null;
  status?: string;
  profiles?: ThreadProfile | ThreadProfile[] | null;
  reply_to_profile?: ThreadProfile | ThreadProfile[] | null;
};

type ThreadAdapter = {
  load: (contextId: string, lang: Lang) => Promise<{ comments: ThreadComment[]; viewerId: string | null }>;
  publish: (contextId: string, content: string, parentCommentId: string | null) => Promise<void>;
};

const adapters: Record<CommentThreadContext, ThreadAdapter> = {
  anime: {
    async load(contextId) {
      const response = await fetch("/api/anime/comments?animeId=" + encodeURIComponent(contextId), { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error("THREAD_LOAD_FAILED");
      return { comments: payload.comments ?? [], viewerId: payload.viewerId ?? null };
    },
    async publish(contextId, content, parentCommentId) {
      const response = await fetch("/api/anime/comments", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ animeId: Number(contextId), content, ...(parentCommentId ? { parentCommentId } : {}) }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.error || "THREAD_PUBLISH_FAILED");
    },
  },
  debate: {
    async load(contextId) {
      const response = await fetch("/api/community/debates/" + encodeURIComponent(contextId) + "/comments", { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error("THREAD_LOAD_FAILED");
      return { comments: payload.comments ?? [], viewerId: payload.viewerId ?? null };
    },
    async publish(contextId, content, parentCommentId) {
      const response = await fetch("/api/community/debates/" + encodeURIComponent(contextId) + "/comments", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, parentCommentId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.error || "THREAD_PUBLISH_FAILED");
    },
  },
};

function profileOf(value: ThreadComment["profiles"]): ThreadProfile | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export default function CommentThread({ context, contextId, lang = "es", maxLength, allowReplyToReplies = false }: {
  context: CommentThreadContext;
  contextId: string | number;
  lang?: Lang;
  maxLength?: number;
  allowReplyToReplies?: boolean;
}) {
  const en = lang === "en";
  const copy = (es: string, english: string) => en ? english : es;
  const limit = maxLength ?? (context === "anime" ? 500 : 1000);
  const adapter = adapters[context];
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<ThreadComment | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [expandedAll, setExpandedAll] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adapter.load(String(contextId), lang);
      setComments(result.comments);
      setViewerId(result.viewerId);
    } catch {
      setNotice(copy("No se pudieron cargar los comentarios.", "Could not load comments."));
    } finally {
      setLoading(false);
    }
  }, [adapter, contextId, lang]);

  useEffect(() => { void load(); }, [load]);

  const roots = useMemo(() => comments.filter(comment => !comment.parent_comment_id), [comments]);
  const repliesFor = (rootId: string) => comments.filter(comment => comment.parent_comment_id === rootId);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = content.trim();
    if (!value || value.length > limit || busy || !viewerId) return;
    setBusy(true);
    setNotice("");
    try {
      await adapter.publish(String(contextId), value, replyTo?.id ?? null);
      setContent("");
      setReplyTo(null);
      await load();
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setNotice(code === "RATE_LIMITED"
        ? copy("Has alcanzado el límite de comentarios. Espera un minuto.", "Comment limit reached. Wait a minute.")
        : copy("No se pudo publicar. Comprueba la conexión e inténtalo de nuevo.", "Could not publish. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const toggleExpanded = (id: string) => setExpanded(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);

  return (
    <section className="comment-thread" aria-label={copy("Conversación", "Comment thread")}>
      <style>{`
        .comment-thread{display:grid;gap:16px;color:#f2efe9}
        .comment-thread-head{display:flex;align-items:baseline;gap:8px;padding-bottom:10px;border-bottom:1px solid rgba(255,255,255,.1)}
        .comment-thread-head h2{margin:0;font-size:17px;font-weight:600}
        .comment-thread-count,.comment-thread-time,.comment-thread-limit{color:#85818b;font-size:11px}
        .comment-thread-form{display:grid;gap:8px}
        .comment-thread-form textarea{width:100%;min-height:76px;padding:11px 12px;border:1px solid rgba(255,255,255,.13);border-radius:12px;background:#131316;color:#f2efe9;font:inherit;font-size:13px;resize:vertical}
        .comment-thread-form textarea:focus{outline:1px solid rgba(236,72,153,.65);border-color:#ec4899}
        .comment-thread-form footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
        .comment-thread-form button,.comment-thread-action{border:0;border-radius:999px;background:transparent;color:#b8b4bd;padding:6px 10px;font:inherit;font-size:11px;cursor:pointer}
        .comment-thread-form button[type=submit]{background:#ec4899;color:#fff;font-weight:600;padding:8px 14px}
        .comment-thread-form button:disabled{opacity:.45;cursor:wait}
        .comment-thread-list{display:grid;gap:18px}
        .comment-thread-item{display:grid;grid-template-columns:32px minmax(0,1fr);gap:10px;min-width:0}
        .comment-thread-avatar{width:32px;height:32px;border-radius:50%;object-fit:cover;background:#222}
        .comment-thread-avatar-fallback{display:grid;place-items:center;color:#aaa;font-size:12px}
        .comment-thread-body{min-width:0}
        .comment-thread-author{display:flex;align-items:center;gap:8px;margin-bottom:5px}
        .comment-thread-author strong{font-size:12px}
        .comment-thread-body p{margin:0;color:#d0ccd4;font-size:13px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
        .comment-thread-mention{margin-right:5px;color:#f0a2cc;font-weight:700}
        .comment-thread-actions{display:flex;align-items:center;gap:8px;margin-top:7px}
        .comment-thread-replies{display:grid;gap:13px;margin:13px 0 0 8px;padding-left:12px;border-left:1px solid rgba(255,255,255,.12)}
        .comment-thread-replies .comment-thread-item{grid-template-columns:25px minmax(0,1fr);gap:8px}
        .comment-thread-replies .comment-thread-avatar{width:25px;height:25px}
        .comment-thread-notice,.comment-thread-empty{margin:0;color:#99939f;font-size:12px}
      `}</style>
      <header className="comment-thread-head"><h2>{copy("Comentarios", "Comments")}</h2><span className="comment-thread-count">{comments.length}</span></header>
      {viewerId && <form className="comment-thread-form" onSubmit={submit}>
        {replyTo && <p className="comment-thread-limit">{copy("Respondiendo a", "Replying to")} @{profileOf(replyTo.profiles)?.aka ?? copy("usuario", "user")} <button type="button" className="comment-thread-action" onClick={() => setReplyTo(null)}>{copy("Cancelar", "Cancel")}</button></p>}
        <textarea value={content} onChange={event => setContent(event.target.value)} maxLength={limit} placeholder={replyTo ? copy("Escribe una respuesta…", "Write a reply…") : copy("Comparte tu opinión…", "Share your thoughts…")} aria-label={copy("Escribe un comentario", "Write a comment")} />
        <footer><span className="comment-thread-limit">{content.length} / {limit}</span><button type="submit" disabled={busy || !content.trim()}>{busy ? copy("Publicando…", "Posting…") : copy("Publicar", "Post")}</button></footer>
      </form>}
      {notice && <p className="comment-thread-notice" role="status">{notice}</p>}
      {loading ? <p className="comment-thread-empty">{copy("Cargando…", "Loading…")}</p> : roots.length === 0 ? <p className="comment-thread-empty">{copy("Todavía no hay comentarios.", "No comments yet.")}</p> : <div className="comment-thread-list">
        {roots.map(root => {
          const profile = profileOf(root.profiles);
          const replies = repliesFor(root.id);
          const isExpanded = expanded.includes(root.id);
          const showAllReplies = expandedAll.includes(root.id);
          const deleted = Boolean(root.deleted_at || root.status === "removed");
          return <article className="comment-thread-item" key={root.id} id={"comment-" + root.id}>
            {profile?.avatar_url ? <img className="comment-thread-avatar" src={profile.avatar_url} alt="" loading="lazy" /> : <span className="comment-thread-avatar comment-thread-avatar-fallback">{profile?.aka?.slice(0,1).toUpperCase() ?? "?"}</span>}
            <div className="comment-thread-body">
              <div className="comment-thread-author"><strong>@{profile?.aka ?? copy("usuario", "user")}</strong><time className="comment-thread-time">{new Date(root.created_at).toLocaleDateString(en ? "en-GB" : "es-ES", { day:"numeric", month:"short", year:"numeric" })}</time></div>
              <p>{deleted ? copy("Comentario eliminado", "Comment deleted") : root.content}</p>
              {!deleted && viewerId && <div className="comment-thread-actions"><button type="button" className="comment-thread-action" onClick={() => setReplyTo(root)}>{copy("Responder", "Reply")}</button></div>}
              {replies.length > 0 && <><div className="comment-thread-actions"><button type="button" className="comment-thread-action" onClick={() => toggleExpanded(root.id)}>{isExpanded ? copy("Ocultar respuestas", "Hide replies") : replies.length > 2 ? copy(`Ver ${replies.length - 2} respuestas más`, `View ${replies.length - 2} more replies`) : copy("Ver respuestas", "View replies")} ({replies.length})</button></div>
                {isExpanded && <div className="comment-thread-replies">{(showAllReplies ? replies : replies.slice(0, 2)).map(reply => {
                  const replyProfile = profileOf(reply.profiles);
                  const replyDeleted = Boolean(reply.deleted_at || reply.status === "removed");
                  return <article className="comment-thread-item" key={reply.id} id={"comment-" + reply.id}>
                    {replyProfile?.avatar_url ? <img className="comment-thread-avatar" src={replyProfile.avatar_url} alt="" loading="lazy" /> : <span className="comment-thread-avatar comment-thread-avatar-fallback">{replyProfile?.aka?.slice(0,1).toUpperCase() ?? "?"}</span>}
                    <div className="comment-thread-body"><div className="comment-thread-author"><strong>@{replyProfile?.aka ?? copy("usuario", "user")}</strong><time className="comment-thread-time">{new Date(reply.created_at).toLocaleDateString(en ? "en-GB" : "es-ES", { day:"numeric", month:"short", year:"numeric" })}</time></div>
                      <p>{replyDeleted ? copy("Comentario eliminado", "Comment deleted") : <>{reply.reply_to_user_id && <span className="comment-thread-mention">@{profileOf(reply.reply_to_profile)?.aka ?? copy("usuario", "user")}</span>}{reply.content}</>}</p>
                      {!replyDeleted && viewerId && allowReplyToReplies && <div className="comment-thread-actions"><button type="button" className="comment-thread-action" onClick={() => setReplyTo(reply)}>{copy("Responder", "Reply")}</button></div> }
                    </div>
                  </article>;
                })}{replies.length > 2 && <button type="button" className="comment-thread-action" onClick={() => setExpandedAll(current => current.includes(root.id) ? current.filter(value => value !== root.id) : [...current, root.id])}>{showAllReplies ? copy("Mostrar menos", "Show fewer") : copy(`Ver ${replies.length - 2} respuestas más`, `View ${replies.length - 2} more replies`)}</button>}</div>}
              </>}
            </div>
          </article>;
        })}
      </div>}
    </section>
  );
}
