import type { FNode } from "../franchise-normalizer";

const n = (id: number, title: string, format: string, year: number | null, edges: FNode["edges"] = [], extra: Partial<FNode> = {}): FNode => ({ id, title, format, year, edges, ...extra });

const JJK: FNode[] = [
  n(113415, "Jujutsu Kaisen", "TV", 2020, [{ type: "SEQUEL", id: 145064 }, { type: "PREQUEL", id: 131573 }, { type: "SIDE_STORY", id: 999021 }, { type: "COMPILATION", id: 999023 }], { month: 10, day: 3, episodes: 24, status: "FINISHED" }),
  n(145064, "Jujutsu Kaisen 2nd Season", "TV", 2023, [{ type: "PREQUEL", id: 113415 }, { type: "SEQUEL", id: 999020 }, { type: "ALTERNATIVE", id: 999022 }], { month: 7, day: 6, episodes: 23, status: "FINISHED" }),
  n(999020, "Jujutsu Kaisen 3rd Season", "TV", 2026, [{ type: "PREQUEL", id: 145064 }], { month: 1, day: 8, episodes: 12, status: "RELEASING" }),
  n(131573, "Jujutsu Kaisen 0", "MOVIE", 2021, [{ type: "SEQUEL", id: 113415 }], { month: 12, day: 24, duration: 105 }),
  n(999022, "Hidden Inventory", "MOVIE", 2025, [{ type: "ALTERNATIVE", id: 145064 }], { month: 5, day: 30, duration: 110 }),
  n(999021, "Jujutsu Kaisen: PVO", "ONA", 2021, [{ type: "PARENT", id: 113415 }], { month: 11, day: 1, episodes: 1, duration: 5 }),
  n(999023, "Jujutsu Kaisen: Execution", "MOVIE", 2025, [{ type: "COMPILATION", id: 113415 }], { month: 11, day: 7, duration: 90 }),
];

const NARUTO: FNode[] = [
  n(20, "Naruto", "TV", 2002, [{ type: "SEQUEL", id: 1735 }], { month: 10, day: 3, episodes: 220, status: "FINISHED" }),
  n(1735, "Naruto: Shippuuden", "TV", 2007, [{ type: "PREQUEL", id: 20 }, { type: "SEQUEL", id: 97938 }], { month: 2, day: 15, episodes: 500, status: "FINISHED" }),
  n(97938, "Boruto: Naruto Next Generations", "TV", 2017, [{ type: "PREQUEL", id: 1735 }], { month: 4, day: 5, episodes: 293, status: "FINISHED" }),
  ...[
    [90001, "Ninja Clash in the Land of Snow", 2004, 8, 21, 20], [90002, "Legend of the Stone of Gelel", 2005, 8, 6, 20],
    [90003, "Guardians of the Crescent Moon Kingdom", 2006, 8, 5, 20], [90004, "Naruto Shippuden the Movie", 2007, 8, 4, 1735],
    [90005, "Bonds", 2008, 8, 2, 1735], [90006, "The Will of Fire", 2009, 8, 1, 1735],
    [90007, "The Lost Tower", 2010, 7, 31, 1735], [90008, "Blood Prison", 2011, 7, 30, 1735],
    [90011, "The Last", 2014, 12, 6, 1735], [90012, "Boruto: Naruto the Movie", 2015, 8, 7, 1735],
  ].map(([id, title, year, month, day, parent]) => n(id as number, title as string, "MOVIE", year as number, [{ type: "SIDE_STORY", id: parent as number }], { month: month as number, day: day as number, duration: 95 })),
  n(90009, "Road to Ninja", "MOVIE", 2012, [{ type: "SIDE_STORY", id: 1735 }], { month: 7, day: 28, duration: 109 }),
];

const BLEACH: FNode[] = [
  n(269, "Bleach", "TV", 2004, [{ type: "SEQUEL", id: 999030 }], { month: 10, day: 5, episodes: 366, status: "FINISHED" }),
  n(999030, "Thousand-Year Blood War", "TV", 2022, [{ type: "PREQUEL", id: 269 }, { type: "SEQUEL", id: 999031 }], { month: 10, day: 11, episodes: 13, status: "FINISHED" }),
  n(999031, "The Separation", "TV", 2023, [{ type: "PREQUEL", id: 999030 }, { type: "SEQUEL", id: 999032 }], { month: 7, day: 8, episodes: 13, status: "FINISHED" }),
  n(999032, "The Conflict", "TV", 2024, [{ type: "PREQUEL", id: 999031 }], { month: 10, day: 5, episodes: 13, status: "FINISHED" }),
  ...[[91001, "Memories of Nobody", 2006], [91002, "The DiamondDust Rebellion", 2007], [91003, "Fade to Black", 2008], [91004, "Hell Verse", 2010]].map(([id, title, year]) => n(id as number, title as string, "MOVIE", year as number, [{ type: "SIDE_STORY", id: 269 }], { month: 12, day: 1, duration: 90 })),
];

const ONEPIECE: FNode[] = [
  n(21, "One Piece", "TV", 1999, [{ type: "SIDE_STORY", id: 92001 }, { type: "SIDE_STORY", id: 92002 }, { type: "SIDE_STORY", id: 92003 }, { type: "SIDE_STORY", id: 92004 }, { type: "SIDE_STORY", id: 92005 }], { month: 10, day: 20, status: "RELEASING" }),
  ...[[92001, "One Piece: The Movie", 2000], [92002, "Clockwork Island Adventure", 2001], [92003, "Chopper's Kingdom", 2002], [92004, "Dead End Adventure", 2003], [92005, "The Cursed Holy Sword", 2004]].map(([id, title, year]) => n(id as number, title as string, "MOVIE", year as number, [{ type: "SIDE_STORY", id: 21 }], { month: 3, day: 1, duration: 90 })),
];

const NARUTO_PARTIAL: FNode[] = [
  n(1735, "Naruto: Shippuuden", "TV", 2007, [{ type: "PREQUEL", id: 20 }, { type: "SEQUEL", id: 97938 }], { month: 2, day: 15, episodes: 500, status: "FINISHED" }),
  n(97938, "Boruto: Naruto Next Generations", "TV", 2017, [{ type: "PREQUEL", id: 1735 }], { month: 4, day: 5, episodes: 293, status: "FINISHED" }),
  n(99001, "Boruto movie", "MOVIE", 2015, [{ type: "PARENT", id: 1735 }], { month: 8, day: 7, duration: 95 }),
];

import { test } from "vitest";
import assert from "node:assert/strict";
import { buildFranchise, metaOf, placementOf, summaryOf, durationLabel, viaLabel } from "../franchise-normalizer";


import { test } from "vitest";
import assert from "node:assert/strict";
import { buildFranchise, metaOf, placementOf, summaryOf, durationLabel, viaLabel } from "../franchise-normalizer";


test("JJK completo: 3 temporadas numeradas; JJK 0 separada; recopilatorio no es temporada", () => {
  const f = buildFranchise(113415, JJK);
  assert.equal(f.numbered, true);
  assert.deepEqual(f.seasons.map((s) => [s.seasonNumber, s.id]), [[1, 113415], [2, 145064], [3, 999020]]);
  assert.deepEqual(f.movies.map((m) => m.id), [131573, 999022]);          // JJK 0 y la película alternativa
  assert.ok(!f.seasons.some((s) => s.id === 131573));                     // JJK 0 nunca es temporada
  assert.deepEqual(f.specials.map((m) => m.id), [999021, 999023]);        // PVO (ONA corta) y Execution (recopilatorio)
  assert.equal(f.specials.find((m) => m.id === 999023).kind, "special");
  assert.equal(summaryOf(f), "3 temporadas · 2 películas · 2 especiales");
  assert.equal(f.name, "Jujutsu Kaisen");
});

test("JJK: posición por estreno, siguiente y películas de en medio", () => {
  const f = buildFranchise(113415, JJK);
  assert.equal(placementOf(f.movies[0]), "Después de la temporada 1");
  assert.equal(placementOf(f.movies[1]), "Después de la temporada 2");
  assert.equal(f.next.id, 145064);
  assert.deepEqual(f.between.map((m) => m.id), [131573]);
  const s2 = buildFranchise(145064, JJK);
  assert.equal(s2.next.id, 999020);
  assert.deepEqual(s2.between, []);                       // la película alternativa NO es «entre medias»
  assert.equal(s2.movies.find((m) => m.id === 999022).place.n, 2); // pero sí se coloca tras la T2
  const m0 = buildFranchise(131573, JJK);
  assert.equal(m0.currentKind, "movie");
  assert.equal(m0.prev.id, 113415);
  assert.equal(m0.next.id, 145064);
  assert.deepEqual(m0.between, []);
  assert.equal(buildFranchise(999020, JJK).next, null);
});

test("Naruto: 3 temporadas encadenadas y 11 películas ordenadas", () => {
  const f = buildFranchise(1735, NARUTO);
  assert.equal(f.seasons.length, 3);
  assert.deepEqual(f.seasons.map((s) => s.seasonNumber), [1, 2, 3]);
  assert.equal(f.movies.length, 11);
  const years = f.movies.map((m) => m.year);
  assert.deepEqual(years, [...years].sort((x, y) => x - y));
  assert.equal(f.movies[0].place.n, 1);        // 2004, tras Naruto
  assert.equal(f.movies[3].place.n, 2);        // 2007 (agosto), tras Shippuuden (feb 2007)
  assert.equal(f.movies[10].place.n, 2);       // 2015, antes de Boruto (2017)
});

test("Bleach: 4 temporadas (la guerra de sangre en 3 partes) y 4 películas antes/después correctas", () => {
  const f = buildFranchise(269, BLEACH);
  assert.equal(f.seasons.length, 4);
  assert.equal(f.movies.length, 4);
  assert.ok(f.movies.every((m) => m.place.n === 1));
});

test("One Piece: una sola temporada (la API no da arcos) y 5 películas", () => {
  const f = buildFranchise(21, ONEPIECE);
  assert.equal(f.seasons.length, 1);
  assert.equal(f.movies.length, 5);
  assert.equal(metaOf(f.seasons[0]), "1999 · En emisión");
});

test("sin relaciones útiles devuelve null", () => {
  assert.equal(buildFranchise(1, [{ id: 1, title: "Solo", format: "TV", edges: [] }]), null);
  assert.equal(buildFranchise(99, JJK), null);
});

test("formatos de texto", () => {
  assert.equal(durationLabel(105), "1 h 45 min");
  assert.equal(durationLabel(60), "1 h");
  assert.equal(durationLabel(45), "45 min");
  const f = buildFranchise(113415, JJK);
  assert.equal(metaOf(f.seasons[0]), "2020 · 24 episodios · Terminada");
  assert.equal(metaOf(f.movies[0]), "2021 · 1 h 45 min");
});

test("una ONA corta es especial, una ONA larga en la cadena es temporada", () => {
  const nodes = [
    { id: 1, title: "A", format: "TV", year: 2020, episodes: 12, edges: [{ type: "SEQUEL", id: 2 }, { type: "SIDE_STORY", id: 3 }] },
    { id: 2, title: "B", format: "ONA", year: 2022, episodes: 10, edges: [{ type: "PREQUEL", id: 1 }] },
    { id: 3, title: "C", format: "ONA", year: 2021, episodes: 3, edges: [{ type: "PARENT", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.seasons.length, 2);
  assert.equal(f.specials.length, 1);
});

test("cadena incompleta: no se inventan números (la ficha de Boruto solo conoce un salto)", () => {
  const f = buildFranchise(97938, NARUTO_PARTIAL);
  assert.equal(f.complete, false);
  assert.equal(f.numbered, false);
  assert.ok(f.seasons.every((s) => s.seasonNumber === undefined));
  assert.equal(summaryOf(f), "2 series · 1 película");
  assert.equal(placementOf(f.movies[0]), "Después de «Naruto: Shippuuden»");
  assert.equal(f.prev.id, 1735);
});

test("la lista manual fuerza la numeración incluso con la cadena incompleta", () => {
  const f = buildFranchise(97938, NARUTO_PARTIAL, { main: [1735, 97938] });
  assert.equal(f.numbered, true);
  assert.deepEqual(f.seasons.map((s) => [s.seasonNumber, s.id]), [[1, 1735], [2, 97938]]);
});

test("exclude quita nodos y sus relaciones", () => {
  const f = buildFranchise(113415, JJK, { exclude: [131573, 999022] });
  assert.equal(f.movies.length, 0);
  assert.equal(f.between.length, 0);
});

test("duplicados por id se unen y no salen dos veces", () => {
  const dup = [...JJK, { ...JJK[0], edges: [{ type: "SIDE_STORY", id: 999023 }] }, ...JJK.filter((n) => n.id === 145064)];
  const f = buildFranchise(113415, dup);
  const ids = [...f.seasons, ...f.movies, ...f.specials, ...f.others].map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("rama (dos secuelas de series) => no se numera", () => {
  const nodes = [
    { id: 1, title: "A", format: "TV", year: 2000, episodes: 12, edges: [{ type: "SEQUEL", id: 2 }, { type: "SEQUEL", id: 3 }] },
    { id: 2, title: "B", format: "TV", year: 2002, episodes: 12, edges: [{ type: "PREQUEL", id: 1 }] },
    { id: 3, title: "C", format: "TV", year: 2003, episodes: 12, edges: [{ type: "PREQUEL", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.numbered, false);
  assert.equal(f.seasons.length, 3);
});

test("relación desconocida se conserva como «Relacionado» sin clasificarla mal", () => {
  const nodes = [
    { id: 1, title: "A", format: "TV", year: 2000, episodes: 12, edges: [{ type: "SOMETHING_NEW", id: 2 }] },
    { id: 2, title: "Otra serie", format: "TV", year: 2001, episodes: 12, edges: [] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.others.length, 1);
  assert.equal(f.seasons.length, 1);
  assert.equal(viaLabel(f.others[0].via), "Relacionado");
});

test("un spin-off en serie no es continuación principal", () => {
  const nodes = [
    { id: 1, title: "Main", format: "TV", year: 2010, episodes: 12, edges: [{ type: "SPIN_OFF", id: 2 }] },
    { id: 2, title: "Spin", format: "TV", year: 2012, episodes: 12, edges: [{ type: "PARENT", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.seasons.length, 1);
  assert.equal(f.others[0].id, 2);
  assert.equal(f.next, null);
});

test("solo las películas de la cadena narrativa son «entre medias»; las paralelas, no", () => {
  const n = buildFranchise(20, NARUTO);           // 3 películas son SIDE_STORY de Naruto
  assert.deepEqual(n.between, []);
  assert.ok(n.movies.every((m) => m.inChain === false));
  const j = buildFranchise(113415, JJK);
  assert.equal(j.movies.find((m) => m.id === 131573).inChain, true);
});

test("fechas incompletas: no se inventa posición", () => {
  const nodes = [
    { id: 1, title: "S1", format: "TV", year: 2007, episodes: 12, edges: [{ type: "SEQUEL", id: 2 }, { type: "SIDE_STORY", id: 3 }, { type: "SIDE_STORY", id: 4 }] },
    { id: 2, title: "S2", format: "TV", year: 2009, episodes: 12, edges: [{ type: "PREQUEL", id: 1 }] },
    { id: 3, title: "Misma año sin mes", format: "MOVIE", year: 2007, edges: [{ type: "PARENT", id: 1 }] },
    { id: 4, title: "Sin fecha", format: "MOVIE", edges: [{ type: "PARENT", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.movies.length, 2);
  assert.ok(f.movies.every((m) => m.place === null));
  assert.deepEqual(f.between, []);
  assert.equal(placementOf(f.movies[0]), null);
  assert.equal(metaOf(f.movies.find((m) => m.id === 4)), "");
});

test("el orden de la cadena manda sobre las fechas (temporadas sin fecha se numeran por PREQUEL/SEQUEL)", () => {
  const nodes = [
    { id: 10, title: "A", format: "TV", episodes: 12, edges: [{ type: "SEQUEL", id: 11 }] },
    { id: 11, title: "B", format: "TV", episodes: 12, edges: [{ type: "PREQUEL", id: 10 }, { type: "SEQUEL", id: 12 }] },
    { id: 12, title: "C", format: "TV", episodes: 12, edges: [{ type: "PREQUEL", id: 11 }] },
  ];
  const f = buildFranchise(12, nodes);
  assert.equal(f.numbered, true);
  assert.deepEqual(f.seasons.map((s) => [s.seasonNumber, s.id]), [[1, 10], [2, 11], [3, 12]]);
  assert.equal(f.prev.id, 11);
});

test("ciclo de relaciones: no se numera", () => {
  const nodes = [
    { id: 1, title: "A", format: "TV", year: 2000, episodes: 12, edges: [{ type: "SEQUEL", id: 2 }, { type: "PREQUEL", id: 2 }] },
    { id: 2, title: "B", format: "TV", year: 2001, episodes: 12, edges: [{ type: "SEQUEL", id: 1 }, { type: "PREQUEL", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.numbered, false);
});

test("valores fuera del esquema (formato TV_SPECIAL, relación SAME_UNIVERSE) se aceptan sin romper ni clasificar mal", () => {
  const nodes = [
    { id: 1, title: "A", format: "TV", year: 2000, episodes: 12, edges: [{ type: "SAME_UNIVERSE", id: 2 }, { type: "SIDE_STORY", id: 3 }] },
    { id: 2, title: "Raro", format: "TV_SPECIAL", year: 2001, edges: [] },
    { id: 3, title: "Otra", format: "TV", year: 2002, episodes: 12, edges: [] },
  ];
  const f = buildFranchise(1, nodes);
  assert.equal(f.seasons.length, 1);
  assert.deepEqual(f.others.map((o) => o.id).sort(), [2, 3]);
  assert.equal(viaLabel("SAME_UNIVERSE"), "Relacionado");
});

test("las relaciones inversas siguen la tabla de AniList (compilation↔contains)", () => {
  const nodes = [
    { id: 1, title: "Main", format: "TV", year: 2000, episodes: 12, edges: [] },
    { id: 2, title: "Recopilatorio", format: "MOVIE", year: 2001, edges: [{ type: "CONTAINS", id: 1 }] }, // solo el otro lado declara
  ];
  const f = buildFranchise(1, [{ ...nodes[0], edges: [{ type: "SIDE_STORY", id: 2 }] }, nodes[1]]);
  assert.equal(f.movies.length + f.specials.length, 1);
  const g = buildFranchise(1, [nodes[0], nodes[1]]); // el principal no lo lista: se infiere COMPILATION
  assert.equal(g.specials.length, 1);
});

test("lista manual: una película o un especial NUNCA se vuelve temporada; los ids ausentes avisan", () => {
  const f = buildFranchise(113415, JJK, { main: [113415, 131573, 145064, 999023, 424242] });
  assert.deepEqual(f.seasons.map((s) => s.id), [113415, 145064]);
  assert.ok(f.movies.some((m) => m.id === 131573));           // JJK 0 sigue siendo película
  assert.ok(f.specials.some((m) => m.id === 999023));         // el recopilatorio sigue siendo especial
  assert.equal(f.warnings.length, 3);
  assert.ok(f.warnings.some((w) => w.includes("424242")));
  assert.deepEqual(buildFranchise(113415, JJK).warnings, []);
});

test("orden de listas: la fecha menos precisa va después de las completas del mismo año; sin año, al final", () => {
  const nodes = [
    { id: 1, title: "S1", format: "TV", year: 2000, month: 1, episodes: 12, edges: [
      { type: "SIDE_STORY", id: 2 }, { type: "SIDE_STORY", id: 3 }, { type: "SIDE_STORY", id: 4 }, { type: "SIDE_STORY", id: 5 }] },
    { id: 2, title: "Solo año", format: "MOVIE", year: 2005, edges: [{ type: "PARENT", id: 1 }] },
    { id: 3, title: "Sin fecha", format: "MOVIE", edges: [{ type: "PARENT", id: 1 }] },
    { id: 4, title: "Completa", format: "MOVIE", year: 2005, month: 3, day: 9, edges: [{ type: "PARENT", id: 1 }] },
    { id: 5, title: "Año y mes", format: "MOVIE", year: 2005, month: 11, edges: [{ type: "PARENT", id: 1 }] },
  ];
  const f = buildFranchise(1, nodes);
  assert.deepEqual(f.movies.map((m) => m.id), [4, 5, 2, 3]);
});

test("desde una película paralela se ve TODA la saga (se ancla a su serie)", () => {
  const f = buildFranchise(90009, NARUTO);               // Road to Ninja (SIDE_STORY de Shippuuden)
  assert.equal(f.currentKind, "movie");
  assert.equal(f.numbered, true);
  assert.equal(f.seasons.length, 3);
  assert.equal(f.movies.length, 11);
  assert.equal(f.movies.filter((m) => m.current).length, 1);
  assert.equal(f.prev.id, 1735);                          // estrenada tras Shippuuden...
  assert.equal(f.next.id, 97938);                         // ...y antes de Boruto
  assert.equal(summaryOf(f), "3 temporadas · 11 películas");
});

test("desde la película alternativa o el recopilatorio también se ve la saga de Jujutsu Kaisen", () => {
  for (const id of [999022, 999023, 999021, 131573]) {
    const f = buildFranchise(id, JJK);
    assert.equal(f.seasons.length, 3, `id ${id}`);
    assert.equal([...f.movies, ...f.specials].filter((m) => m.current).length, 1, `id ${id}`);
  }
});
