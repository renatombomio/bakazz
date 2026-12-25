// Funciones puras del hilo de comentarios. Sin dependencias: se prueban con Node.

export type Author = {
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
};

export type UserHit = Author;

export type Comment = {
  id: string;
  /** null = comentario raíz. Si es respuesta, SIEMPRE el id de la raíz (dos niveles visuales). */
  parentId: string | null;
  author: Author;
  body: string;
  createdAt: string; // ISO
  /** A quién se respondió (el @ automático). La UI lo pinta con el nombre actual. */
  replyTo?: Author | null;
  /** Menciones libres escritas en el texto, ya validadas por el servidor. */
  mentions?: { id: string; username: string }[];
  /** Opcional: solo si el contexto tiene «me gusta». */
  likeCount?: number;
  liked?: boolean;
};

export type ThreadNode = { root: Comment; replies: Comment[] };

/** Siempre el usuario (nunca el nombre completo): así el autor y las menciones coinciden. */
export const nameOf = (a: { username: string; displayName?: string }) => a.username;

/** Longitud en puntos de código Unicode: coincide con char_length() de Postgres. */
export function codePointLength(s: string): number {
  return Array.from(s).length;
}

/** Id de la raíz a la que pertenece un comentario (responder a una respuesta cuelga de la raíz). */
export function rootIdOf(c: Pick<Comment, "id" | "parentId">): string {
  return c.parentId ?? c.id;
}

/** Agrupa una lista plana en hilos: raíces más recientes primero, respuestas en orden cronológico. */
export function buildThread(comments: Comment[]): ThreadNode[] {
  const byTime = (a: Comment, b: Comment) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
  const roots = comments.filter((c) => c.parentId === null).sort((a, b) => -byTime(a, b));
  const repliesBy = new Map<string, Comment[]>();
  for (const c of comments) {
    if (c.parentId === null) continue;
    const list = repliesBy.get(c.parentId) ?? [];
    list.push(c);
    repliesBy.set(c.parentId, list);
  }
  return roots.map((root) => ({ root, replies: (repliesBy.get(root.id) ?? []).sort(byTime) }));
}

/** Usuarios que ya participan en el hilo (sin el usuario actual), para sugerir al escribir «@». */
export function participantsOf(comments: Comment[], meId?: string | null): Author[] {
  const seen = new Map<string, Author>();
  for (const c of [...comments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    if (c.author.id !== meId && !seen.has(c.author.id)) seen.set(c.author.id, c.author);
  }
  return [...seen.values()];
}

const MENTION_AT_CARET = /(^|[\s(])@([A-Za-z0-9._]{0,20})$/;

/** Si el cursor está justo tras «@texto», devuelve la consulta y la posición del «@». */
export function findMentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = MENTION_AT_CARET.exec(before);
  if (!m) return null;
  const query = m[2];
  return { query, start: before.length - query.length - 1 };
}

/** Sustituye «@consulta» por «@usuario » y devuelve el nuevo texto y posición del cursor. */
export function applyMention(text: string, caret: number, start: number, username: string) {
  const after = text.slice(caret);
  const insert = `@${username}`;
  const needsSpace = !after.startsWith(" ");
  const next = text.slice(0, start) + insert + (needsSpace ? " " : "") + after;
  return { text: next, caret: start + insert.length + 1 };
}

export type Segment = { type: "text"; value: string } | { type: "mention"; value: string; username: string };

/** Parte el texto en trozos de texto y menciones reales (solo las que el servidor validó). */
export function splitMentions(body: string, mentions: { username: string }[] = []): Segment[] {
  const known = new Set(mentions.map((m) => m.username.toLowerCase()));
  if (known.size === 0) return [{ type: "text", value: body }];
  const out: Segment[] = [];
  const re = /(^|[^A-Za-z0-9._@])@([A-Za-z0-9._]{1,20})/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    let cand = m[2];
    while (cand && !known.has(cand.toLowerCase()) && /[._]$/.test(cand)) cand = cand.slice(0, -1);
    if (!cand || !known.has(cand.toLowerCase())) continue;
    const at = m.index + m[1].length; // posición del «@»
    if (at > last) out.push({ type: "text", value: body.slice(last, at) });
    out.push({ type: "mention", value: `@${cand}`, username: cand });
    last = at + 1 + cand.length;
    re.lastIndex = last;
  }
  if (last < body.length) out.push({ type: "text", value: body.slice(last) });
  return out;
}

/** «hace 13 minutos», «hace 4 días»… con Intl. */
export function timeAgo(iso: string, now: Date = new Date(), locale = "es"): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "long" });
  const s = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const a = Math.abs(s);
  if (a < 45) return rtf.format(0, "second");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), "day");
  if (a < 86400 * 365) return rtf.format(Math.round(s / (86400 * 30)), "month");
  return rtf.format(Math.round(s / (86400 * 365)), "year");
}
