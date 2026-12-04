import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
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

function unicodeLength(value: string): number {
  return Array.from(value).length;
}

function relativeDate(value: string, lang: Lang): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "";
  const difference = timestamp - Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (Math.abs(difference) >= 7 * day) {
    return new Date(value).toLocaleDateString(lang === "en" ? "en-GB" : "es-ES", {
      day: "numeric", month: "short", year: "numeric",
    });
  }
  const formatter = new Intl.RelativeTimeFormat(lang === "en" ? "en" : "es", { numeric: "auto" });
  const absolute = Math.abs(difference);
  if (absolute < 60_000) return formatter.format(Math.round(difference / 1000), "second");
  if (absolute < 60 * 60_000) return formatter.format(Math.round(difference / 60_000), "minute");
  if (absolute < day) return formatter.format(Math.round(difference / (60 * 60_000)), "hour");
  return formatter.format(Math.round(difference / day), "day");
}

type EmojiPickerElement = HTMLElement & { dataSource: string; locale: string };

export default function CommentThread({ context, contextId, lang = "es", maxLength, allowReplyToReplies = true }: {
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
  const [visibleReplies, setVisibleReplies] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pickerReady, setPickerReady] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiHostRef = useRef<HTMLDivElement>(null);
  const emojiPickerRef = useRef<EmojiPickerElement | null>(null);
  const composerRef = useRef<HTMLFormElement>(null);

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

  useEffect(() => {
    if (!replyTo) return;
    requestAnimationFrame(() => {
      textareaRef.current?.focus({ preventScroll: true });
      composerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, [replyTo]);

  useEffect(() => {
    if (!replyTo || typeof window === "undefined") return;
    const viewport = window.visualViewport;
    const update = () => {
      if (!viewport || !composerRef.current) return;
      const keyboardHeight = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      composerRef.current.style.bottom = keyboardHeight > 120 ? `${keyboardHeight}px` : "0px";
    };
    update();
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      if (composerRef.current) composerRef.current.style.bottom = "";
    };
  }, [replyTo]);

  useEffect(() => {
    if (!emojiOpen) {
      emojiPickerRef.current?.remove();
      emojiPickerRef.current = null;
      setPickerReady(false);
      return;
    }
    if (!emojiHostRef.current || emojiPickerRef.current) return;
    let active = true;
    void import("emoji-picker-element").then(({ Picker }) => {
      if (!active || !emojiHostRef.current) return;
      const picker = new Picker({
        locale: en ? "en" : "es",
        dataSource: `/emoji-data/${en ? "en" : "es"}/data.json`,
      }) as EmojiPickerElement;
      picker.classList.add("comment-thread-emoji-picker");
      picker.addEventListener("emoji-click", ((event: Event) => {
        const emoji = (event as CustomEvent<{ unicode?: string }>).detail?.unicode;
        if (emoji) insertText(emoji);
      }) as EventListener);
      emojiHostRef.current.appendChild(picker);
      emojiPickerRef.current = picker;
      setPickerReady(true);
    }).catch(() => setNotice(copy("No se pudo cargar el selector de emojis.", "Could not load the emoji picker.")));
    return () => { active = false; };
  }, [emojiOpen, en]);

  useEffect(() => {
    if (!emojiOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setEmojiOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [emojiOpen]);

  const roots = useMemo(() => comments.filter(comment => !comment.parent_comment_id), [comments]);
  const repliesFor = (rootId: string) => comments.filter(comment => comment.parent_comment_id === rootId);
  const insertText = (text: string) => {
    const field = textareaRef.current;
    const start = field?.selectionStart ?? content.length;
    const end = field?.selectionEnd ?? content.length;
    const next = content.slice(0, start) + text + content.slice(end);
    if (unicodeLength(next) > limit) return;
    setContent(next);
    requestAnimationFrame(() => {
      if (!field) return;
      field.focus();
      field.setSelectionRange(start + text.length, start + text.length);
      resizeComposer();
    });
  };
  const resizeComposer = () => {
    const field = textareaRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 4 * 22 + 22)}px`;
  };
  const changeContent = (value: string) => {
    if (unicodeLength(value) > limit) return;
    setContent(value);
    requestAnimationFrame(resizeComposer);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = content.trim();
    if (!value || unicodeLength(value) > limit || busy || !viewerId) return;
    setBusy(true);
    setNotice("");
    try {
      await adapter.publish(String(contextId), value, replyTo?.id ?? null);
      setContent("");
      setReplyTo(null);
      setEmojiOpen(false);
      if (textareaRef.current) textareaRef.current.style.height = "";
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
  const setReplyTarget = (comment: ThreadComment) => {
    if (comment.parent_comment_id && !allowReplyToReplies) return;
    setReplyTo(comment);
    setContent("");
    setEmojiOpen(false);
  };
  const showMoreReplies = (rootId: string) => setVisibleReplies(current => ({
    ...current,
    [rootId]: (current[rootId] ?? 2) + 5,
  }));
  const cancelReply = () => {
    setReplyTo(null);
    setContent("");
    setEmojiOpen(false);
    if (textareaRef.current) textareaRef.current.style.height = "";
  };
  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };
  const composerPlaceholder = replyTo
    ? copy("Escribe una respuesta…", "Write a reply…")
    : copy("Escribe un comentario", "Write a comment");

  const composerFields = (
    <>
      <textarea
        ref={textareaRef}
        rows={1}
        value={content}
        onChange={event => changeContent(event.target.value)}
        onKeyDown={handleTextareaKeyDown}
        placeholder={composerPlaceholder}
        aria-label={composerPlaceholder}
      />
      <button type="button" className="comment-thread-emoji-trigger" aria-label={copy("Elegir emoji", "Choose emoji")} aria-expanded={emojiOpen} onClick={() => setEmojiOpen(value => !value)}>☺</button>
    </>
  );

  return (
    <section className="comment-thread" aria-label={copy("Conversación", "Comment thread")}>
      <style>{`
        .comment-thread{display:grid;gap:18px;color:#f2efe9;--thread-muted:#99949f}
        .comment-thread-head{display:flex;align-items:center;gap:10px;min-height:42px}
        .comment-thread-head h2{margin:0;font-size:24px;line-height:1.15;font-weight:700;letter-spacing:-.035em}
        .comment-thread-count{color:#99949f;font-size:16px}
        .comment-thread-form{display:flex;align-items:center;gap:10px;min-width:0}
        .comment-thread-input-wrap{display:flex;align-items:center;gap:8px;flex:1;min-width:0;min-height:56px;padding:0 12px 0 16px;border:1px solid transparent;border-radius:999px;background:#17171b}
        .comment-thread-input-wrap:focus-within{border:2px solid #ec4899;padding-left:15px;padding-right:11px;outline:none;box-shadow:none}
        .comment-thread-form textarea,.comment-thread-reply-form textarea{display:block;flex:1;width:100%;min-width:0;min-height:24px;max-height:110px;padding:0;border:0;outline:0;resize:none;overflow-y:auto;background:transparent;color:#f2efe9;font:inherit;font-size:16px;line-height:22px}
        .comment-thread-form textarea::placeholder,.comment-thread-reply-form textarea::placeholder{color:#85818b}
        .comment-thread-emoji-trigger{display:grid;place-items:center;flex:0 0 56px;width:56px;height:56px;border:0;border-radius:50%;background:#1b1b20;color:#d4d0d8;font-size:25px;cursor:pointer}
        .comment-thread-emoji-trigger:focus-visible,.comment-thread-action:focus-visible,.comment-thread-send:focus-visible{outline:2px solid #ec4899;outline-offset:2px}
        .comment-thread-list{display:grid;gap:24px}
        .comment-thread-item{display:grid;grid-template-columns:52px minmax(0,1fr);gap:13px;min-width:0;padding:0;border-radius:16px;scroll-margin-bottom:180px}
        .comment-thread-item.is-reply-target{background:#131317;padding:12px;margin:-12px}
        .comment-thread-avatar{width:50px;height:50px;border-radius:50%;object-fit:cover;background:#292930}
        .comment-thread-avatar-fallback{display:grid;place-items:center;color:#d2ced7;font-size:19px;font-weight:600}
        .comment-thread-body{min-width:0}
        .comment-thread-author{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px;margin:0 0 5px}
        .comment-thread-author strong{font-size:14.5px;line-height:1.3;font-weight:700;color:#f4f1f5}
        .comment-thread-time{color:#85818b;font-size:13px;line-height:1.3}
        .comment-thread-body>p{margin:0;color:#e0dce4;font-size:15px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
        .comment-thread-mention{margin-right:5px;color:#f4f1f5;font-weight:700}
        .comment-thread-actions{display:flex;align-items:center;gap:10px;margin-top:5px;min-height:44px}
        .comment-thread-action{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin-left:-10px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:#a6a1ac;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
        .comment-thread-more{color:#f2efe9;font-weight:700;margin-left:0;padding-left:0}
        .comment-thread-replies{display:grid;gap:12px;margin:5px 0 0 20px;padding:0 0 0 30px;border-left:2px solid #242329}
        .comment-thread-replies .comment-thread-item{grid-template-columns:38px minmax(0,1fr);gap:10px;padding:0;border-radius:16px}
        .comment-thread-replies .comment-thread-item.is-reply-target{background:#131317;padding:0;margin:0}
        .comment-thread-replies .comment-thread-avatar{width:36px;height:36px}
        .comment-thread-replies .comment-thread-avatar-fallback{font-size:14px}
        .comment-thread-notice,.comment-thread-empty{margin:0;color:#99939f;font-size:13px}
        .comment-thread-limit{color:#99949f;font-size:12px}
        .comment-thread-reply-form{position:fixed;z-index:60;left:50%;bottom:0;transform:translateX(-50%);display:grid;gap:12px;width:min(640px,100%);padding:14px 16px calc(14px + env(safe-area-inset-bottom));border-top:1px solid #242228;border-radius:22px 22px 0 0;background:#111114;box-shadow:none}
        .comment-thread-replying{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:24px;color:#a9a4ae;font-size:14px}
        .comment-thread-replying strong{color:#f4f1f5;font-weight:700}
        .comment-thread-cancel{flex:0 0 36px;width:36px;height:36px;border:0;background:transparent;color:#aaa5af;font-size:23px;cursor:pointer}
        .comment-thread-reply-controls{display:flex;align-items:center;gap:10px;min-width:0}
        .comment-thread-reply-input{display:flex;align-items:center;gap:8px;flex:1;min-width:0;min-height:56px;padding:10px 12px 10px 16px;border-radius:999px;background:#1b1b20}
        .comment-thread-reply-input:focus-within{outline:2px solid #ec4899;outline-offset:0}
        .comment-thread-send{flex:0 0 auto;min-width:90px;min-height:56px;padding:0 22px;border:0;border-radius:999px;background:#ec4899;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
        .comment-thread-send:disabled{background:#29282e;color:#85818b;opacity:1;cursor:not-allowed}
        .comment-thread-input-wrap .comment-thread-emoji-trigger,.comment-thread-reply-input .comment-thread-emoji-trigger{flex:0 0 40px;width:40px;height:40px;background:transparent;font-size:23px}
        .comment-thread{width:100%;max-width:100%;min-width:0;overflow-x:clip;box-sizing:border-box}
        .comment-thread *{box-sizing:border-box}
        .comment-thread-list,.comment-thread-root-group,.comment-thread-item,.comment-thread-body{min-width:0;max-width:100%}
        .comment-thread-emoji-backdrop{position:fixed;z-index:80;inset:0;background:rgba(0,0,0,.62)}
        .comment-thread-emoji-sheet{position:fixed;z-index:81;left:50%;bottom:0;transform:translateX(-50%);width:min(640px,100%);max-height:min(72dvh,620px);padding:16px 14px calc(14px + env(safe-area-inset-bottom));overflow:hidden;border-radius:22px 22px 0 0;background:#131317}
        .comment-thread-emoji-sheet header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
        .comment-thread-emoji-sheet h3{margin:0;font-size:17px;font-weight:700}
        .comment-thread-emoji-sheet header button{width:40px;height:40px;border:0;background:transparent;color:#b9b4be;font-size:22px}
        .comment-thread-emoji-host{height:min(52dvh,470px);overflow:hidden}
        .comment-thread-emoji-picker{width:100%;height:100%;max-width:none;--background:#131317;--border-color:#292830;--input-border-color:#34313a;--input-font-color:#f2efe9;--input-placeholder-color:#85818b;--outline-color:#ec4899;--indicator-color:#ec4899;--category-icon-size:20px;--emoji-size:27px}
        @media(min-width:700px){.comment-thread-reply-form{bottom:16px;border:1px solid #292830;border-radius:20px}.comment-thread-emoji-sheet{bottom:16px;border:1px solid #292830;border-radius:22px}}
        @media(max-width:480px){.comment-thread-item{grid-template-columns:42px minmax(0,1fr);gap:10px}.comment-thread-avatar{width:40px;height:40px}.comment-thread-list{gap:22px}.comment-thread-replies .comment-thread-item{grid-template-columns:34px minmax(0,1fr)}.comment-thread-replies .comment-thread-avatar{width:32px;height:32px}.comment-thread-reply-form{gap:8px}.comment-thread-send{min-width:82px;padding-inline:16px}}
        @media(prefers-reduced-motion:reduce){.comment-thread *{scroll-behavior:auto!important;transition:none!important}}
      `}</style>

      <header className="comment-thread-head">
        <h2>{copy("Comentarios", "Comments")}</h2>
        <span className="comment-thread-count">{comments.length}</span>
      </header>

      {viewerId && !replyTo && <form className="comment-thread-form" onSubmit={submit}>
        <div className="comment-thread-input-wrap">
          <textarea
            ref={textareaRef}
            rows={1}
            value={content}
            onChange={event => changeContent(event.target.value)}
            onKeyDown={handleTextareaKeyDown}
            placeholder={copy("Escribe un comentario", "Write a comment")}
            aria-label={copy("Escribe un comentario", "Write a comment")}
          />
          <button type="button" className="comment-thread-emoji-trigger" aria-label={copy("Elegir emoji", "Choose emoji")} aria-expanded={emojiOpen} onClick={() => setEmojiOpen(value => !value)}>☺</button>
        </div>
        <button type="submit" className="comment-thread-send" disabled={busy || !content.trim()}>{busy ? copy("Enviando…", "Sending…") : copy("Enviar", "Send")}</button>
        {unicodeLength(content) >= Math.ceil(limit * 0.8) && <span className="comment-thread-limit">{unicodeLength(content)} / {limit}</span>}
      </form>}

      {notice && <p className="comment-thread-notice" role="status">{notice}</p>}
      {loading ? <p className="comment-thread-empty">{copy("Cargando…", "Loading…")}</p> : roots.length === 0 ? <p className="comment-thread-empty">{copy("Todavía no hay comentarios.", "No comments yet.")}</p> : <div className="comment-thread-list">
        {roots.map(root => {
          const profile = profileOf(root.profiles);
          const replies = repliesFor(root.id);
          const deleted = Boolean(root.deleted_at || root.status === "removed");
          const isRootTarget = replyTo?.id === root.id;
          const visibleCount = visibleReplies[root.id] ?? 2;
          return <div className="comment-thread-root-group" key={root.id}>
            <article className={`comment-thread-item${isRootTarget ? " is-reply-target" : ""}`} id={"comment-" + root.id}>
              {profile?.avatar_url ? <img className="comment-thread-avatar" src={profile.avatar_url} alt="" loading="lazy" /> : <span className="comment-thread-avatar comment-thread-avatar-fallback">{profile?.aka?.slice(0,1).toUpperCase() ?? "?"}</span>}
              <div className="comment-thread-body">
                <div className="comment-thread-author"><strong>{profile?.aka ?? copy("usuario", "user")}</strong><time className="comment-thread-time">{relativeDate(root.created_at, lang)}</time></div>
                <p>{deleted ? copy("Comentario eliminado", "Comment deleted") : root.content}</p>
                {!deleted && viewerId && <div className="comment-thread-actions"><button type="button" className="comment-thread-action" onClick={() => setReplyTarget(root)}>{copy("Responder", "Reply")}</button></div>}
              </div>
            </article>
            {replies.length > 0 && <div className="comment-thread-replies">
              {replies.slice(0, visibleCount).map(reply => {
                const replyProfile = profileOf(reply.profiles);
                const replyDeleted = Boolean(reply.deleted_at || reply.status === "removed");
                const isReplyTarget = replyTo?.id === reply.id;
                return <article className={`comment-thread-item${isReplyTarget ? " is-reply-target" : ""}`} key={reply.id} id={"comment-" + reply.id}>
                  {replyProfile?.avatar_url ? <img className="comment-thread-avatar" src={replyProfile.avatar_url} alt="" loading="lazy" /> : <span className="comment-thread-avatar comment-thread-avatar-fallback">{replyProfile?.aka?.slice(0,1).toUpperCase() ?? "?"}</span>}
                  <div className="comment-thread-body">
                    <div className="comment-thread-author"><strong>{replyProfile?.aka ?? copy("usuario", "user")}</strong><time className="comment-thread-time">{relativeDate(reply.created_at, lang)}</time></div>
                    <p>{replyDeleted ? copy("Comentario eliminado", "Comment deleted") : <>{reply.reply_to_user_id && <span className="comment-thread-mention">@{profileOf(reply.reply_to_profile)?.aka ?? copy("usuario", "user")}</span>}{reply.content}</>}</p>
                    {!replyDeleted && viewerId && allowReplyToReplies && <div className="comment-thread-actions"><button type="button" className="comment-thread-action" onClick={() => setReplyTarget(reply)}>{copy("Responder", "Reply")}</button></div>}
                  </div>
                </article>;
              })}
              {replies.length > visibleCount && <button type="button" className="comment-thread-action comment-thread-more" onClick={() => showMoreReplies(root.id)}>{copy(`Ver ${Math.min(5, replies.length - visibleCount)} respuestas más`, `View ${Math.min(5, replies.length - visibleCount)} more replies`)}</button>}
            </div>}
          </div>;
        })}
      </div>}

      {viewerId && replyTo && <form ref={composerRef} className="comment-thread-reply-form" onSubmit={submit}>
        <div className="comment-thread-replying">
          <span>{copy("Respondiendo a", "Replying to")} <strong>@{profileOf(replyTo.profiles)?.aka ?? copy("usuario", "user")}</strong></span>
          <button type="button" className="comment-thread-cancel" aria-label={copy("Cancelar respuesta", "Cancel reply")} onClick={cancelReply}>×</button>
        </div>
        <div className="comment-thread-reply-controls">
          <div className="comment-thread-reply-input">{composerFields}</div>
          <button type="submit" className="comment-thread-send" disabled={busy || !content.trim()}>{busy ? copy("Enviando…", "Sending…") : copy("Enviar", "Send")}</button>
        </div>
        {unicodeLength(content) >= Math.ceil(limit * 0.8) && <span className="comment-thread-limit">{unicodeLength(content)} / {limit}</span>}
      </form>}

      {emojiOpen && <><button type="button" className="comment-thread-emoji-backdrop" aria-label={copy("Cerrar selector", "Close emoji picker")} onClick={() => setEmojiOpen(false)} /><section className="comment-thread-emoji-sheet" role="dialog" aria-modal="true" aria-label={copy("Seleccionar emoji", "Choose an emoji")}>
        <header><h3>{copy("Emoji", "Emoji")}</h3><button type="button" onClick={() => setEmojiOpen(false)} aria-label={copy("Cerrar", "Close")}>×</button></header>
        <div className="comment-thread-emoji-host" ref={emojiHostRef} />
        {!pickerReady && <p className="comment-thread-empty">{copy("Cargando emojis…", "Loading emoji…")}</p>}
      </section></>}
    </section>
  );
}
