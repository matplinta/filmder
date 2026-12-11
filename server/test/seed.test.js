import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ValidationError, validateItem } from '../items.js';
import { openDb, countItems, listItems, insertItem, deleteItem, getMeta } from '../db.js';
import { seedIfNeeded } from '../seed.js';

const ROWS = [
  { tmdbId: 603, mediaType: 'movie', title: 'The Matrix', year: 1999, tags: ['sci-fi'] },
  { tmdbId: 95396, mediaType: 'tv', title: 'Severance', year: 2022, watchedAt: '2024-03-01T21:00:00.000Z' },
  { tmdbId: null, mediaType: 'movie', title: 'Kingsajz', year: 1987, note: 'VHS only' },
];

/** A temp dir with seed.json holding `rows` in the export format; removed after the test. */
async function seedDir(t, rows = ROWS) {
  const dir = await mkdtemp(join(tmpdir(), 'filmder-seed-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const seedFile = join(dir, 'seed.json');
  await writeFile(seedFile, JSON.stringify({ app: 'filmder', format: 1, exportedAt: new Date().toISOString(), items: rows }));
  return { dir, seedFile };
}

test('seeds an unseeded database once', async (t) => {
  const { seedFile } = await seedDir(t);
  const db = openDb(':memory:');

  assert.deepEqual(seedIfNeeded(db, seedFile), { seeded: true, loaded: ROWS.length });
  assert.equal(countItems(db), ROWS.length);
  assert.equal(getMeta(db, 'seeded'), '1');
  const items = listItems(db);
  assert.deepEqual(items.map((i) => i.title), ['The Matrix', 'Severance', 'Kingsajz']);
  assert.deepEqual(items[0].tags, ['sci-fi']);
  assert.equal(items[1].watchedAt, '2024-03-01T21:00:00.000Z');
  assert.equal(items[2].note, 'VHS only');

  assert.deepEqual(seedIfNeeded(db, seedFile), { seeded: false, loaded: 0 });
  assert.equal(countItems(db), ROWS.length, 'a second run adds nothing');
});

test('does not seed again after everything was deleted', async (t) => {
  const { dir, seedFile } = await seedDir(t);
  const dbFile = join(dir, 'filmder.db');

  const first = openDb(dbFile);
  assert.equal(seedIfNeeded(first, seedFile).seeded, true);
  for (const { id } of listItems(first)) deleteItem(first, id);
  assert.equal(countItems(first), 0);
  first.close();

  const restarted = openDb(dbFile);
  try {
    assert.deepEqual(seedIfNeeded(restarted, seedFile), { seeded: false, loaded: 0 });
    assert.equal(countItems(restarted), 0);
  } finally {
    restarted.close(); // before the temp dir is removed (Windows will not delete an open file)
  }
});

test('does not seed a database that already has items but no flag', async (t) => {
  const { seedFile } = await seedDir(t);
  const db = openDb(':memory:');
  const own = insertItem(db, validateItem({ tmdbId: 1, mediaType: 'movie', title: 'Mine' }));

  assert.deepEqual(seedIfNeeded(db, seedFile), { seeded: false, loaded: 0 });
  assert.deepEqual(listItems(db), [own]);
  assert.equal(getMeta(db, 'seeded'), '1');
});

test('missing seed file on an empty database leaves the flag unset', async (t) => {
  const { dir } = await seedDir(t);
  const db = openDb(':memory:');

  assert.deepEqual(seedIfNeeded(db, join(dir, 'nope.json')), { seeded: false, loaded: 0 });
  assert.equal(countItems(db), 0);
  assert.equal(getMeta(db, 'seeded'), null);
});

test('a seed file with a bad row throws and loads nothing', async (t) => {
  const { seedFile } = await seedDir(t, [...ROWS, { tmdbId: 7, mediaType: 'film', title: 'Bad' }]);
  const db = openDb(':memory:');

  assert.throws(() => seedIfNeeded(db, seedFile), ValidationError);
  assert.equal(countItems(db), 0);
  assert.equal(getMeta(db, 'seeded'), null);

  await writeFile(seedFile, '{ "app": "filmder", "format": 1, "items": [');
  assert.throws(() => seedIfNeeded(db, seedFile), /seed/i, 'unreadable JSON names the seed file');
  assert.equal(countItems(db), 0);
  assert.equal(getMeta(db, 'seeded'), null);
});

test('the real seed file loads the 16 sample titles, with posters and the cast\'s roles and photos', async () => {
  const db = openDb(':memory:');
  const seedFile = fileURLToPath(new URL('../../seed/seed.json', import.meta.url));
  const samples = JSON.parse(await readFile(new URL('../../seed/sample-titles.json', import.meta.url), 'utf8'));

  assert.deepEqual(seedIfNeeded(db, seedFile), { seeded: true, loaded: 16 });
  const items = listItems(db);
  assert.equal(items.length, 16);
  assert.deepEqual(
    items.map((i) => [i.mediaType, i.tmdbId, i.title]),
    samples.map((s) => [s.mediaType, s.tmdbId, s.title]),
    'the sample list, in its order',
  );
  assert.equal(items.filter((i) => i.mediaType === 'tv').length, 4);
  for (const item of items) {
    assert.match(item.posterPath ?? '', /^\/\S+\.jpg$/, `${item.title} has a poster`);
    assert.ok(item.overviewEn, `${item.title} has an overview`);
    assert.ok(item.tags.length >= 1 && item.tags.length <= 3, `${item.title} has 1-3 tags`);
    assert.equal(item.watchedAt, null, `${item.title} is to watch`);
    assert.ok(Array.isArray(item.castInfo) && item.castInfo.length > 0, `${item.title} has its cast fetched`);
    assert.deepEqual(item.cast, item.castInfo.map((m) => m.name));
  }
  // A fresh install shows portraits at once: nothing is left for the background fill-in.
  assert.ok(items.every((i) => i.castInfo.some((m) => m.photoPath)));
  // Stable "recently added" order: one minute apart, in list order.
  const added = items.map((i) => Date.parse(i.addedAt));
  assert.ok(added.every((t, n) => n === 0 || t - added[n - 1] === 60_000));
});
