// Builds the starting list (seed/seed.json) from the sample titles in seed/sample-titles.json,
// fetching each one from TMDB with the server's own client and checking it with the server's own
// rules, so the file is exactly what a fresh install loads (see server/seed.js).
//
//   node --env-file=.env scripts/make-sample-seed.mjs      (or: npm run seed:sample)
//
// seed/sample-titles.json is a list of { tmdbId, mediaType, title, tags, note }: `title` is only a
// check (TMDB's English title must be the same, so a wrong id is caught), tags and note are kept.
// The output is deterministic apart from what TMDB itself changes: fixed timestamps one minute
// apart in list order (so "recently added" order is stable), the export format's key order, LF
// line endings and a trailing newline. If any title fails, nothing is written.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTmdb } from '../server/tmdb.js';
import { validateExport, EXPORT_APP, EXPORT_FORMAT, MEDIA_TYPES } from '../server/items.js';

const SAMPLE_FILE = fileURLToPath(new URL('../seed/sample-titles.json', import.meta.url));
const SEED_FILE = fileURLToPath(new URL('../seed/seed.json', import.meta.url));
const START = Date.parse('2026-12-10T12:00:00.000Z');
const MINUTE = 60_000;
const PAUSE_MS = 250; // between TMDB requests, to stay polite

function fail(message) {
  console.error(`make-sample-seed: ${message}\nseed/seed.json was NOT written.`);
  process.exit(1);
}

const apiKey = process.env.TMDB_API_KEY;
if (!apiKey) fail('TMDB_API_KEY is not set (run with: node --env-file=.env scripts/make-sample-seed.mjs)');

let samples;
try {
  samples = JSON.parse(readFileSync(SAMPLE_FILE, 'utf8'));
} catch (err) {
  fail(`seed/sample-titles.json could not be read: ${err.message}`);
}
if (!Array.isArray(samples) || samples.length === 0) fail('seed/sample-titles.json must be a non-empty list');

const seen = new Set();
samples.forEach((s, i) => {
  const where = `seed/sample-titles.json entry ${i + 1}`;
  if (!Number.isInteger(s?.tmdbId) || s.tmdbId < 1) fail(`${where} needs a whole-number tmdbId`);
  if (!MEDIA_TYPES.includes(s.mediaType)) fail(`${where} needs mediaType "movie" or "tv"`);
  if (typeof s.title !== 'string' || !s.title.trim()) fail(`${where} needs a title (used as a check)`);
  const key = `${s.mediaType}:${s.tmdbId}`;
  if (seen.has(key)) fail(`${where} ("${s.title}") is listed twice`);
  seen.add(key);
});

const tmdb = createTmdb({ apiKey });
const stamp = (i) => new Date(START + i * MINUTE).toISOString();
const rows = [];
for (const [i, s] of samples.entries()) {
  if (i > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  let details;
  try {
    details = await tmdb.details(s.tmdbId, s.mediaType);
  } catch (err) {
    // TmdbError messages never carry the key; anything else is reported by name only.
    fail(`"${s.title}" (${s.mediaType} ${s.tmdbId}) could not be fetched: ${err?.code ? err.message : err?.name ?? 'Error'}`);
  }
  if (details.title !== s.title) {
    fail(`${s.mediaType} ${s.tmdbId} is "${details.title}" on TMDB, not "${s.title}"; check the id`);
  }
  rows.push({
    ...details,
    premise: null,
    note: s.note ?? null,
    tags: s.tags ?? [],
    watchedAt: null,
    addedAt: stamp(i),
    updatedAt: stamp(i),
  });
  const photos = details.castInfo.filter((m) => m.photoPath).length;
  console.log(`${String(i + 1).padStart(2)}. ${details.title} (${details.year}) - `
    + `${details.overviewPl ? 'Polish overview' : 'no Polish overview'}, ${photos}/${details.castInfo.length} cast photos`);
}

let items;
try {
  // The same checks as the server's own load; the result is in the export format's key order.
  items = validateExport({ app: EXPORT_APP, format: EXPORT_FORMAT, items: rows });
} catch (err) {
  fail(err.message);
}
const file = { app: EXPORT_APP, format: EXPORT_FORMAT, exportedAt: stamp(0), items };
const tmp = `${SEED_FILE}.tmp`;
writeFileSync(tmp, `${JSON.stringify(file, null, 2)}\n`);
renameSync(tmp, SEED_FILE);
console.log(`\nWrote seed/seed.json: ${items.length} titles.`);
