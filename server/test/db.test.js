import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateItem } from '../items.js';
import {
  DuplicateError, openDb, listItems, getItem, findByTmdb, countItems,
  insertItem, updateItem, deleteItem, replaceAll, getMeta, setMeta, transaction, SCHEMA_VERSION,
  listMissingCast, setCastInfo, stillMissingCast, listRatingsDue, stillDueForRatings, setRatings,
} from '../db.js';

const sample = (over = {}) => validateItem({ title: 'Soul', mediaType: 'movie', tmdbId: 508442, ...over });

test('insert, get, list round-trip arrays and nulls', () => {
  const db = openDb(':memory:');
  const created = insertItem(db, sample({
    genres: [16, 35], tags: ['jazz'], cast: ['Jamie Foxx', 'Tina Fey'], directors: ['Pete Docter'],
  }));
  assert.equal(typeof created.id, 'number');

  const got = getItem(db, created.id);
  assert.deepEqual(got, created);
  assert.deepEqual(got.genres, [16, 35]);
  assert.deepEqual(got.tags, ['jazz']);
  assert.deepEqual(got.cast, ['Jamie Foxx', 'Tina Fey']);
  assert.deepEqual(got.directors, ['Pete Docter']);
  assert.equal(got.watchedAt, null);
  assert.equal(got.imdbId, null);
  assert.equal(got.tmdbId, 508442);
  assert.equal(got.mediaType, 'movie');

  const empty = insertItem(db, sample({ tmdbId: null, title: 'Bare' }));
  assert.deepEqual(empty.genres, []);
  assert.deepEqual(empty.tags, []);
  assert.deepEqual(empty.cast, []);
  assert.deepEqual(empty.directors, []);

  assert.deepEqual(listItems(db), [got, empty]);
  assert.equal(countItems(db), 2);
  assert.equal(getItem(db, 9999), null);
});

test('duplicate tmdb match throws DuplicateError with .existing', () => {
  const db = openDb(':memory:');
  const first = insertItem(db, sample());
  assert.throws(() => insertItem(db, sample({ title: 'Soul again' })), (err) => {
    assert.ok(err instanceof DuplicateError);
    assert.deepEqual(err.existing, first);
    return true;
  });
  assert.equal(countItems(db), 1);
});

test('updateItem throws DuplicateError when the change would collide with another item', () => {
  const db = openDb(':memory:');
  const soul = insertItem(db, sample());
  const heat = insertItem(db, sample({ title: 'Heat', tmdbId: 949 }));
  assert.throws(() => updateItem(db, heat.id, { tmdbId: 508442, title: 'Soul' }), (err) => {
    assert.ok(err instanceof DuplicateError);
    assert.deepEqual(err.existing, soul);
    return true;
  });
  assert.deepEqual(getItem(db, heat.id), heat, 'nothing changed');
  // changing only the media type into a pair that is taken collides too
  const soulSeries = insertItem(db, sample({ mediaType: 'tv', title: 'Soul (series)' }));
  assert.throws(() => updateItem(db, soulSeries.id, { mediaType: 'movie' }), DuplicateError);
  // an item may keep its own match
  assert.equal(updateItem(db, soul.id, { tmdbId: 508442, note: 'again' }).note, 'again');
});

test('same tmdbId with different mediaType is allowed', () => {
  const db = openDb(':memory:');
  const movie = insertItem(db, sample());
  const tv = insertItem(db, sample({ mediaType: 'tv', title: 'Soul (series)' }));
  assert.notEqual(movie.id, tv.id);
  assert.equal(countItems(db), 2);
  assert.equal(findByTmdb(db, 508442, 'movie').id, movie.id);
  assert.equal(findByTmdb(db, 508442, 'tv').id, tv.id);
  assert.equal(findByTmdb(db, 1, 'movie'), null);
});

test('two unmatched entries (tmdbId null) are allowed', () => {
  const db = openDb(':memory:');
  insertItem(db, sample({ tmdbId: null, title: 'Mystery A' }));
  insertItem(db, sample({ tmdbId: null, title: 'Mystery B' }));
  assert.equal(countItems(db), 2);
  assert.deepEqual(listItems(db).map((i) => i.tmdbId), [null, null]);
});

test('updateItem changes fields and updatedAt; unknown id returns null', () => {
  const db = openDb(':memory:');
  const created = insertItem(db, sample({ updatedAt: '2020-01-01T00:00:00.000Z' }));
  const updated = updateItem(db, created.id, {
    note: 'with popcorn', tags: ['jazz', 'pixar'], watchedAt: '2026-12-01T20:00:00.000Z',
  });
  assert.equal(updated.id, created.id);
  assert.equal(updated.note, 'with popcorn');
  assert.deepEqual(updated.tags, ['jazz', 'pixar']);
  assert.equal(updated.watchedAt, '2026-12-01T20:00:00.000Z');
  assert.equal(updated.title, 'Soul');
  assert.equal(updated.addedAt, created.addedAt);
  assert.notEqual(updated.updatedAt, '2020-01-01T00:00:00.000Z');
  assert.ok(Date.parse(updated.updatedAt) > Date.parse('2020-01-01T00:00:00.000Z'));
  assert.deepEqual(getItem(db, created.id), updated);

  assert.equal(updateItem(db, 9999, { note: 'x' }), null);
});

test('deleteItem returns true then false', () => {
  const db = openDb(':memory:');
  const created = insertItem(db, sample());
  assert.equal(deleteItem(db, created.id), true);
  assert.equal(getItem(db, created.id), null);
  assert.equal(deleteItem(db, created.id), false);
  assert.equal(countItems(db), 0);
});

test('replaceAll swaps the list and reports counts', () => {
  const db = openDb(':memory:');
  insertItem(db, sample({ tmdbId: 1, title: 'Old 1' }));
  insertItem(db, sample({ tmdbId: 2, title: 'Old 2' }));
  const result = replaceAll(db, [
    sample({ tmdbId: 10, title: 'New 1' }),
    sample({ tmdbId: 11, title: 'New 2' }),
    sample({ tmdbId: null, title: 'New 3' }),
  ]);
  assert.deepEqual(result, { removed: 2, loaded: 3 });
  assert.deepEqual(listItems(db).map((i) => i.title), ['New 1', 'New 2', 'New 3']);
});

test('replaceAll rolls back when a row fails', () => {
  const db = openDb(':memory:');
  insertItem(db, sample({ tmdbId: 1, title: 'Old 1' }));
  insertItem(db, sample({ tmdbId: 2, title: 'Old 2' }));
  const before = listItems(db);
  assert.throws(() => replaceAll(db, [
    sample({ tmdbId: 10, title: 'New 1' }),
    sample({ tmdbId: 10, title: 'New 1 again' }),
  ]));
  assert.deepEqual(listItems(db), before);
});

test('meta get/set', () => {
  const db = openDb(':memory:');
  assert.equal(getMeta(db, 'seeded'), null);
  setMeta(db, 'seeded', '1');
  assert.equal(getMeta(db, 'seeded'), '1');
  setMeta(db, 'seeded', '2');
  assert.equal(getMeta(db, 'seeded'), '2');
});

test('openDb on a file path creates the directory and reopens with data intact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'filmder-db-'));
  try {
    const file = join(root, 'nested', 'dir', 'filmder.db');
    const db = openDb(file);
    assert.ok(existsSync(file));
    const created = insertItem(db, sample());
    setMeta(db, 'seeded', '1');
    db.close();

    const reopened = openDb(file);
    assert.deepEqual(listItems(reopened), [created]);
    assert.equal(getMeta(reopened, 'seeded'), '1');
    reopened.close();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// --- Schema version ---

/** A temporary directory for file databases, removed after `fn`. */
async function withDir(fn) {
  const root = await mkdtemp(join(tmpdir(), 'filmder-db-'));
  try {
    return await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const userVersion = (db) => db.prepare('PRAGMA user_version').get().user_version;
const schemaOf = (db) => db.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all();

// The schema exactly as builds before schema versions created it (user_version left at 0).
const UNVERSIONED_SCHEMA = `
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  "tmdb_id" INTEGER,
  "media_type" TEXT NOT NULL CHECK ("media_type" IN ('movie', 'tv')),
  "imdb_id" TEXT,
  "tvdb_id" INTEGER,
  "title" TEXT NOT NULL,
  "original_title" TEXT,
  "year" INTEGER,
  "overview_en" TEXT,
  "overview_pl" TEXT,
  "poster_path" TEXT,
  "genres" TEXT NOT NULL DEFAULT '[]',
  "runtime_min" INTEGER,
  "seasons" INTEGER,
  "rating" REAL,
  "directors" TEXT NOT NULL DEFAULT '[]',
  "cast" TEXT NOT NULL DEFAULT '[]',
  "premise" TEXT,
  "note" TEXT,
  "tags" TEXT NOT NULL DEFAULT '[]',
  "watched_at" TEXT,
  "added_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS items_tmdb ON items ("tmdb_id", "media_type");
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const columnsOf = (db) => db.prepare('PRAGMA table_info(items)').all();
/** The columns each migration step adds, as an updated row shows them. */
const NEW_IN_2 = { cast_info: null };
const NEW_IN_3 = { imdb_rating: null, rt_score: null, ratings_at: null };
const NEW_IN_4 = { rt_url: null };
const copyOf = (file) => `${file}.before-v${SCHEMA_VERSION}`;

/**
 * A database file exactly as version 1 wrote it (the schema before cast_info), with two titles,
 * a deleted id the sequence remembers and the seeded flag; `userVersionValue` is 0 (builds before
 * schema versions) or 1. Returns what the file held, for comparison.
 */
function makeVersion1File(file, userVersionValue) {
  const old = new DatabaseSync(file);
  old.exec(UNVERSIONED_SCHEMA);
  old.prepare(`INSERT INTO items ("media_type", "title", "tmdb_id", "year", "tags", "cast", "watched_at", "added_at", "updated_at")
    VALUES ('movie', 'Soul', 508442, 2020, '["jazz"]', '["Jamie Foxx","Tina Fey"]', '2026-12-01T20:00:00.000Z', '2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "added_at", "updated_at")
    VALUES ('tv', 'Gone', '2026-11-03T00:00:00.000Z', '2026-11-03T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "note", "added_at", "updated_at")
    VALUES ('movie', 'Kingsajz', 'VHS only', '2026-11-04T00:00:00.000Z', '2026-11-04T00:00:00.000Z')`).run();
  old.prepare('DELETE FROM items WHERE id = 2').run();
  old.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
  old.exec(`PRAGMA user_version = ${userVersionValue}`);
  const before = {
    rows: old.prepare('SELECT * FROM items ORDER BY id').all(),
    schema: schemaOf(old),
    sequence: old.prepare('SELECT * FROM sqlite_sequence').all(),
  };
  old.close();
  return before;
}

/**
 * A database file exactly as version 2 (0.2.0) wrote it: the version 1 schema plus "cast_info",
 * user_version 2, two titles (one with a cast), a deleted id and the seeded flag.
 */
function makeVersion2File(file) {
  const old = new DatabaseSync(file);
  old.exec(UNVERSIONED_SCHEMA);
  old.exec('ALTER TABLE items ADD COLUMN "cast_info" TEXT');
  old.prepare(`INSERT INTO items ("media_type", "title", "tmdb_id", "imdb_id", "rating", "tags", "cast", "cast_info", "added_at", "updated_at")
    VALUES ('movie', 'Soul', 508442, 'tt2948372', 8.1, '["jazz"]', '["Jamie Foxx"]',
      '[{"name":"Jamie Foxx","character":"Joe","photoPath":"/jf.jpg"}]', '2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "added_at", "updated_at")
    VALUES ('tv', 'Gone', '2026-11-03T00:00:00.000Z', '2026-11-03T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "note", "added_at", "updated_at")
    VALUES ('movie', 'Kingsajz', 'VHS only', '2026-11-04T00:00:00.000Z', '2026-11-04T00:00:00.000Z')`).run();
  old.prepare('DELETE FROM items WHERE id = 2').run();
  old.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
  old.exec('PRAGMA user_version = 2');
  const before = {
    rows: old.prepare('SELECT * FROM items ORDER BY id').all(),
    schema: schemaOf(old),
    sequence: old.prepare('SELECT * FROM sqlite_sequence').all(),
  };
  old.close();
  return before;
}

/**
 * A database file exactly as version 3 (0.3.0) wrote it: the version 2 schema plus the three
 * rating columns, user_version 3, three titles (one rated, one asked with nothing found, one
 * custom), a deleted id and the seeded flag.
 */
function makeVersion3File(file) {
  const old = new DatabaseSync(file);
  old.exec(UNVERSIONED_SCHEMA);
  old.exec(`
    ALTER TABLE items ADD COLUMN "cast_info" TEXT;
    ALTER TABLE items ADD COLUMN "imdb_rating" REAL;
    ALTER TABLE items ADD COLUMN "rt_score" INTEGER;
    ALTER TABLE items ADD COLUMN "ratings_at" TEXT;
  `);
  old.prepare(`INSERT INTO items ("media_type", "title", "tmdb_id", "imdb_id", "rating", "tags", "cast", "cast_info",
      "added_at", "updated_at", "imdb_rating", "rt_score", "ratings_at")
    VALUES ('movie', 'The Matrix', 603, 'tt0133093', 8.2, '["sci-fi"]', '["Keanu Reeves"]',
      '[{"name":"Keanu Reeves","character":"Neo","photoPath":"/kr.jpg"}]', '2026-11-01T00:00:00.000Z',
      '2026-11-02T00:00:00.000Z', 8.7, 83, '2026-12-10T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "added_at", "updated_at")
    VALUES ('tv', 'Gone', '2026-11-03T00:00:00.000Z', '2026-11-03T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "tmdb_id", "imdb_id", "cast_info", "added_at", "updated_at",
      "imdb_rating", "rt_score", "ratings_at")
    VALUES ('tv', 'Severance', 95396, 'tt11280740', '[]', '2026-11-04T00:00:00.000Z', '2026-11-05T00:00:00.000Z',
      8.7, NULL, '2026-12-09T00:00:00.000Z')`).run();
  old.prepare(`INSERT INTO items ("media_type", "title", "note", "added_at", "updated_at")
    VALUES ('movie', 'Kingsajz', 'VHS only', '2026-11-06T00:00:00.000Z', '2026-11-06T00:00:00.000Z')`).run();
  old.prepare('DELETE FROM items WHERE id = 2').run();
  old.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
  old.exec('PRAGMA user_version = 3');
  const before = {
    rows: old.prepare('SELECT * FROM items ORDER BY id').all(),
    schema: schemaOf(old),
    sequence: old.prepare('SELECT * FROM sqlite_sequence').all(),
  };
  old.close();
  return before;
}

test('a new database is stamped with the current schema version and gets no copy', async () => {
  assert.equal(SCHEMA_VERSION, 4);
  assert.equal(userVersion(openDb(':memory:')), 4);
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    const db = openDb(file);
    assert.equal(userVersion(db), 4);
    db.close();
    const again = openDb(file);
    assert.equal(userVersion(again), 4);
    again.close();
    assert.deepEqual(readdirSync(root), ['filmder.db'], 'no copy of a new database');
  });
});

for (const startVersion of [0, 1]) {
  test(`a version 1 database (user_version ${startVersion}) is updated to 4 in one start after one copy is saved, every row kept`, async () => {
    await withDir(async (root) => {
      const file = join(root, 'filmder.db');
      const before = makeVersion1File(file, startVersion);

      const db = openDb(file);
      assert.equal(userVersion(db), 4);
      const rows = db.prepare('SELECT * FROM items ORDER BY id').all().map((row) => ({ ...row }));
      assert.deepEqual(rows, before.rows.map((row) => ({ ...row, ...NEW_IN_2, ...NEW_IN_3, ...NEW_IN_4 })), 'every value kept, new columns empty');
      assert.deepEqual(db.prepare('SELECT * FROM sqlite_sequence').all(), before.sequence);
      assert.equal(getMeta(db, 'seeded'), '1');
      const items = listItems(db);
      assert.deepEqual(items.map((i) => [i.id, i.title, i.castInfo]), [[1, 'Soul', null], [3, 'Kingsajz', null]]);
      assert.deepEqual(items[0].cast, ['Jamie Foxx', 'Tina Fey']);
      assert.deepEqual(items[0].tags, ['jazz']);
      assert.equal(items[1].note, 'VHS only');
      assert.equal(insertItem(db, sample({ tmdbId: 1, title: 'New' })).id, 4, 'the id sequence carries on');
      db.close();

      // The copy is the database as it was: old schema, old version, same rows.
      assert.ok(existsSync(copyOf(file)));
      const copy = new DatabaseSync(copyOf(file), { readOnly: true });
      assert.equal(userVersion(copy), startVersion);
      assert.deepEqual(schemaOf(copy), before.schema);
      assert.deepEqual(copy.prepare('SELECT * FROM items ORDER BY id').all(), before.rows);
      assert.deepEqual(copy.prepare('SELECT * FROM sqlite_sequence').all(), before.sequence);
      copy.close();
      assert.deepEqual(readdirSync(root).sort(), ['filmder.db', 'filmder.db.before-v4'], 'one copy, no temporary file left');
    });
  });
}

test('an updated database has the same columns as a new one, from version 1, 2 and 3', async () => {
  await withDir(async (root) => {
    const fromOne = join(root, 'one.db');
    makeVersion1File(fromOne, 1);
    const fromTwo = join(root, 'two.db');
    makeVersion2File(fromTwo);
    const fromThree = join(root, 'three.db');
    makeVersion3File(fromThree);
    const updatedOne = openDb(fromOne);
    const updatedTwo = openDb(fromTwo);
    const updatedThree = openDb(fromThree);
    const fresh = openDb(join(root, 'new.db'));
    assert.deepEqual(columnsOf(updatedOne), columnsOf(fresh));
    assert.deepEqual(columnsOf(updatedTwo), columnsOf(fresh));
    assert.deepEqual(columnsOf(updatedThree), columnsOf(fresh));
    const column = (name) => columnsOf(fresh).find((c) => c.name === name);
    assert.ok(column('cast_info').type === 'TEXT' && column('cast_info').notnull === 0);
    for (const [name, type] of [['imdb_rating', 'REAL'], ['rt_score', 'INTEGER'], ['ratings_at', 'TEXT'], ['rt_url', 'TEXT']]) {
      assert.equal(column(name)?.type, type, name);
      assert.equal(column(name).notnull, 0, name);
      assert.equal(column(name).dflt_value, null, name);
    }
    assert.deepEqual(columnsOf(fresh).slice(-5).map((c) => c.name), ['cast_info', 'imdb_rating', 'rt_score', 'ratings_at', 'rt_url']);
    for (const db of [updatedOne, updatedTwo, updatedThree, fresh]) db.close();
  });
});

test('a version 2 database is updated to 4 in one start after a copy is saved, every row and value kept, ratings empty', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    const before = makeVersion2File(file);

    const db = openDb(file);
    assert.equal(userVersion(db), 4);
    const rows = db.prepare('SELECT * FROM items ORDER BY id').all().map((row) => ({ ...row }));
    assert.deepEqual(rows, before.rows.map((row) => ({ ...row, ...NEW_IN_3, ...NEW_IN_4 })), 'every value kept, ratings empty');
    assert.deepEqual(db.prepare('SELECT * FROM sqlite_sequence').all(), before.sequence);
    assert.equal(getMeta(db, 'seeded'), '1');
    const items = listItems(db);
    assert.deepEqual(items.map((i) => [i.id, i.title, i.imdbRating, i.rtScore, i.rtUrl, i.ratingsAt]), [
      [1, 'Soul', null, null, null, null], [3, 'Kingsajz', null, null, null, null],
    ]);
    assert.deepEqual(items[0].castInfo, [{ name: 'Jamie Foxx', character: 'Joe', photoPath: '/jf.jpg' }]);
    assert.equal(items[0].imdbId, 'tt2948372');
    assert.equal(items[0].updatedAt, '2026-11-02T00:00:00.000Z');
    assert.equal(items[1].castInfo, null);
    assert.equal(insertItem(db, sample({ tmdbId: 1, title: 'New' })).id, 4, 'the id sequence carries on');
    db.close();

    const copy = new DatabaseSync(copyOf(file), { readOnly: true });
    assert.equal(userVersion(copy), 2);
    assert.deepEqual(schemaOf(copy), before.schema);
    assert.deepEqual(copy.prepare('SELECT * FROM items ORDER BY id').all(), before.rows);
    copy.close();
    assert.deepEqual(readdirSync(root).sort(), ['filmder.db', 'filmder.db.before-v4']);
  });
});

test('a version 3 database is updated to 4 after a copy is saved: rt_url empty, every title due for ratings again, values kept', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    const before = makeVersion3File(file);

    const db = openDb(file);
    assert.equal(userVersion(db), 4);
    const rows = db.prepare('SELECT * FROM items ORDER BY id').all().map((row) => ({ ...row }));
    assert.deepEqual(
      rows,
      before.rows.map((row) => ({ ...row, ratings_at: null, ...NEW_IN_4 })),
      'every value kept, the scores included; only ratings_at cleared, so the ratings pass asks again',
    );
    assert.deepEqual(db.prepare('SELECT * FROM sqlite_sequence').all(), before.sequence);
    assert.equal(getMeta(db, 'seeded'), '1');
    const items = listItems(db);
    assert.deepEqual(items.map((i) => [i.id, i.title, i.imdbRating, i.rtScore, i.rtUrl, i.ratingsAt]), [
      [1, 'The Matrix', 8.7, 83, null, null],
      [3, 'Severance', 8.7, null, null, null],
      [4, 'Kingsajz', null, null, null, null],
    ]);
    assert.equal(items[0].updatedAt, '2026-11-02T00:00:00.000Z', 'updatedAt unchanged');
    assert.deepEqual(items[0].castInfo, [{ name: 'Keanu Reeves', character: 'Neo', photoPath: '/kr.jpg' }]);
    assert.deepEqual(
      listRatingsDue(db, { before: '2026-01-01T00:00:00.000Z' }),
      [{ id: 1, imdbId: 'tt0133093' }, { id: 3, imdbId: 'tt11280740' }],
      'both titles with an IMDb id are due at once',
    );
    assert.equal(insertItem(db, sample({ tmdbId: 1, title: 'New' })).id, 5, 'the id sequence carries on');
    db.close();

    const copy = new DatabaseSync(copyOf(file), { readOnly: true });
    assert.equal(userVersion(copy), 3);
    assert.deepEqual(schemaOf(copy), before.schema);
    assert.deepEqual(copy.prepare('SELECT * FROM items ORDER BY id').all(), before.rows, 'the copy keeps ratings_at');
    copy.close();
    assert.deepEqual(readdirSync(root).sort(), ['filmder.db', 'filmder.db.before-v4']);
  });
});

test('opening an up-to-date database again makes no copy and changes nothing', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    makeVersion1File(file, 1);
    openDb(file).close();
    rmSync(copyOf(file));
    const bytes = readFileSync(file);

    openDb(file).close();
    assert.equal(existsSync(copyOf(file)), false);
    assert.deepEqual(readFileSync(file), bytes);
  });
});

test('an older copy of the same name is replaced', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    makeVersion1File(file, 1);
    writeFileSync(copyOf(file), 'an old copy');
    openDb(file).close();
    const copy = new DatabaseSync(copyOf(file), { readOnly: true });
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM items').get().n, 2);
    copy.close();
  });
});

test('when the copy cannot be written the database is refused and left unchanged', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    makeVersion1File(file, 1);
    mkdirSync(copyOf(file)); // a folder where the copy should go
    writeFileSync(join(copyOf(file), 'keep.txt'), 'x');
    const bytes = readFileSync(file);

    assert.throws(() => openDb(file), (err) => {
      assert.equal(err.name, 'DatabaseOpenError');
      assert.ok(err.message.includes(file), err.message);
      assert.ok(err.message.includes(copyOf(file)), err.message);
      assert.match(err.message, /The database was not changed\./);
      assert.match(err.message, /make room on the disk or fix the folder's permissions/i);
      assert.match(err.message, /if the message says the file is damaged.*README, "Troubleshooting"/);
      assert.ok(err.cause, 'the underlying error is kept');
      assert.ok(err.message.includes(err.cause.message), 'and its message shown');
      return true;
    });
    assert.deepEqual(readFileSync(file), bytes, 'the database file is untouched');
    assert.deepEqual(readdirSync(root).sort(), ['filmder.db', 'filmder.db.before-v4'], 'no temporary file left');
    assert.deepEqual(readdirSync(copyOf(file)), ['keep.txt']);
  });
});

test('a database from a newer version is refused with a clear message and left alone', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    const db = openDb(file);
    insertItem(db, sample());
    db.exec('PRAGMA user_version = 5');
    db.close();

    assert.throws(() => openDb(file), (err) => {
      assert.ok(err.message.includes(file), err.message);
      assert.match(err.message, /newer version of Filmder/);
      assert.match(err.message, /schema version 5/);
      assert.ok(err.message.includes(`${file}.before-v5`), 'names the copy made before that update');
      return true;
    });
    const check = new DatabaseSync(file);
    assert.equal(userVersion(check), 5);
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM items').get().n, 1);
    check.close();
    assert.equal(existsSync(`${file}.before-v5`), false);
  });
});

test('migration steps run in order, in one transaction, from the file version up', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    openDb(file, { migrations: [] }).close(); // a file at version 1

    const ran = [];
    const steps = [
      (db) => { ran.push(2); db.exec('CREATE TABLE two (x)'); },
      (db) => { ran.push(3); db.exec('CREATE TABLE three (x)'); },
    ];
    const db = openDb(file, { migrations: steps });
    assert.deepEqual(ran, [2, 3]);
    assert.equal(userVersion(db), 3);
    db.close();
    openDb(file, { migrations: steps }).close();
    assert.deepEqual(ran, [2, 3], 'nothing runs twice');

    const failing = [...steps, (d) => { d.exec('CREATE TABLE four (x)'); throw new Error('step 4 broke'); }];
    assert.throws(() => openDb(file, { migrations: failing }), (err) => {
      assert.ok(err.message.includes(file), err.message);
      assert.match(err.message, /step 4 broke/);
      return true;
    });
    const check = new DatabaseSync(file);
    assert.equal(userVersion(check), 3, 'a failed step changes nothing');
    assert.equal(check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'four'").get().n, 0);
    check.close();
  });
});

test('a file that is not a database fails with a message naming the file and what to do', async () => {
  await withDir(async (root) => {
    const file = join(root, 'filmder.db');
    writeFileSync(file, 'this is not a database, just text that is long enough to have a header'.repeat(20));
    assert.throws(() => openDb(file), (err) => {
      assert.ok(err.message.includes(file), err.message);
      assert.match(err.message, /not a database/);
      assert.match(err.message, /backup/i);
      return true;
    });
  });
});

test('transaction rethrows the original error even if ROLLBACK fails', () => {
  const db = openDb(':memory:');
  assert.throws(() => transaction(db, () => {
    db.exec('ROLLBACK'); // the transaction is gone, so the ROLLBACK in transaction() fails
    throw new Error('the original problem');
  }), /the original problem/);
  assert.equal(transaction(db, () => 42), 42, 'the connection is usable afterwards');
});

// --- Inserting with a preferred id (Undo after a delete) ---

test('insertItem keeps a preferred id that was issued before and is free', () => {
  const db = openDb(':memory:');
  const a = insertItem(db, sample({ tmdbId: 1, title: 'A' }));
  const b = insertItem(db, sample({ tmdbId: 2, title: 'B' }));
  deleteItem(db, b.id);
  deleteItem(db, a.id);

  assert.equal(insertItem(db, sample({ tmdbId: 1, title: 'A' }), { preferredId: a.id }).id, a.id);
  assert.equal(insertItem(db, sample({ tmdbId: 2, title: 'B' }), { preferredId: b.id }).id, b.id);
  const next = insertItem(db, sample({ tmdbId: 3, title: 'C' }));
  assert.equal(next.id, b.id + 1, 'the sequence carries on from its high-water mark');
});

test('insertItem falls back to a new id when the preferred one is taken, invalid or never issued', () => {
  const db = openDb(':memory:');
  const a = insertItem(db, sample({ tmdbId: 1, title: 'A' }));
  let expected = a.id;
  for (const preferredId of [a.id, 0, -1, 1.5, '1', null, undefined, 2 ** 53, 9999]) {
    expected += 1;
    const item = insertItem(db, sample({ tmdbId: expected, title: `T${expected}` }), { preferredId });
    assert.equal(item.id, expected, `preferredId ${preferredId}`);
  }
});

// --- Cast with roles and photos ---

const CAST_INFO = [
  { name: 'Jamie Foxx', character: 'Joe Gardner (voice)', photoPath: '/jamie.jpg' },
  { name: 'Tina Fey', character: null, photoPath: null },
];

test('castInfo round-trips null, [] and a full list through insert, get and update', () => {
  const db = openDb(':memory:');
  const none = insertItem(db, sample({ tmdbId: 1 }));
  const empty = insertItem(db, sample({ tmdbId: 2, cast: ['Kept Name'], castInfo: [] }));
  const full = insertItem(db, sample({ tmdbId: 3, castInfo: CAST_INFO }));

  assert.equal(none.castInfo, null);
  assert.deepEqual(empty.castInfo, []);
  assert.deepEqual(empty.cast, ['Kept Name']);
  assert.deepEqual(full.castInfo, CAST_INFO);
  assert.deepEqual(full.cast, ['Jamie Foxx', 'Tina Fey']);
  assert.deepEqual(listItems(db), [none, empty, full]);
  assert.equal(db.prepare('SELECT "cast_info" FROM items WHERE id = ?').get(none.id).cast_info, null, 'stored as NULL');

  assert.deepEqual(updateItem(db, none.id, { castInfo: CAST_INFO }).castInfo, CAST_INFO);
  assert.deepEqual(updateItem(db, full.id, { castInfo: [] }).castInfo, []);
  assert.equal(updateItem(db, empty.id, { castInfo: null }).castInfo, null);
  assert.deepEqual(updateItem(db, empty.id, { note: 'n' }).castInfo, null, 'other changes leave it alone');
});

test('listMissingCast lists titles with a TMDB match and no castInfo yet, by id', () => {
  const db = openDb(':memory:');
  const a = insertItem(db, sample({ tmdbId: 10, mediaType: 'tv' }));
  insertItem(db, sample({ tmdbId: null, title: 'Unmatched' }));
  insertItem(db, sample({ tmdbId: 11, castInfo: [] }));
  insertItem(db, sample({ tmdbId: 12, castInfo: CAST_INFO }));
  const b = insertItem(db, sample({ tmdbId: 13 }));
  assert.deepEqual(listMissingCast(db), [
    { id: a.id, tmdbId: 10, mediaType: 'tv' },
    { id: b.id, tmdbId: 13, mediaType: 'movie' },
  ]);
});

test('setCastInfo writes cast and castInfo only while the match is the same and castInfo is empty; updatedAt stays', () => {
  const db = openDb(':memory:');
  const item = insertItem(db, sample({ tmdbId: 10, cast: ['Old Name'], updatedAt: '2020-01-01T00:00:00.000Z' }));
  const ref = { tmdbId: 10, mediaType: 'movie' };

  assert.equal(setCastInfo(db, item.id, { tmdbId: 11, mediaType: 'movie', cast: ['X'], castInfo: CAST_INFO }), false, 'other match');
  assert.equal(setCastInfo(db, item.id, { tmdbId: 10, mediaType: 'tv', cast: ['X'], castInfo: CAST_INFO }), false, 'other type');
  assert.equal(setCastInfo(db, 9999, { ...ref, cast: ['X'], castInfo: CAST_INFO }), false, 'deleted');
  assert.deepEqual(getItem(db, item.id), item);

  assert.equal(setCastInfo(db, item.id, { ...ref, cast: ['Jamie Foxx', 'Tina Fey'], castInfo: CAST_INFO }), true);
  const filled = getItem(db, item.id);
  assert.deepEqual(filled, { ...item, cast: ['Jamie Foxx', 'Tina Fey'], castInfo: CAST_INFO });
  assert.equal(filled.updatedAt, '2020-01-01T00:00:00.000Z');

  assert.equal(setCastInfo(db, item.id, { ...ref, cast: [], castInfo: [] }), false, 'already filled');
  assert.deepEqual(getItem(db, item.id), filled);

  // Without `cast` the stored names stay (TMDB no longer knows the title).
  const other = insertItem(db, sample({ tmdbId: 20, cast: ['Kept'] }));
  assert.equal(setCastInfo(db, other.id, { tmdbId: 20, mediaType: 'movie', castInfo: [] }), true);
  assert.deepEqual(getItem(db, other.id), { ...other, castInfo: [] });
});

test('stillMissingCast: true only for the same row, same match, castInfo still empty', () => {
  const db = openDb(':memory:');
  const item = insertItem(db, sample({ tmdbId: 10 }));
  const ref = { id: item.id, tmdbId: 10, mediaType: 'movie' };
  assert.equal(stillMissingCast(db, ref), true);
  assert.equal(stillMissingCast(db, { ...ref, tmdbId: 11 }), false);
  assert.equal(stillMissingCast(db, { ...ref, mediaType: 'tv' }), false);
  assert.equal(stillMissingCast(db, { ...ref, id: 9999 }), false);
  setCastInfo(db, item.id, { tmdbId: 10, mediaType: 'movie', castInfo: [] });
  assert.equal(stillMissingCast(db, ref), false);
});

// --- IMDb and Rotten Tomatoes ratings ---

const RT_URL = 'https://www.rottentomatoes.com/m/matrix/';
const RATED = { imdbId: 'tt0133093', imdbRating: 8.7, rtScore: 83, rtUrl: RT_URL, ratingsAt: '2026-12-01T00:00:00.000Z' };

test('the ratings round-trip through insert, get, list and update, nulls included', () => {
  const db = openDb(':memory:');
  const rated = insertItem(db, sample({ tmdbId: 1, ...RATED }));
  const unrated = insertItem(db, sample({ tmdbId: 2, imdbId: 'tt2' }));
  const noRt = insertItem(db, sample({ tmdbId: 3, imdbId: 'tt3', imdbRating: 9.2, ratingsAt: '2026-12-02T00:00:00.000Z' }));

  assert.deepEqual([rated.imdbRating, rated.rtScore, rated.rtUrl, rated.ratingsAt], [8.7, 83, RT_URL, '2026-12-01T00:00:00.000Z']);
  assert.deepEqual([unrated.imdbRating, unrated.rtScore, unrated.rtUrl, unrated.ratingsAt], [null, null, null, null]);
  assert.deepEqual([noRt.imdbRating, noRt.rtScore, noRt.rtUrl], [9.2, null, null]);
  assert.deepEqual(listItems(db), [rated, unrated, noRt]);
  assert.equal(typeof db.prepare('SELECT "rt_score" FROM items WHERE id = ?').get(rated.id).rt_score, 'number');
  assert.equal(db.prepare('SELECT "rt_url" FROM items WHERE id = ?').get(rated.id).rt_url, RT_URL);

  const cleared = updateItem(db, rated.id, { imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: null });
  assert.deepEqual([cleared.imdbRating, cleared.rtScore, cleared.rtUrl, cleared.ratingsAt], [null, null, null, null]);
  assert.equal(updateItem(db, noRt.id, { note: 'n' }).imdbRating, 9.2, 'other changes leave them alone');
});

test('listRatingsDue: titles with an IMDb id, never asked first (by id), then asked before the cutoff, oldest first', () => {
  const db = openDb(':memory:');
  const cutoff = '2026-11-11T00:00:00.000Z';
  const at = (ratingsAt, n) => sample({ tmdbId: n, imdbId: `tt${n}`, imdbRating: 7, rtUrl: null, ratingsAt });
  const fresh = insertItem(db, at('2026-12-01T00:00:00.000Z', 1));
  const older = insertItem(db, at('2026-10-01T00:00:00.000Z', 2));
  const never = insertItem(db, sample({ tmdbId: 3, imdbId: 'tt3' }));
  insertItem(db, sample({ tmdbId: 4, title: 'No IMDb id' }));
  insertItem(db, sample({ tmdbId: null, title: 'Custom' }));
  const oldest = insertItem(db, at('2026-09-01T00:00:00.000Z', 6));
  const exactlyAtCutoff = insertItem(db, at(cutoff, 7));
  const neverToo = insertItem(db, sample({ tmdbId: 8, imdbId: 'tt8', mediaType: 'tv' }));

  assert.deepEqual(listRatingsDue(db, { before: cutoff }), [
    { id: never.id, imdbId: 'tt3' },
    { id: neverToo.id, imdbId: 'tt8' },
    { id: oldest.id, imdbId: 'tt6' },
    { id: older.id, imdbId: 'tt2' },
  ]);
  assert.ok(![fresh.id, exactlyAtCutoff.id].some((id) => listRatingsDue(db, { before: cutoff }).some((e) => e.id === id)));
  assert.equal(listRatingsDue(db, { before: '2027-01-01T00:00:00.000Z' }).length, 6);
});

test('stillDueForRatings: the same row with the same IMDb id, not asked since the cutoff', () => {
  const db = openDb(':memory:');
  const before = '2026-11-11T00:00:00.000Z';
  const item = insertItem(db, sample({ tmdbId: 1, imdbId: 'tt1' }));
  const ref = { id: item.id, imdbId: 'tt1', before };
  assert.equal(stillDueForRatings(db, ref), true);
  assert.equal(stillDueForRatings(db, { ...ref, imdbId: 'tt2' }), false);
  assert.equal(stillDueForRatings(db, { ...ref, id: 9999 }), false);

  updateItem(db, item.id, { ratingsAt: '2026-10-01T00:00:00.000Z' });
  assert.equal(stillDueForRatings(db, ref), true, 'asked before the cutoff');
  updateItem(db, item.id, { ratingsAt: '2026-12-01T00:00:00.000Z' });
  assert.equal(stillDueForRatings(db, ref), false, 'asked since');
});

test('setRatings writes only the four fields, leaves updatedAt alone, and only while the IMDb id is the same', () => {
  const db = openDb(':memory:');
  const item = insertItem(db, sample({ tmdbId: 1, imdbId: 'tt1', note: 'n', updatedAt: '2020-01-01T00:00:00.000Z' }));
  const values = { imdbRating: 8.7, rtScore: 83, rtUrl: RT_URL, ratingsAt: '2026-12-11T10:00:00.000Z' };

  assert.equal(setRatings(db, item.id, { imdbId: 'tt2', ...values }), false, 'other IMDb id');
  assert.equal(setRatings(db, 9999, { imdbId: 'tt1', ...values }), false, 'deleted');
  assert.deepEqual(getItem(db, item.id), item);

  assert.equal(setRatings(db, item.id, { imdbId: 'tt1', ...values }), true);
  assert.deepEqual(getItem(db, item.id), { ...item, ...values });
  assert.equal(getItem(db, item.id).updatedAt, '2020-01-01T00:00:00.000Z');

  // An answer with no value still records when OMDb was asked, and clears an address it no longer gives.
  assert.equal(setRatings(db, item.id, { imdbId: 'tt1', imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: '2026-12-12T00:00:00.000Z' }), true);
  assert.deepEqual(getItem(db, item.id), { ...item, imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: '2026-12-12T00:00:00.000Z' });
  // Without rtUrl (a caller from before it existed) the address is cleared too, never left stale.
  setRatings(db, item.id, { imdbId: 'tt1', ...values });
  assert.equal(setRatings(db, item.id, { imdbId: 'tt1', imdbRating: 7, rtScore: null, ratingsAt: '2026-12-13T00:00:00.000Z' }), true);
  assert.equal(getItem(db, item.id).rtUrl, null);

  const custom = insertItem(db, sample({ tmdbId: null, title: 'Custom' }));
  assert.equal(setRatings(db, custom.id, { imdbId: null, ...values }), false, 'never for a title without an IMDb id');
  assert.throws(() => setRatings(db, item.id, { imdbId: 'tt1', imdbRating: 8, rtScore: null, ratingsAt: null }), TypeError);
});
