// Normalizador de franquicias (sin React, sin peticiones).
// Recibe nodos ya cargados y devuelve temporadas / películas / especiales / relacionados.
// Regla de oro: NO se numeran temporadas sin evidencia suficiente (cadena completa y sin ramas),
// salvo que una lista manual (overrides.main) lo fuerce.

// Valores documentados de MediaRelation. Cualquier otro valor (presente o futuro) se acepta
// como cadena y se trata como relación desconocida, sin asumir que pertenece al enum.
export type RelType =
  | "ADAPTATION" | "PREQUEL" | "SEQUEL" | "PARENT" | "SIDE_STORY" | "CHARACTER" | "SUMMARY"
  | "ALTERNATIVE" | "SPIN_OFF" | "OTHER" | "SOURCE" | "COMPILATION" | "CONTAINS";

// Valores documentados de MediaFormat (no existe TV_SPECIAL: los especiales de TV son SPECIAL).
export type Format = "TV" | "TV_SHORT" | "MOVIE" | "SPECIAL" | "OVA" | "ONA" | "MUSIC" | "MANGA" | "NOVEL" | "ONE_SHOT";

export interface FNode {
  id: number;
  title: string;
  format: Format | (string & {}) | null;
  status?: string | null;          // FINISHED, RELEASING, NOT_YET_RELEASED, CANCELLED, HIATUS
  episodes?: number | null;
  duration?: number | null;        // minutos (por episodio, o de la película)
  year?: number | null;
  month?: number | null;
  day?: number | null;
  cover?: string | null;
  edges: { type: RelType | (string & {}); id: number }[]; // una relación desconocida se conserva tal cual
}

/** Excepciones verificadas a mano (src/data/franchise.ts, franchise-movies.ts). */
export interface Overrides {
  main?: number[];     // ids de la línea principal, EN ORDEN: se numeran siempre
  exclude?: number[];  // ids que no deben aparecer
}

export type Kind = "season" | "movie" | "special" | "other";

export interface Place {
  before: boolean;       // true = antes de la primera temporada
  refId: number;         // temporada de referencia
  n: number | null;      // número de esa temporada (null si no se numera)
  title: string;         // título de esa temporada
}

export interface FItem {
  id: number;
  title: string;
  cover: string | null;
  format: string | null;
  kind: Kind;
  year: number | null;
  episodes: number | null;
  duration: number | null;
  status: string | null;
  seasonNumber?: number;           // solo si la franquicia está numerada
  place: Place | null;             // cuándo se estrenó respecto a las temporadas
  via: string | null;              // relación con la que se descubrió (sin interpretar)
  inChain: boolean;                // está en la cadena PREQUEL/SEQUEL (continuidad narrativa directa)
  current: boolean;
}

export interface Franchise {
  name: string;
  currentId: number;
  currentKind: Kind;
  numbered: boolean;               // false => se muestran títulos, sin «Temporada N»
  complete: boolean;               // false => hay cadena PREQUEL/SEQUEL sin explorar
  seasons: FItem[];
  movies: FItem[];
  specials: FItem[];
  others: FItem[];
  next: FItem | null;              // siguiente temporada/serie
  prev: FItem | null;
  between: FItem[];                // películas entre la serie actual y la siguiente
  warnings: string[];              // avisos sobre datos manuales (ids ausentes o con formato no válido)
}

// Solo para ORDENAR LISTAS. Nunca decide posiciones. Dentro de un mismo año, lo menos preciso va
// después de lo que tiene fecha completa; lo que no tiene ni año, al final de todo.
const sortKey = (n: FNode) =>
  n.year ? n.year * 10000 + (n.month ?? 13) * 100 + (n.day ?? 32) : Number.MAX_SAFE_INTEGER;

/** -1 si a es anterior a b, 1 si es posterior, null si NO se puede afirmar (fechas incompletas o iguales). */
function cmpDate(a: FNode, b: FNode): -1 | 1 | null {
  if (!a.year || !b.year) return null;
  if (a.year !== b.year) return a.year < b.year ? -1 : 1;
  if (!a.month || !b.month) return null;
  if (a.month !== b.month) return a.month < b.month ? -1 : 1;
  if (!a.day || !b.day) return null;
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return null;
}

const CHAIN = ["PREQUEL", "SEQUEL"];
// Relación inversa (según el manual de AniList): prequel↔sequel, parent↔side story, adaptation↔source,
// compilation↔contains; spin-off y summary crean «parent» en el otro lado.
const INVERSE: Record<string, string> = {
  PARENT: "SIDE_STORY", SIDE_STORY: "PARENT", SPIN_OFF: "PARENT", SUMMARY: "PARENT",
  SEQUEL: "PREQUEL", PREQUEL: "SEQUEL", ALTERNATIVE: "ALTERNATIVE", CHARACTER: "CHARACTER",
  COMPILATION: "CONTAINS", CONTAINS: "COMPILATION", ADAPTATION: "SOURCE", SOURCE: "ADAPTATION",
};
const SPECIAL_FORMATS = ["OVA", "SPECIAL", "MUSIC"];
// Formatos que una lista manual puede declarar como línea principal. MOVIE, SPECIAL y MUSIC nunca.
const MAIN_FORMATS = ["TV", "TV_SHORT", "ONA", "OVA"];

const isSeasonFormat = (n: FNode) =>
  n.format === "TV" || n.format === "TV_SHORT" || (n.format === "ONA" && (n.episodes ?? 0) >= 6);

/** Junta duplicados por id (une sus relaciones) y quita los excluidos. */
function normalize(nodes: FNode[], exclude: Set<number>): Map<number, FNode> {
  const out = new Map<number, FNode>();
  for (const n of nodes) {
    if (exclude.has(n.id)) continue;
    const prev = out.get(n.id);
    if (!prev) out.set(n.id, { ...n, edges: [...n.edges] });
    else for (const e of n.edges) if (!prev.edges.some((x) => x.id === e.id && x.type === e.type)) prev.edges.push(e);
  }
  for (const n of out.values()) n.edges = n.edges.filter((e) => !exclude.has(e.id) && e.id !== n.id);
  return out;
}

// Una película, un recopilatorio o un especial no tienen cadena PREQUEL/SEQUEL propia: se «ancla» a la
// serie a la que pertenecen (para que su ficha muestre toda la saga y no solo ellos). Prioridad de relaciones.
const ANCHOR_ORDER = ["PARENT", "ALTERNATIVE", "SUMMARY", "CONTAINS", "COMPILATION", "SPIN_OFF", "SIDE_STORY"];

function anchorOf(cur: FNode, byId: Map<number, FNode>): number {
  if (cur.edges.some((e) => CHAIN.includes(e.type)) || isSeasonFormat(cur)) return cur.id;
  const nb: { id: number; type: string }[] = cur.edges.map((e) => ({ id: e.id, type: e.type }));
  for (const n of byId.values()) for (const e of n.edges) {
    if (e.id === cur.id) nb.push({ id: n.id, type: INVERSE[e.type] ?? "OTHER" }); // visto desde el actual
  }
  for (const t of ANCHOR_ORDER) {
    const hit = nb
      .filter((x) => x.type === t && byId.has(x.id) && isSeasonFormat(byId.get(x.id)!))
      .sort((a, b) => sortKey(byId.get(a.id)!) - sortKey(byId.get(b.id)!) || a.id - b.id)[0];
    if (hit) return hit.id;
  }
  return cur.id;
}

/** Devuelve null si no hay nada que enseñar (un solo título). */
export function buildFranchise(currentId: number, nodes: FNode[], overrides: Overrides = {}): Franchise | null {
  const byId = normalize(nodes, new Set(overrides.exclude ?? []));
  const cur = byId.get(currentId);
  if (!cur) return null;
  const start = anchorOf(cur, byId);

  // 1) cadena: componente conexa por PREQUEL/SEQUEL (en ambos sentidos)
  const adj = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    if (!byId.has(a) || !byId.has(b)) return;
    (adj.get(a) ?? adj.set(a, new Set()).get(a)!).add(b);
    (adj.get(b) ?? adj.set(b, new Set()).get(b)!).add(a);
  };
  for (const n of byId.values()) for (const e of n.edges) if (CHAIN.includes(e.type)) link(n.id, e.id);
  const chain = new Set<number>([start]);
  const q = [start];
  while (q.length) {
    const id = q.shift()!;
    for (const nb of adj.get(id) ?? []) if (!chain.has(nb)) { chain.add(nb); q.push(nb); }
  }
  // la lista manual añade a la cadena los ids que declara, salvo los que no son una serie
  const warnings: string[] = [];
  const main = overrides.main?.filter((id) => {
    const n = byId.get(id);
    if (!n) { warnings.push(`main: el id ${id} no está en los datos`); return false; }
    if (!MAIN_FORMATS.includes(n.format ?? "")) {
      warnings.push(`main: el id ${id} se ignora (formato ${n.format ?? "desconocido"}, no es una serie)`);
      return false;
    }
    return true;
  });
  const forced = !!main && main.length > 0 && (main.includes(currentId) || main.includes(start) || main.some((id) => chain.has(id)));
  if (forced) for (const id of main!) chain.add(id);

  // 2) candidatos: cadena + vecinos directos (por cualquier relación, incluso desconocida)
  const via = new Map<number, string>();
  const candidates = new Set<number>(chain);
  for (const n of byId.values()) {
    for (const e of n.edges) {
      if (chain.has(n.id) && byId.has(e.id) && !candidates.has(e.id)) {
        candidates.add(e.id); via.set(e.id, e.type);
      }
      if (chain.has(e.id) && byId.has(n.id) && !candidates.has(n.id)) {
        candidates.add(n.id); via.set(n.id, INVERSE[e.type] ?? "OTHER");
      }
    }
  }

  // 3) clasificar
  const kindOf = (n: FNode): Kind => {
    const rel = via.get(n.id);
    if (rel === "SUMMARY" || rel === "COMPILATION") return "special"; // recopilatorios/resúmenes nunca son temporada
    if (forced && main!.includes(n.id)) return "season";
    if (n.format === "MOVIE") return "movie";
    if (chain.has(n.id) && isSeasonFormat(n)) return "season";
    if (SPECIAL_FORMATS.includes(n.format ?? "") || n.format === "ONA") return "special";
    return "other";
  };

  const items: FItem[] = [];
  for (const id of candidates) {
    const n = byId.get(id)!;
    items.push({
      id: n.id, title: n.title, cover: n.cover ?? null, format: n.format, kind: kindOf(n),
      year: n.year ?? null, episodes: n.episodes ?? null, duration: n.duration ?? null,
      status: n.status ?? null, place: null, via: via.get(n.id) ?? null,
      inChain: chain.has(n.id), current: n.id === currentId,
    });
  }
  if (items.length <= 1) return null;

  const node = (i: FItem) => byId.get(i.id)!;
  const sorter = (a: FItem, b: FItem) => sortKey(node(a)) - sortKey(node(b)) || a.id - b.id;

  // orden de la cadena: topológico por PREQUEL/SEQUEL (las fechas solo desempatan, nunca mandan)
  const succ = new Map<number, Set<number>>();
  const indeg = new Map<number, number>();
  for (const id of chain) { succ.set(id, new Set()); indeg.set(id, 0); }
  const arrow = (a: number, b: number) => {
    if (!chain.has(a) || !chain.has(b) || succ.get(a)!.has(b)) return;
    succ.get(a)!.add(b); indeg.set(b, indeg.get(b)! + 1);
  };
  for (const id of chain) for (const e of byId.get(id)!.edges) {
    if (e.type === "SEQUEL") arrow(id, e.id);
    if (e.type === "PREQUEL") arrow(e.id, id);
  }
  const order: number[] = [];
  let ready = [...chain].filter((id) => indeg.get(id) === 0);
  const byDate = (x: number, y: number) => sortKey(byId.get(x)!) - sortKey(byId.get(y)!) || x - y;
  while (ready.length) {
    ready.sort(byDate);
    const id = ready.shift()!;
    order.push(id);
    for (const nx of succ.get(id)!) {
      indeg.set(nx, indeg.get(nx)! - 1);
      if (indeg.get(nx) === 0) ready.push(nx);
    }
  }
  const orderOk = order.length === chain.size; // false si hay un ciclo de relaciones
  const rank = new Map(order.map((id, i) => [id, i]));

  let seasons = items.filter((i) => i.kind === "season");
  if (forced) seasons = main!.map((id) => seasons.find((s) => s.id === id)!).filter(Boolean);
  else if (orderOk) seasons.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  else seasons.sort(sorter);
  const movies = items.filter((i) => i.kind === "movie").sort(sorter);
  const specials = items.filter((i) => i.kind === "special").sort(sorter);
  const others = items.filter((i) => i.kind === "other").sort(sorter);

  // 4) ¿hay evidencia para numerar? cadena completa y sin ramas
  let complete = true;
  for (const id of chain) {
    for (const e of byId.get(id)!.edges) if (CHAIN.includes(e.type) && !byId.has(e.id)) complete = false;
  }
  // los extremos conocidos solo por una arista (vecino sin sus relaciones) cuentan como incompletos
  // si declaran más relaciones de cadena hacia ids ausentes; eso ya lo cubre el bucle de arriba.
  let branching = false;
  const seasonIds = new Set(seasons.map((s) => s.id));
  for (const s of seasons) {
    const ed = byId.get(s.id)!.edges;
    const seq = new Set(ed.filter((e) => e.type === "SEQUEL" && seasonIds.has(e.id)).map((e) => e.id));
    const pre = new Set(ed.filter((e) => e.type === "PREQUEL" && seasonIds.has(e.id)).map((e) => e.id));
    if (seq.size > 1 || pre.size > 1) branching = true;
  }
  const numbered = seasons.length > 0 && (forced || (complete && !branching && orderOk));
  if (numbered) seasons.forEach((s, idx) => (s.seasonNumber = idx + 1));

  // 5) «cuándo se estrenó» respecto a las temporadas: solo si las fechas lo permiten con certeza
  if (seasons.length) {
    const ordered = forced || orderOk ? seasons : [...seasons].sort(sorter);
    for (const i of [...movies, ...specials, ...others]) {
      const it = node(i);
      // última temporada que SEGURO es anterior; si alguna comparación es dudosa, no hay posición
      let refIdx = -1;
      let doubt = false;
      for (let k = 0; k < ordered.length; k++) {
        const c = cmpDate(node(ordered[k]), it);
        if (c === -1) refIdx = k;
        else if (c === null) doubt = true;
      }
      if (doubt) continue;
      const ref = ordered[Math.max(refIdx, 0)];
      i.place = { before: refIdx === -1, refId: ref.id, n: ref.seasonNumber ?? null, title: ref.title };
    }
  }

  // 6) siguiente / anterior: siempre temporadas (series)
  const me = items.find((i) => i.current)!;
  let next: FItem | null = null;
  let prev: FItem | null = null;
  const sIdx = seasons.findIndex((i) => i.current);
  if (sIdx >= 0) {
    next = seasons[sIdx + 1] ?? null;
    prev = seasons[sIdx - 1] ?? null;
  } else if (me.place) {
    const r = seasons.findIndex((s) => s.id === me.place!.refId);
    next = me.place.before ? seasons[r] ?? null : seasons[r + 1] ?? null;
    prev = me.place.before ? null : seasons[r] ?? null;
  }
  // «Entre medias»: solo películas de la cadena narrativa (precuelas/secuelas), nunca alternativas ni paralelas
  const between =
    me.kind === "season" && next
      ? movies.filter((m) => m.inChain && m.place && !m.place.before && m.place.refId === me.id)
      : [];

  return {
    name: (seasons[0] ?? movies[0] ?? me).title,
    currentId, currentKind: me.kind, numbered, complete,
    seasons, movies, specials, others, next, prev, between, warnings,
  };
}

// ---------- textos ----------
export type Locale = "es" | "en";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function summaryOf(f: Franchise, locale: Locale = "es") {
  const es = locale === "es";
  const parts: string[] = [];
  if (f.seasons.length) {
    parts.push(
      f.numbered
        ? es ? plural(f.seasons.length, "temporada", "temporadas") : plural(f.seasons.length, "season", "seasons")
        : es ? plural(f.seasons.length, "serie", "series") : `${f.seasons.length} series`,
    );
  }
  if (f.movies.length) parts.push(es ? plural(f.movies.length, "película", "películas") : plural(f.movies.length, "movie", "movies"));
  if (f.specials.length) parts.push(es ? plural(f.specials.length, "especial", "especiales") : plural(f.specials.length, "special", "specials"));
  return parts.join(" · ");
}

export function durationLabel(min: number | null) {
  if (!min) return null;
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const STATUS_ES: Record<string, string> = {
  FINISHED: "Terminada", RELEASING: "En emisión", NOT_YET_RELEASED: "Próximamente",
  CANCELLED: "Cancelada", HIATUS: "En pausa",
};
const STATUS_EN: Record<string, string> = {
  FINISHED: "Finished", RELEASING: "Airing", NOT_YET_RELEASED: "Upcoming",
  CANCELLED: "Cancelled", HIATUS: "On hiatus",
};

export function metaOf(i: FItem, locale: Locale = "es") {
  const es = locale === "es";
  const p: (string | null)[] = [i.year ? String(i.year) : null];
  if (i.kind === "movie") {
    p.push(durationLabel(i.duration));
    if (i.status === "NOT_YET_RELEASED") p.push((es ? STATUS_ES : STATUS_EN).NOT_YET_RELEASED);
  } else {
    if (i.episodes) p.push(es ? plural(i.episodes, "episodio", "episodios") : plural(i.episodes, "episode", "episodes"));
    const st = i.status && (es ? STATUS_ES : STATUS_EN)[i.status];
    if (st && !(i.status === "FINISHED" && i.kind !== "season")) p.push(st);
  }
  return p.filter(Boolean).join(" · ");
}

/** «Después de la temporada 2» (o «Después de «Título»» si no se numera). */
export function placementOf(i: FItem, locale: Locale = "es") {
  const pl = i.place;
  if (!pl) return null;
  const es = locale === "es";
  const ref = pl.n !== null ? (es ? `la temporada ${pl.n}` : `season ${pl.n}`) : `«${pl.title}»`;
  return pl.before ? (es ? `Antes de ${ref}` : `Before ${ref}`) : es ? `Después de ${ref}` : `After ${ref}`;
}

const VIA_ES: Record<string, string> = {
  SUMMARY: "Resumen, puedes saltarlo", COMPILATION: "Recopilatorio, puedes saltarlo",
  SPIN_OFF: "Spin-off", SIDE_STORY: "Historia paralela", ALTERNATIVE: "Versión alternativa",
  CHARACTER: "Mismos personajes", PARENT: "Historia principal", OTHER: "Relacionado",
  CONTAINS: "Relacionado",
};
const VIA_EN: Record<string, string> = {
  SUMMARY: "Recap, you can skip it", COMPILATION: "Compilation, you can skip it",
  SPIN_OFF: "Spin-off", SIDE_STORY: "Side story", ALTERNATIVE: "Alternative version",
  CHARACTER: "Same characters", PARENT: "Main story", OTHER: "Related",
  CONTAINS: "Related",
};
/** Relaciones desconocidas: se conservan y salen como «Relacionado», sin inventar su significado. */
export const viaLabel = (t: string | null, locale: Locale = "es") =>
  t ? (locale === "es" ? VIA_ES : VIA_EN)[t] ?? (locale === "es" ? "Relacionado" : "Related") : null;

export const initials = (title: string) =>
  title.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();


// ---------- Progreso del usuario (solo con la biblioteca existente; sin tablas nuevas) ----------
export interface Progress {
  seasons: { seen: number; total: number };
  movies: { seen: number; total: number };
  /** Primer título sin ver: primero temporadas, por orden; después películas. null = todo visto. */
  nextUp: FItem | null;
}

export function progressOf(f: Franchise, watched: ReadonlySet<number>): Progress {
  const count = (items: FItem[]) => ({
    seen: items.filter((item) => watched.has(item.id)).length,
    total: items.length,
  });
  const firstUnseen = (items: FItem[]) => items.find((item) => !watched.has(item.id)) ?? null;
  return {
    seasons: count(f.seasons),
    movies: count(f.movies),
    nextUp: firstUnseen(f.seasons) ?? firstUnseen(f.movies),
  };
}

export function progressLabel(f: Franchise, progress: Progress, locale: Locale = "es"): string {
  const es = locale === "es";
  const seasonLabel = f.numbered ? (es ? "temporadas" : "seasons") : "series";
  const parts: string[] = [];
  if (progress.seasons.total) {
    parts.push(es
      ? `${progress.seasons.seen} de ${progress.seasons.total} ${seasonLabel}`
      : `${progress.seasons.seen} of ${progress.seasons.total} ${seasonLabel}`);
  }
  if (progress.movies.total) {
    const movieLabel = progress.movies.total === 1 ? (es ? "película" : "movie") : (es ? "películas" : "movies");
    parts.push(es
      ? `${progress.movies.seen} de ${progress.movies.total} ${movieLabel}`
      : `${progress.movies.seen} of ${progress.movies.total} ${movieLabel}`);
  }
  return parts.length ? `${es ? "Has visto" : "You have watched"} ${parts.join(" · ")}` : "";
}
