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
  /** El servidor extrae y valida las menciones del texto; devuelve el comentario ya guardado. */
  create(input: { body: string; parentId: string | null; replyToUserId: string | null }): Promise<Comment>;
  /** Búsqueda de usuarios existentes por prefijo de usuario. Solo datos públicos. */
  searchUsers(query: string, signal?: AbortSignal): Promise<UserHit[]>;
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
  showReplies: (n: number) => string;
  hideReplies: string;
}

export const LABELS_ES: Labels = {
  title: "Comentarios",
  placeholderComment: "Escribe un comentario",
  placeholderReply: "Escribe una respuesta",
  reply: "Responder",
  send: "Enviar",
  cancel: "Cancelar",
  login: "Iniciar sesión",
  empty: "Todavía no hay comentarios",
  error: "No se pudo enviar. Inténtalo de nuevo.",
  loadError: "No se pudieron cargar los comentarios.",
  retry: "Reintentar",
  emoji: "Emoticonos",
  showReplies: (n) => (n === 1 ? "Ver 1 respuesta" : `Ver ${n} respuestas`),
  hideReplies: "Ocultar respuestas",
};

export const LABELS_EN: Labels = {
  title: "Comments",
  placeholderComment: "Write a comment",
  placeholderReply: "Write a reply",
  reply: "Reply",
  send: "Send",
  cancel: "Cancel",
  login: "Log in",
  empty: "No comments yet",
  error: "Couldn't send. Please try again.",
  loadError: "Couldn't load comments.",
  retry: "Retry",
  emoji: "Emoji",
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
  /** Datos de emojis alojados en tu dominio (ver notas). */
  emojiDataSource?: string;
  onRequireLogin?: () => void;
  hideTitle?: boolean;
  onCountChange?: (count: number) => void;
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

const EmojiIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 14c.9 1.3 2 2 3.5 2s2.6-.7 3.5-2" />
    <circle cx="9" cy="10" r=".6" fill="currentColor" />
    <circle cx="15" cy="10" r=".6" fill="currentColor" />
  </svg>
);

/* ───────────── Compositor (sirve para comentario nuevo y para respuestas en línea) ───────────── */
interface ComposerProps {
  me: Author;
  variant: "root" | "reply";
  target?: Author | null; // a quién se responde → bloque @ automático
  adapter: CommentAdapter;
  participants: Author[];
  labels: Labels;
  maxChars: number;
  locale: string;
  emojiDataSource: string;
  onSubmit: (input: { body: string; replyToUserId: string | null }) => Promise<void>;
  onCancel?: () => void;
}

function Composer(p: ComposerProps) {
  const { me, variant, adapter, labels, maxChars } = p;
  const [text, setText] = useState("");
  const [chip, setChip] = useState<Author | null>(p.target ?? null);
  const [focused, setFocused] = useState(variant === "reply");
  const [caret, setCaret] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sg, setSg] = useState<UserHit[]>([]);
  const [sgIdx, setSgIdx] = useState(0);
  const [indent, setIndent] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const chipRef = useRef<HTMLSpanElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const mq = useMemo(() => findMentionQuery(text, caret), [text, caret]);

  // Sangría de la primera línea = ancho del bloque @destinatario
  useLayoutEffect(() => {
    setIndent(chip && chipRef.current ? chipRef.current.offsetWidth + 6 : 0);
  }, [chip]);

  // Altura automática (máx. 4 líneas)
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`; // el scroll lo hace .ct-field (así el bloque @ se mueve con el texto)
  }, [text, indent]);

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

  // Sugerencias de menciones: primero los que ya participan (inmediato), luego el servidor (200 ms)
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
          const merged = [...local, ...remote.filter((u) => u.id !== me.id && !seen.has(u.id))].slice(0, 5);
          setSg(merged);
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
    const next = text.slice(0, a) + s + text.slice(b);
    setText(next);
    const pos = a + s.length;
    setCaret(pos);
    requestAnimationFrame(() => el?.setSelectionRange(pos, pos));
  }, [text]);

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
      await p.onSubmit({ body, replyToUserId: chip?.id ?? null });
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
    if (e.key === "Backspace" && chip && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
      e.preventDefault();
      setChip(null); // el bloque @ se borra de una pieza
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); return; }
    if (e.key === "Escape" && p.onCancel) { e.preventDefault(); p.onCancel(); }
  };

  const active = focused || text.length > 0 || variant === "reply";

  return (
    <div className={cx("ct-item", variant === "reply" ? "ct-reply ct-composer-row" : "ct-compose-root")} ref={rowRef}>
      <Avatar user={me} size={variant === "reply" ? 30 : 34} />
      <div className="ct-main">
        <div className="ct-field">
          {chip && (
            <span className="ct-chip" ref={chipRef}>@{nameOf(chip)}</span>
          )}
          <textarea
            ref={ta}
            rows={1}
            value={text}
            style={{ textIndent: indent }}
            placeholder={chip ? "" : variant === "reply" ? labels.placeholderReply : labels.placeholderComment}
            aria-label={variant === "reply" ? labels.placeholderReply : labels.placeholderComment}
            onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart); }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
          />
        </div>
        {active && (
          <div className="ct-actions">
            <button type="button" className="ct-icon-btn" aria-label={labels.emoji} aria-pressed={emojiOpen}
              onMouseDown={(e) => e.preventDefault()} onClick={() => setEmojiOpen((o) => !o)}>
              <EmojiIcon />
            </button>
            <div className="ct-right">
              {left <= 50 && <span className={cx("ct-count", left < 0 && "ct-over")}>{left}</span>}
              {p.onCancel && (
                <button type="button" className="ct-text-btn" onClick={p.onCancel}>{labels.cancel}</button>
              )}
              <button type="button" className={cx("ct-text-btn ct-send", canSend && "is-on")} disabled={!canSend} onClick={submit}>
                {labels.send}
              </button>
            </div>
          </div>
        )}
        {error && <p className="ct-error" role="alert">{error}</p>}
        {emojiOpen && <EmojiPanel dataSource={p.emojiDataSource} locale={p.locale} onPick={insertAt} />}
        {sg.length > 0 && mq && (
          <ul className="ct-suggest" role="listbox">
            {sg.map((u, i) => {
              const n = nameOf(u);
              const q = mq.query.length;
              const hit = n.toLowerCase().startsWith(mq.query.toLowerCase()) ? q : 0;
              return (
                <li key={u.id} role="option" aria-selected={i === sgIdx}
                  className={cx(i === sgIdx && "is-active")}
                  onMouseDown={(e) => { e.preventDefault(); chooseMention(u); }}>
                  <Avatar user={u} size={32} />
                  <b><span>{n.slice(0, hit)}</span><s>{n.slice(hit)}</s></b>
                  <i>@{u.username}</i>
                </li>
              );
            })}
          </ul>
        )}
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
      {parts.map((s, i) => s.type === "text" ? s.value : link(s.value, String(i), profileHref?.(s.username)))}
    </p>
  );
}

function Item({ c, isReply, rail, locale, labels, profileHref, onReply }: {
  c: Comment; isReply: boolean; rail?: boolean; locale: string; labels: Labels;
  profileHref?: (u: string) => string; onReply: (c: Comment) => void;
}) {
  return (
    <article className={cx("ct-item", isReply ? "ct-reply" : "ct-root", rail && "ct-rail")} data-comment-id={c.id}>
      <Avatar user={c.author} size={isReply ? 30 : 40} />
      <div className="ct-main">
        <header className="ct-head">
          <span className="ct-name">{nameOf(c.author)}</span>
          <time dateTime={c.createdAt}>{timeAgo(c.createdAt, new Date(), locale)}</time>
        </header>
        <Body c={c} profileHref={profileHref} />
        <button type="button" className="ct-reply-btn" onClick={() => onReply(c)}>{labels.reply}</button>
      </div>
    </article>
  );
}

/* ───────────── Componente principal ───────────── */
export default function CommentThread(props: CommentThreadProps) {
  const { adapter, me, locale = "es", maxChars = 500 } = props;
  const labels = { ...(locale === "en" ? LABELS_EN : LABELS_ES), ...props.labels };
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

  const common = { me: me as Author, adapter, participants, labels, maxChars, locale, emojiDataSource };

  return (
    <section className="ct" aria-label={labels.title}>
      {!props.hideTitle && (
        <h2 className="ct-title">{labels.title} <span>{comments.length}</span></h2>
      )}

      {me ? (
        <Composer {...common} variant="root" onSubmit={(i) => post(null, i)} />
      ) : (
        <button type="button" className="ct-login" onClick={requireLogin}>{labels.login}</button>
      )}

      {status === "error" && (
        <p className="ct-state">{labels.loadError} <button type="button" className="ct-text-btn" onClick={load}>{labels.retry}</button></p>
      )}
      {status === "ready" && threads.length === 0 && <p className="ct-state">{labels.empty}</p>}

      {threads.map(({ root, replies }) => {
        const isExpanded = expanded.has(root.id);
        const shown = isExpanded ? replies : []; // las respuestas se ven solo al pulsar «Ver N respuestas»
        const target = openFor ? byId.get(openFor) : undefined;
        const composerHere = target && rootIdOf(target) === root.id;
        const composer = composerHere && target && me ? (
          <Composer key={`c-${target.id}`} {...common} variant="reply" target={target.author}
            onSubmit={(i) => post(root.id, i)} onCancel={() => setOpenFor(null)} />
        ) : null;
        const hasRail = replies.length > 0 || !!composerHere;
        return (
          <div className="ct-thread" key={root.id}>
            <Item c={root} isReply={false} rail={hasRail} locale={locale} labels={labels} profileHref={props.profileHref} onReply={openReply} />
            {hasRail && (
              <div className="ct-replies">
                {composerHere && target!.id === root.id && composer}
                {shown.map((r) => (
                  <Fragment key={r.id}>
                    <Item c={r} isReply locale={locale} labels={labels} profileHref={props.profileHref} onReply={openReply} />
                    {composerHere && target!.id === r.id && composer}
                  </Fragment>
                ))}
                {replies.length > 0 && (
                  <div className="ct-item ct-reply ct-more-row">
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
    </section>
  );
}
