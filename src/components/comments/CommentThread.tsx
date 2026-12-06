import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import {
  applyMention, buildThread, codePointLength, findMentionQuery, nameOf, participantsOf, rootIdOf, splitMentions, timeAgo,
} from "./lib";
import type { Author, Comment, UserHit } from "./lib";
import "./comment-thread.css";

export type { Author, Comment, UserHit } from "./lib";

/* ───────────── Contrato con tu backend (un adaptador por contexto: fichas, debates) ───────────── */
export interface CommentAdapter {
  /** Lista plana de todos los comentarios del contexto, en cualquier orden. */
  list(signal?: AbortSignal): Promise<Comment[]>;
  /**
   * El servidor valida, ANTEPONE «@destinatario » al texto cuando llega replyToUserId, extrae y valida
   * las menciones y devuelve el comentario ya guardado (con `mentions` resueltos).
   */
  create(input: { body: string; parentId: string | null; replyToUserId: string | null }): Promise<Comment>;
  /** Búsqueda de usuarios existentes por prefijo de usuario. Solo datos públicos. */
  searchUsers(query: string, signal?: AbortSignal): Promise<UserHit[]>;
  /** Opcional: si existe, se muestra el corazón con contador (rosa solo cuando está marcado). */
  toggleLike?(commentId: string): Promise<{ liked: boolean; count: number }>;
}

export interface Labels {
  title: string;
  placeholderComment: string;
  placeholderReply: string;
  reply: string;
  send: string;
  cancel: string;
  login: string;
  empty: string;
  error: string;
  loadError: string;
  retry: string;
  emoji: string;
  mention: string;
  like: string;
  showReplies: (n: number) => string;
  hideReplies: string;
}

export const LABELS_ES: Labels = {
  title: "Comentarios",
  placeholderComment: "Escribe un comentario",
  placeholderReply: "Añadir una respuesta…",
  reply: "Responder",
  send: "Enviar",
  cancel: "Cancelar",
  login: "Iniciar sesión",
  empty: "Todavía no hay comentarios",
  error: "No se pudo enviar. Inténtalo de nuevo.",
  loadError: "No se pudieron cargar los comentarios.",
  retry: "Reintentar",
  emoji: "Emoticonos",
  mention: "Mencionar",
  like: "Me gusta",
  showReplies: (n) => (n === 1 ? "Ver 1 respuesta" : `Ver ${n} respuestas`),
  hideReplies: "Ocultar respuestas",
};

export const LABELS_EN: Labels = {
  title: "Comments",
  placeholderComment: "Write a comment",
  placeholderReply: "Add a reply…",
  reply: "Reply",
  send: "Send",
  cancel: "Cancel",
  login: "Log in",
  empty: "No comments yet",
  error: "Couldn't send. Please try again.",
  loadError: "Couldn't load comments.",
  retry: "Retry",
  emoji: "Emoji",
  mention: "Mention",
  like: "Like",
  showReplies: (n) => (n === 1 ? "View 1 reply" : `View ${n} replies`),
  hideReplies: "Hide replies",
};

export interface CommentThreadProps {
  adapter: CommentAdapter;
  me: Author | null;
  labels?: Partial<Labels>;
  locale?: "es" | "en";
  /** 500 en fichas, 1000 en debates. */
  maxChars?: number;
  profileHref?: (username: string) => string;
  /** Datos de emojis alojados en tu dominio. */
  emojiDataSource?: string;
  onRequireLogin?: () => void;
  /** Oculta el título interno (para usar pestañas externas). */
  hideTitle?: boolean;
  /** Avisa del total de comentarios, solo cuando ya se han cargado. */
  onCountChange?: (count: number) => void;
  /** «tiktok»: hora + Responder en la misma línea, corazón a la derecha, campo de comentario fijo abajo. */
  look?: "bakazz" | "tiktok";
}

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

/* ───────────── Avatar ───────────── */
const TINTS = ["#6d28d9", "#0e7490", "#b45309", "#047857", "#be123c", "#334155"];
function Avatar({ user, size }: { user: Author; size: number }) {
  const [broken, setBroken] = useState(false);
  const tint = TINTS[[...user.id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % TINTS.length];
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  if (user.avatarUrl && !broken) {
    return <img className="ct-av" style={style} src={user.avatarUrl} alt="" onError={() => setBroken(true)} />;
  }
  return (
    <span className="ct-av ct-av-fallback" style={{ ...style, background: tint }} aria-hidden="true">
      {nameOf(user).slice(0, 2).toUpperCase()}
    </span>
  );
}

/* ───────────── Iconos ───────────── */
const Svg = ({ children, size = 24 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const EmojiIcon = ({ size = 24 }: { size?: number }) => (
  <Svg size={size}><circle cx="12" cy="12" r="9" /><path d="M8.5 14c.9 1.3 2 2 3.5 2s2.6-.7 3.5-2" /><circle cx="9" cy="10" r=".6" fill="currentColor" /><circle cx="15" cy="10" r=".6" fill="currentColor" /></Svg>
);
const AtIcon = () => (<Svg><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></Svg>);
const SendIcon = () => (<Svg size={20}><path d="M12 19V5M5 12l7-7 7 7" /></Svg>);
const XIcon = () => (<Svg size={20}><path d="M5 5l14 14M19 5L5 19" /></Svg>);
const HeartIcon = ({ filled }: { filled: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

/* ───────────── Selector de emojis (carga perezosa, datos propios) ───────────── */
function EmojiPanel({ onPick, dataSource, locale }: { onPick: (e: string) => void; dataSource: string; locale: string }) {
  const host = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    let alive = true;
    let el: HTMLElement | null = null;
    Promise.all([
      import("emoji-picker-element"),
      locale === "es" ? import("emoji-picker-element/i18n/es").then((m) => m.default) : Promise.resolve(undefined),
    ]).then(([{ Picker }, i18n]) => {
      if (!alive || !host.current) return;
      const p = new Picker({ dataSource, locale, ...(i18n ? { i18n } : {}) });
      p.classList.add("dark");
      p.addEventListener("emoji-click", (ev: Event) => pick.current((ev as CustomEvent).detail.unicode));
      host.current.appendChild(p);
      el = p;
    });
    return () => {
      alive = false;
      el?.remove();
    };
  }, [dataSource, locale]);
  return <div className="ct-emoji" ref={host} />;
}

/* ───────────── Compositor ─────────────
   root  → comentario nuevo: avatar + campo con línea fina (arriba, en la página).
   reply → respuesta en línea tipo TikTok: píldora con @ y emoticono dentro, botón redondo de enviar y ✕.
           NO muestra el @ del destinatario: se da por hecho; el servidor lo antepone al guardar. */
interface ComposerProps {
  me: Author;
  variant: "root" | "reply";
  target?: Author | null; // a quién se responde (solo se envía su id)
  adapter: CommentAdapter;
  participants: Author[];
  labels: Labels;
  maxChars: number;
  locale: string;
  emojiDataSource: string;
  onSubmit: (input: { body: string; replyToUserId: string | null }) => Promise<void>;
  onCancel?: () => void;
  look?: "bakazz" | "tiktok";
}

function Composer(p: ComposerProps) {
  const { me, variant, adapter, labels, maxChars } = p;
  const replyToId = p.target?.id ?? null;
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sg, setSg] = useState<UserHit[]>([]);
  const [sgIdx, setSgIdx] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const mq = useMemo(() => findMentionQuery(text, caret), [text, caret]);

  // Altura automática; el scroll (máx. 4 líneas) lo hace el contenedor
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  // Respuesta: foco + dejar el campo visible sobre el teclado
  useEffect(() => {
    if (variant !== "reply") return;
    const reveal = () => rowRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    ta.current?.focus({ preventScroll: true });
    const t = setTimeout(reveal, 60);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", reveal);
    return () => {
      clearTimeout(t);
      vv?.removeEventListener("resize", reveal);
    };
  }, [variant]);

  // Sugerencias de menciones: primero quienes ya participan (inmediato), luego el servidor (200 ms)
  useEffect(() => {
    if (!mq) {
      setSg([]);
      return;
    }
    const q = mq.query.toLowerCase();
    const local = p.participants
      .filter((u) => u.username.toLowerCase().startsWith(q) || nameOf(u).toLowerCase().startsWith(q))
      .slice(0, 5);
    setSg(local);
    setSgIdx(0);
    if (q.length < 1) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      adapter
        .searchUsers(q, ctrl.signal)
        .then((remote) => {
          const seen = new Set(local.map((u) => u.id));
          setSg([...local, ...remote.filter((u) => u.id !== me.id && !seen.has(u.id))].slice(0, 5));
        })
        .catch(() => {});
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [mq?.query, mq?.start]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = text.trim();
  const len = codePointLength(text);
  const canSend = body.length > 0 && len <= maxChars && !sending;
  const left = maxChars - len;

  const insertAt = useCallback((s: string) => {
    const el = ta.current;
    const a = el?.selectionStart ?? text.length;
    const b = el?.selectionEnd ?? text.length;
    setText(text.slice(0, a) + s + text.slice(b));
    const pos = a + s.length;
    setCaret(pos);
    requestAnimationFrame(() => el?.setSelectionRange(pos, pos));
  }, [text]);

  const insertAtSign = () => {
    const el = ta.current;
    const before = text.slice(0, el?.selectionStart ?? text.length);
    insertAt(`${before.length === 0 || /\s$/.test(before) ? "" : " "}@`);
    requestAnimationFrame(() => el?.focus());
  };

  const chooseMention = (u: UserHit) => {
    if (!mq) return;
    const r = applyMention(text, caret, mq.start, u.username);
    setText(r.text);
    setCaret(r.caret);
    setSg([]);
    requestAnimationFrame(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(r.caret, r.caret);
    });
  };

  const submit = async () => {
    if (!canSend) return;
    setSending(true);
    setError("");
    try {
      await p.onSubmit({ body, replyToUserId: replyToId });
      setText("");
      setEmojiOpen(false);
      if (variant === "root") setFocused(false);
    } catch {
      setError(labels.error);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (sg.length && mq) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSgIdx((i) => (i + 1) % sg.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSgIdx((i) => (i - 1 + sg.length) % sg.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); chooseMention(sg[sgIdx]); return; }
      if (e.key === "Escape") { e.preventDefault(); setSg([]); return; }
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); return; }
    if (e.key === "Escape" && p.onCancel) { e.preventDefault(); p.onCancel(); }
  };

  const placeholder = variant === "reply" ? labels.placeholderReply : labels.placeholderComment;
  const textarea = (
    <textarea
      ref={ta}
      rows={1}
      value={text}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart); }}
      onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
      onFocus={() => setFocused(true)}
      onKeyDown={onKeyDown}
    />
  );

  const extras = (
    <>
      {variant === "reply" && left <= 50 && <p className={cx("ct-count", left < 0 && "ct-over")}>{left}</p>}
      {error && <p className="ct-error" role="alert">{error}</p>}
      {emojiOpen && <EmojiPanel dataSource={p.emojiDataSource} locale={p.locale} onPick={insertAt} />}
      {sg.length > 0 && mq && (
        <ul className="ct-suggest" role="listbox">
          {sg.map((u, i) => {
            const n = nameOf(u);
            const hit = n.toLowerCase().startsWith(mq.query.toLowerCase()) ? mq.query.length : 0;
            return (
              <li key={u.id} role="option" aria-selected={i === sgIdx} className={cx(i === sgIdx && "is-active")}
                onMouseDown={(e) => { e.preventDefault(); chooseMention(u); }}>
                <Avatar user={u} size={32} />
                <b><span>{n.slice(0, hit)}</span><s>{n.slice(hit)}</s></b>
                <i>@{u.username}</i>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  if (variant === "reply" || p.look === "tiktok") {
    return (
      <div className={cx("ct-item", variant === "reply" ? "ct-composer-row" : "ct-compose-root ct-compose-pill")} ref={rowRef}>
        {variant === "root" && <Avatar user={me} size={36} />}
        <div className="ct-main">
          <div className="ct-row">
            <div className="ct-pill">
              <div className="ct-input">{textarea}</div>
              <button type="button" className="ct-pill-btn" aria-label={labels.mention}
                onMouseDown={(e) => e.preventDefault()} onClick={insertAtSign}><AtIcon /></button>
              <button type="button" className="ct-pill-btn ct-emoji-btn" aria-label={labels.emoji} aria-pressed={emojiOpen}
                onMouseDown={(e) => e.preventDefault()} onClick={() => setEmojiOpen((o) => !o)}><EmojiIcon /></button>
            </div>
            <button type="button" className={cx("ct-send-circle", canSend && "is-on")} disabled={!canSend}
              aria-label={labels.send} onClick={submit}><SendIcon /></button>
            {p.onCancel && <button type="button" className="ct-x" aria-label={labels.cancel} onClick={p.onCancel}><XIcon /></button>}
          </div>
          {extras}
        </div>
      </div>
    );
  }

  const active = focused || text.length > 0;
  return (
    <div className="ct-item ct-compose-root" ref={rowRef}>
      <Avatar user={me} size={34} />
      <div className="ct-main">
        <div className="ct-field">{textarea}</div>
        {active && (
          <div className="ct-actions">
            <button type="button" className="ct-icon-btn" aria-label={labels.emoji} aria-pressed={emojiOpen}
              onMouseDown={(e) => e.preventDefault()} onClick={() => setEmojiOpen((o) => !o)}><EmojiIcon size={22} /></button>
            <div className="ct-right">
              {left <= 50 && <span className={cx("ct-count-inline", left < 0 && "ct-over")}>{left}</span>}
              <button type="button" className={cx("ct-text-btn ct-send", canSend && "is-on")} disabled={!canSend} onClick={submit}>
                {labels.send}
              </button>
            </div>
          </div>
        )}
        {extras}
      </div>
    </div>
  );
}

/* ───────────── Un comentario (raíz o respuesta) ───────────── */
function Body({ c, profileHref }: { c: Comment; profileHref?: (u: string) => string }) {
  const parts = splitMentions(c.body, c.mentions);
  const link = (name: string, key: string, href?: string): ReactNode =>
    href ? <a key={key} className="ct-mention" href={href}>{name}</a> : <span key={key} className="ct-mention">{name}</span>;
  return (
    <p className="ct-body">
      {c.replyTo && <>{link(`@${nameOf(c.replyTo)}`, "rt", profileHref?.(c.replyTo.username))}{" "}</>}
      {parts.map((s, i) => (s.type === "text" ? s.value : link(s.value, String(i), profileHref?.(s.username))))}
    </p>
  );
}

function Item({ c, isReply, tk, locale, labels, profileHref, onReply, onLike }: {
  c: Comment; isReply: boolean; tk?: boolean; locale: string; labels: Labels;
  profileHref?: (u: string) => string; onReply: (c: Comment) => void; onLike?: (c: Comment) => void;
}) {
  return (
    <article className={cx("ct-item", isReply ? "ct-reply" : "ct-root")} data-comment-id={c.id}>
      <Avatar user={c.author} size={tk ? (isReply ? 28 : 36) : isReply ? 30 : 40} />
      <div className="ct-main">
        <header className="ct-head">
          <span className="ct-name">{nameOf(c.author)}</span>
          {!tk && <time dateTime={c.createdAt}>{timeAgo(c.createdAt, new Date(), locale)}</time>}
        </header>
        <Body c={c} profileHref={profileHref} />
        <div className="ct-actionrow">
          {tk && <time className="ct-time" dateTime={c.createdAt}>{timeAgo(c.createdAt, new Date(), locale)}</time>}
          <button type="button" className="ct-reply-btn" onClick={() => onReply(c)}>{labels.reply}</button>
          {onLike && (
            <button type="button" className={cx("ct-like", c.liked && "is-liked")} aria-pressed={!!c.liked}
              aria-label={labels.like} onClick={() => onLike(c)}>
              <HeartIcon filled={!!c.liked} /><span>{c.likeCount ?? 0}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

/* ───────────── Componente principal ───────────── */
export default function CommentThread(props: CommentThreadProps) {
  const { adapter, me, locale = "es", maxChars = 500 } = props;
  const tk = props.look === "tiktok";
  const base = locale === "en" ? LABELS_EN : LABELS_ES;
  const labels = { ...base, ...(tk ? { placeholderComment: locale === "en" ? "Add comment…" : "Añadir comentario…" } : {}), ...props.labels };
  const emojiDataSource = props.emojiDataSource ?? "/emoji/es.json";

  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [openFor, setOpenFor] = useState<string | null>(null); // id del comentario al que se responde
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const onCount = useRef(props.onCountChange);
  onCount.current = props.onCountChange;
  useEffect(() => {
    if (status === "ready") onCount.current?.(comments.length);
  }, [status, comments.length]);

  const load = useCallback(() => {
    const ctrl = new AbortController();
    setStatus("loading");
    adapter.list(ctrl.signal).then((l) => { setComments(l); setStatus("ready"); }).catch((e) => {
      if (e?.name !== "AbortError") setStatus("error");
    });
    return () => ctrl.abort();
  }, [adapter]);
  useEffect(() => load(), [load]);

  const threads = useMemo(() => buildThread(comments), [comments]);
  const participants = useMemo(() => participantsOf(comments, me?.id), [comments, me?.id]);
  const byId = useMemo(() => new Map(comments.map((c) => [c.id, c])), [comments]);

  const requireLogin = () => props.onRequireLogin?.();

  const like = adapter.toggleLike
    ? async (c: Comment) => {
        if (!me) return requireLogin();
        const was = !!c.liked;
        const patch = (liked: boolean, count: number) =>
          setComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, liked, likeCount: count } : x)));
        patch(!was, Math.max(0, (c.likeCount ?? 0) + (was ? -1 : 1))); // optimista
        try {
          const r = await adapter.toggleLike!(c.id);
          patch(r.liked, r.count);
        } catch {
          patch(was, c.likeCount ?? 0); // deshacer si falla
        }
      }
    : undefined;

  const post = async (parentId: string | null, input: { body: string; replyToUserId: string | null }) => {
    const created = await adapter.create({ body: input.body, parentId, replyToUserId: input.replyToUserId });
    setComments((prev) => [...prev, created]);
    if (parentId) setExpanded((s) => new Set(s).add(parentId));
    setOpenFor(null);
  };

  const openReply = (c: Comment) => {
    if (!me) return requireLogin();
    setOpenFor(c.id); // el destino siempre está visible (la raíz o una respuesta ya desplegada)
  };

  const common = { me: me as Author, adapter, participants, labels, maxChars, locale, emojiDataSource, look: props.look };

  const rootComposer = me ? (
    <Composer {...common} variant="root" onSubmit={(i) => post(null, i)} />
  ) : (
    <button type="button" className="ct-login" onClick={requireLogin}>{labels.login}</button>
  );

  return (
    <section className={cx("ct", tk && "ct--tiktok")} aria-label={labels.title}>
      {!props.hideTitle && <h2 className="ct-title">{labels.title} <span>{comments.length}</span></h2>}

      {!tk && rootComposer}

      {status === "error" && (
        <p className="ct-state">{labels.loadError} <button type="button" className="ct-text-btn" onClick={load}>{labels.retry}</button></p>
      )}
      {status === "ready" && threads.length === 0 && <p className="ct-state">{labels.empty}</p>}

      {threads.map(({ root, replies }) => {
        const isExpanded = expanded.has(root.id);
        const shown = isExpanded ? replies : []; // las respuestas se ven solo al pulsar «Ver N respuestas»
        const target = openFor ? byId.get(openFor) : undefined;
        const composerHere = !!target && rootIdOf(target) === root.id;
        // responder a uno mismo no añade @ automático
        const composer = composerHere && target && me ? (
          <Composer key={`c-${target.id}`} {...common} variant="reply" target={target.author.id === me.id ? null : target.author}
            onSubmit={(i) => post(root.id, i)} onCancel={() => setOpenFor(null)} />
        ) : null;
        const hasReplies = replies.length > 0 || composerHere;
        return (
          <div className="ct-thread" key={root.id}>
            <Item c={root} isReply={false} tk={tk} locale={locale} labels={labels} profileHref={props.profileHref} onReply={openReply} onLike={like} />
            {hasReplies && (
              <div className="ct-replies">
                {composerHere && target!.id === root.id && composer}
                {shown.map((r) => (
                  <Fragment key={r.id}>
                    <Item c={r} isReply tk={tk} locale={locale} labels={labels} profileHref={props.profileHref} onReply={openReply} onLike={like} />
                    {composerHere && target!.id === r.id && composer}
                  </Fragment>
                ))}
                {replies.length > 0 && (
                  <div className="ct-more-row">
                    <button type="button" className="ct-more" aria-expanded={isExpanded}
                      onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(root.id)) n.delete(root.id); else n.add(root.id); return n; })}>
                      {isExpanded ? labels.hideReplies : labels.showReplies(replies.length)}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {tk && rootComposer}
    </section>
  );
}
