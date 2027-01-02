#!/usr/bin/env node
// Imports anime-offline-database (ODbL-1.0) into public.anime_catalog.
//
// Usage (Development project only):
//   1. Download anime-offline-database-minified.json from the dataset's latest release to a local path.
//   2. In YOUR terminal export (never paste these anywhere else):
//        export SUPABASE_URL=...            # the Development project URL
//        export SUPABASE_SERVICE_ROLE_KEY=...
//        export CONFIRM_SUPABASE_HOST=<host of SUPABASE_URL>   # safety guard
//      A real import also needs --expect-sha256 <SHA-256 of the audited file> (release 2026-51: 83d3b068b7e8a46c1ba46759a89d475a26a4b49dd7ddd3c53f3e587648e7f0a0).
//   3. node scripts/import-anime-catalog.mjs ./anime-offline-database-minified.json --dry-run
//      (--dry-run = audit only: prints a summary, writes catalog-audit-<release>.json in the current folder, touches no database)
//      node scripts/import-anime-catalog.mjs ./anime-offline-database-minified.json
//
// Attribution: "Contains information from anime-offline-database
// (https://github.com/manami-project/anime-offline-database) made available under the ODbL."
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const CHUNK = 500;
const FORMATS = new Set(["TV", "MOVIE", "OVA", "ONA", "SPECIAL"]);
const STATUSES = new Set(["FINISHED", "ONGOING", "UPCOMING", "UNKNOWN"]);
const SEASONS = new Set(["SPRING", "SUMMER", "FALL", "WINTER"]);

const idFrom = (sources, host) => {
  for (const url of sources ?? []) {
    const m = new RegExp("^https?://(?:www\\.)?" + host.replace(/\\./g, "\\\\.") + "/anime/(\\d+)").exec(String(url));
    if (m) {
      const n = Number(m[1]);
      if (Number.isSafeInteger(n) && n > 0 && n < 2147483647) return n;
    }
  }
  return null;
};
const text = (v, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v, max = 40) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, max) : []);
// Dataset durations carry a unit. Only convert units we know; anything else is stored as NULL (never guess).
const UNIT_SECONDS = { SECONDS: 1, MINUTES: 60, HOURS: 3600 };
export function durationToSeconds(duration) {
  const factor = UNIT_SECONDS[String(duration?.unit ?? "").toUpperCase()];
  const value = duration?.value;
  if (!factor || !Number.isFinite(value) || value <= 0) return null;
  const seconds = Math.round(value * factor);
  return seconds <= 86400 ? seconds : null; // > 24 h per entry is not a plausible episode/film length
}
const httpUrl = (v) => (typeof v === "string" && /^https:\/\//.test(v) ? v.slice(0, 1000) : null);

export function mapEntry(entry, release, sha256 = null) {
  const anilistId = idFrom(entry.sources, "anilist.co");
  const malId = idFrom(entry.sources, "myanimelist.net");
  const title = text(entry.title, 500);
  if (!title || (!anilistId && !malId)) return null;
  const seconds = durationToSeconds(entry.duration);
  const score = entry.score?.arithmeticMean;
  const year = entry.animeSeason?.year;
  return {
    anilist_id: anilistId,
    mal_id: malId,
    title,
    synonyms: list(entry.synonyms),
    format: FORMATS.has(entry.type) ? entry.type : null,
    status: STATUSES.has(entry.status) ? entry.status : "UNKNOWN",
    episodes: Number.isInteger(entry.episodes) && entry.episodes >= 0 ? entry.episodes : null,
    season: SEASONS.has(entry.animeSeason?.season) ? entry.animeSeason.season : null,
    season_year: Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null,
    duration_seconds: seconds,
    picture_url: httpUrl(entry.picture),
    thumbnail_url: httpUrl(entry.thumbnail),
    score: typeof score === "number" && score >= 0 && score <= 10 ? Math.round(score * 100) / 100 : null,
    studios: list(entry.studios, 10),
    tags: list(entry.tags, 30),
    source_release: release,
    source_sha256: sha256,
  };
}

export function mapDataset(json, release, sha256 = null) {
  const seenA = new Set(), seenM = new Set(), rows = [];
  for (const entry of json.data ?? []) {
    const row = mapEntry(entry, release, sha256);
    if (!row) continue;
    if (row.anilist_id && seenA.has(row.anilist_id)) continue;
    if (row.mal_id && seenM.has(row.mal_id)) continue;
    if (row.anilist_id) seenA.add(row.anilist_id);
    if (row.mal_id) seenM.add(row.mal_id);
    rows.push(row);
  }
  return rows;
}

// Audit of the raw dataset (no database involved). Counts are over raw entries, before de-duplication.
export function auditDataset(json) {
  const data = Array.isArray(json.data) ? json.data : [];
  const seenA = new Set(), seenM = new Set();
  const a = { total: data.length, withAniList: 0, withMalOnly: 0, withMalAndAniList: 0, noUsableId: 0, duplicateAniListIds: 0, duplicateMalIds: 0, missingTitle: 0,
    missingCover: 0, invalidCoverUrl: 0, missingThumbnail: 0, missingEpisodes: 0, missingYear: 0, unknownFormat: 0, unknownStatus: 0, missingDuration: 0, missingScore: 0, noSynonyms: 0, noTags: 0,
    byFormat: {}, byStatus: {}, byDecade: {}, durationUnits: {}, durationUnconvertible: 0 };
  const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  for (const entry of data) {
    const anilist = idFrom(entry.sources, "anilist.co"), mal = idFrom(entry.sources, "myanimelist.net");
    if (anilist) { a.withAniList++; if (mal) a.withMalAndAniList++; } else if (mal) a.withMalOnly++; else a.noUsableId++;
    if (anilist) { if (seenA.has(anilist)) a.duplicateAniListIds++; seenA.add(anilist); }
    if (mal) { if (seenM.has(mal)) a.duplicateMalIds++; seenM.add(mal); }
    if (!text(entry.title, 500)) a.missingTitle++;
    if (!entry.picture) a.missingCover++; else if (!httpUrl(entry.picture)) a.invalidCoverUrl++;
    if (!entry.thumbnail) a.missingThumbnail++;
    if (!(Number.isInteger(entry.episodes) && entry.episodes > 0)) a.missingEpisodes++;
    const year = entry.animeSeason?.year;
    if (!(Number.isInteger(year) && year >= 1900 && year <= 2100)) a.missingYear++; else bump(a.byDecade, Math.floor(year / 10) * 10 + "s");
    if (!FORMATS.has(entry.type)) a.unknownFormat++;
    if (!STATUSES.has(entry.status) || entry.status === "UNKNOWN") a.unknownStatus++;
    if (!entry.duration) a.missingDuration++;
    else { bump(a.durationUnits, String(entry.duration.unit ?? "NO_UNIT")); if (durationToSeconds(entry.duration) === null) a.durationUnconvertible++; }
    if (typeof entry.score?.arithmeticMean !== "number") a.missingScore++;
    if (!list(entry.synonyms).length) a.noSynonyms++;
    if (!list(entry.tags).length) a.noTags++;
    bump(a.byFormat, entry.type ?? "UNDEFINED"); bump(a.byStatus, entry.status ?? "UNDEFINED");
  }
  return a;
}

async function main() {
  const file = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  const expectIdx = process.argv.indexOf("--expect-sha256");
  const expectedSha = expectIdx > -1 ? String(process.argv[expectIdx + 1] ?? "").toLowerCase() : null;
  if (!file) throw new Error("Usage: node scripts/import-anime-catalog.mjs <minified.json> [--dry-run] [--expect-sha256 <hex>]");
  const raw = await readFile(file);
  const sha256 = createHash("sha256").update(raw).digest("hex");
  console.log(`file sha256: ${sha256}`);
  if (expectedSha && expectedSha !== sha256) throw new Error(`SHA-256 mismatch: expected ${expectedSha}, got ${sha256}. Refusing to continue.`);
  if (!dry && !expectedSha) throw new Error("A real import requires --expect-sha256 <the audited file's SHA-256> so only the audited dataset is loaded.");
  const json = JSON.parse(raw.toString("utf8"));
  if ((json.data?.length ?? 0) < 20000) throw new Error(`Only ${json.data?.length ?? 0} entries: this does not look like the full dataset. Refusing to continue.`);
  const release = text(json.lastUpdate, 40) ?? new Date().toISOString().slice(0, 10);
  const rows = mapDataset(json, release, sha256);
  const withAniList = rows.filter((r) => r.anilist_id);
  const malOnly = rows.filter((r) => !r.anilist_id);
  console.log(`entries: ${json.data?.length ?? 0} | importable: ${rows.length} (anilist: ${withAniList.length}, mal only: ${malOnly.length}) | release: ${release}`);
  if (dry) {
    const audit = auditDataset(json);
    const report = { generatedAt: new Date().toISOString(), file: { name: file.split(/[\\/]/).pop(), bytes: raw.length, sha256 }, datasetLastUpdate: json.lastUpdate ?? null, datasetLicense: json.license ?? null, audit, importable: { total: rows.length, anilist: withAniList.length, malOnly: malOnly.length } };
    const out = `catalog-audit-${String(release).replace(/[^\w.-]/g, "_")}.json`;
    await writeFile(out, JSON.stringify(report, null, 2));
    const pct = (n) => `${n} (${audit.total ? Math.round((n / audit.total) * 1000) / 10 : 0}%)`;
    console.log(`\nAUDIT (${audit.total} entries)\n  with AniList id: ${pct(audit.withAniList)} | MAL only: ${pct(audit.withMalOnly)} | no usable id: ${pct(audit.noUsableId)}\n  duplicate AniList ids: ${audit.duplicateAniListIds} | duplicate MAL ids: ${audit.duplicateMalIds}\n  missing cover: ${pct(audit.missingCover)} | invalid cover url: ${audit.invalidCoverUrl} | missing thumbnail: ${pct(audit.missingThumbnail)}\n  missing episodes: ${pct(audit.missingEpisodes)} | missing year: ${pct(audit.missingYear)} | unknown format: ${pct(audit.unknownFormat)} | unknown status: ${pct(audit.unknownStatus)}\n  duration units: ${JSON.stringify(audit.durationUnits)} (unconvertible: ${audit.durationUnconvertible}, missing: ${audit.missingDuration})\n  formats: ${JSON.stringify(audit.byFormat)}\n  status: ${JSON.stringify(audit.byStatus)}\nreport saved: ${out}\nAlso check by hand: date of the latest release and whether the GitHub repo is still archived.`);
    return console.log("dry run: nothing written to any database");
  }

  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your shell (never paste them in chat).");
  if (new URL(url).host !== process.env.CONFIRM_SUPABASE_HOST) throw new Error("CONFIRM_SUPABASE_HOST must equal the host of SUPABASE_URL (safety guard against running on the wrong project).");
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // Re-imports: a row first seen as MAL-only can gain an AniList id. Rows with a MAL id therefore upsert on mal_id
  // (which also updates anilist_id); only rows without a MAL id upsert on anilist_id. This avoids unique-key clashes.
  const withMal = rows.filter((r) => r.mal_id), aniListOnly = rows.filter((r) => !r.mal_id);
  for (const [group, conflict] of [[withMal, "mal_id"], [aniListOnly, "anilist_id"]]) {
    for (let i = 0; i < group.length; i += CHUNK) {
      const { error } = await db.from("anime_catalog").upsert(group.slice(i, i + CHUNK).map((r) => ({ ...r, imported_at: new Date().toISOString() })), { onConflict: conflict });
      if (error) throw new Error(`chunk ${i} (${conflict}) failed: ${error.message}`);
      process.stdout.write(`\r${conflict}: ${Math.min(i + CHUNK, group.length)}/${group.length}`);
    }
    process.stdout.write("\n");
  }
  console.log("done");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
