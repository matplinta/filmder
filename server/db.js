import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

/** Item field → column. Array fields are stored as JSON text; so is castInfo, which may be NULL. */
const COLUMNS = {
  tmdbId: 'tmdb_id',
  mediaType: 'media_type',
  imdbId: 'imdb_id',
  tvdbId: 'tvdb_id',
  title: 'title',
  originalTitle: 'original_title',
  year: 'year',
  overviewEn: 'overview_en',
  overviewPl: 'overview_pl',
  posterPath: 'poster_path',
  genres: 'genres',
  runtimeMin: 'runtime_min',
  seasons: 'seasons',
  rating: 'rating',
  directors: 'directors',
  cast: 'cast',
  castInfo: 'cast_info',
  premise: 'premise',
  note: 'note',
  tags: 'tags',
  watchedAt: 'watched_at',
  addedAt: 'added_at',
  updatedAt: 'updated_at',
  imdbRating: 'imdb_rating',
  rtScore: 'rt_score',
  ratingsAt: 'ratings_at',
  rtUrl: 'rt_url',
};
const FIELDS = Object.keys(COLUMNS);
const ARRAY_FIELDS = new Set(['genres', 'directors', 'cast', 'tags']);
/** JSON fields where NULL means "not known yet" rather than an empty list. */
const NULLABLE_JSON_FIELDS = new Set(['castInfo']);

// "cast" is an SQL keyword, so every column name is quoted.
const q = (field) => `"${COLUMNS[field]}"`;

/**
 * The newest database schema, for a new file; columns added by a migration step go at the end,
 * where ALTER TABLE puts them, so a new file and an updated one look the same. A database stores
 * its schema version in PRAGMA user_version; builds before versioning left it at 0 with the
 * version 1 schema (this one without "cast_info", the three rating columns and "rt_url").
 */
const SCHEMA = `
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
  "updated_at" TEXT NOT NULL,
  "cast_info" TEXT,
  "imdb_rating" REAL,
  "rt_score" INTEGER,
  "ratings_at" TEXT,
  "rt_url" TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS items_tmdb ON items ("tmdb_id", "media_type");
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

/**
 * Schema changes, oldest first: MIGRATIONS[i] takes a database from version i + 1 to i + 2.
 * A schema change appends a step here and updates SCHEMA (for new files) to match;
 * a released step is never edited or reordered.
 * @type {((db: DatabaseSync) => void)[]}
 */
const MIGRATIONS = [
  // 1 → 2 (0.2.0): the cast with roles and photos, NULL until fetched.
  (db) => db.exec('ALTER TABLE items ADD COLUMN "cast_info" TEXT'),
  // 2 → 3 (0.3.0): IMDb rating, Rotten Tomatoes score and when OMDb was last asked; NULL until then.
  (db) => db.exec(`
    ALTER TABLE items ADD COLUMN "imdb_rating" REAL;
    ALTER TABLE items ADD COLUMN "rt_score" INTEGER;
    ALTER TABLE items ADD COLUMN "ratings_at" TEXT;
  `),
  // 3 → 4 (0.4.0): the Rotten Tomatoes page address, NULL until OMDb gives it. Every title is made
  // due for the ratings pass again, so titles asked before OMDb was asked for the address get it;
  // the stored scores stay, so nothing disappears from the screen meanwhile.
  (db) => db.exec(`
    ALTER TABLE items ADD COLUMN "rt_url" TEXT;
    UPDATE items SET "ratings_at" = NULL;
  `),
];

/** The schema version this code writes. */
export const SCHEMA_VERSION = MIGRATIONS.length + 1;

const OPEN_HINT = 'If the file is damaged, stop the service and put back a copy from a backup '
  + '(README, "Backup"), or move the file aside to start over with the built-in list.';

/** A database that cannot be used, with a message for the person running the server. */
class DatabaseOpenError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'DatabaseOpenError';
  }
}

export class DuplicateError extends Error {
  constructor(existing) {
    super(`"${existing.title}" is already on the list`);
    this.name = 'DuplicateError';
    this.existing = existing;
  }
}

/** Where the copy of `file` made before updating it to schema `version` goes. */
const copyBeforeUpdate = (file, version) => `${file}.before-v${version}`;

/**
 * Saves a consistent copy of the database before a migration changes it, replacing an older copy
 * of the same name. Written under a temporary name first, so a failure never leaves half a copy.
 * VACUUM INTO cannot run inside a transaction: call it before the migration's BEGIN.
 */
function saveCopy(db, file, latest) {
  const copy = copyBeforeUpdate(file, latest);
  const partial = `${copy}.partial`;
  try {
    rmSync(partial, { force: true });
    db.prepare('VACUUM INTO ?').run(partial);
    renameSync(partial, copy);
  } catch (err) {
    try {
      rmSync(partial, { force: true });
    } catch {
      // the error that stopped the copy is what matters
    }
    throw new DatabaseOpenError(
      `Could not save a copy of the database ${file} as ${copy} before updating it to schema version `
      + `${latest}: ${err.message}. The database was not changed. Make room on the disk or fix the `
      + "folder's permissions, then start Filmder again; if the message says the file is damaged "
      + '(for example "malformed"), see README, "Troubleshooting".',
      { cause: err },
    );
  }
}

/**
 * Brings the schema up to date: creates it in a new database, adopts a database from before
 * schema versions as version 1, saves a copy of an existing database before changing it, runs
 * the migration steps it lacks (all in one transaction), and refuses a database written by a
 * newer version (an app rollback does not roll back data).
 */
function migrate(db, file, migrations) {
  const latest = migrations.length + 1;
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > latest) {
    throw new DatabaseOpenError(
      `The database ${file} was written by a newer version of Filmder (schema version ${version}; `
      + `this version knows up to ${latest}). Install that newer version again, or put back the copy `
      + `saved before that update, ${copyBeforeUpdate(file, version)}, or a backup made with this version `
      + '(README, "Troubleshooting" and "Backup"). The file was not changed.',
    );
  }
  if (version === latest) return;
  const hasItems = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'items'").get());
  if (hasItems && file !== ':memory:') saveCopy(db, file, latest);
  try {
    transaction(db, () => {
      let from = version;
      if (version === 0) {
        if (hasItems) {
          from = 1;
        } else {
          db.exec(SCHEMA);
          from = latest;
        }
      }
      for (let v = from; v < latest; v += 1) migrations[v - 1](db);
      db.exec(`PRAGMA user_version = ${latest}`);
    });
  } catch (err) {
    throw new DatabaseOpenError(
      `Could not update the database ${file} to schema version ${latest}: ${err.message}. `
      + 'Nothing was changed; the previous version of Filmder can still use it.',
      { cause: err },
    );
  }
}

/**
 * Opens (or creates) the database; `':memory:'` for tests. Throws an error whose message names
 * the file and says what to do when it cannot be opened or is from a newer version.
 * @param {string} file
 * @param {{ migrations?: ((db: DatabaseSync) => void)[] }} [options] for tests; the real steps by default
 */
export function openDb(file, { migrations = MIGRATIONS } = {}) {
  let db;
  try {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    db = new DatabaseSync(file);
    migrate(db, file, migrations);
    return db;
  } catch (err) {
    try {
      db?.close();
    } catch {
      // already unusable; the original error is what matters
    }
    if (err instanceof DatabaseOpenError) throw err;
    throw new DatabaseOpenError(`Could not open the database ${file}: ${err.message}. ${OPEN_HINT}`, { cause: err });
  }
}

function toColumn(field, value) {
  if (ARRAY_FIELDS.has(field)) return JSON.stringify(value ?? []);
  if (NULLABLE_JSON_FIELDS.has(field)) return value == null ? null : JSON.stringify(value);
  return value ?? null;
}

function rowToItem(row) {
  const item = { id: row.id };
  for (const field of FIELDS) {
    const value = row[COLUMNS[field]];
    if (ARRAY_FIELDS.has(field)) item[field] = JSON.parse(value);
    else if (NULLABLE_JSON_FIELDS.has(field)) item[field] = value === null ? null : JSON.parse(value);
    else item[field] = value;
  }
  return item;
}

/** Runs fn in a transaction; any error rolls everything back and is rethrown as it was. */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // e.g. no transaction left to roll back: keep the error that caused it
    }
    throw err;
  }
}

export function listItems(db) {
  return db.prepare('SELECT * FROM items ORDER BY id').all().map(rowToItem);
}

export function getItem(db, id) {
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  return row ? rowToItem(row) : null;
}

export function findByTmdb(db, tmdbId, mediaType) {
  const row = db
    .prepare('SELECT * FROM items WHERE "tmdb_id" = ? AND "media_type" = ?')
    .get(tmdbId, mediaType);
  return row ? rowToItem(row) : null;
}

export function countItems(db) {
  return db.prepare('SELECT COUNT(*) AS n FROM items').get().n;
}

/** Throws DuplicateError when another item already has this TMDB match. */
function assertUnique(db, tmdbId, mediaType, ownId = null) {
  if (tmdbId == null) return;
  const existing = findByTmdb(db, tmdbId, mediaType);
  if (existing && existing.id !== ownId) throw new DuplicateError(existing);
}

/**
 * True when `id` can be given back to a title: a whole number the id sequence has issued
 * before (so inserting it leaves AUTOINCREMENT alone) that no row has now.
 */
function isReusableId(db, id) {
  if (!Number.isSafeInteger(id) || id <= 0) return false;
  const issued = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'items'").get()?.seq ?? 0;
  return id <= issued && getItem(db, id) === null;
}

/**
 * @param {Omit<import('./items.js').Item,'id'>} data
 * @param {{ preferredId?: unknown }} [options] preferredId: the id a deleted title had (Undo); used
 *   when it was issued before and is free, otherwise the title gets a new id
 */
export function insertItem(db, data, { preferredId } = {}) {
  assertUnique(db, data.tmdbId, data.mediaType);
  const now = new Date().toISOString();
  const values = { ...data, addedAt: data.addedAt ?? now, updatedAt: data.updatedAt ?? now };
  const withId = isReusableId(db, preferredId);
  const columns = [...(withId ? ['id'] : []), ...FIELDS.map(q)];
  const params = [...(withId ? [preferredId] : []), ...FIELDS.map((f) => toColumn(f, values[f]))];
  const sql = `INSERT INTO items (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
  const { lastInsertRowid } = db.prepare(sql).run(...params);
  return getItem(db, Number(lastInsertRowid));
}

/** Updates the given fields and `updatedAt`; null when the id does not exist. */
export function updateItem(db, id, fields) {
  const current = getItem(db, id);
  if (!current) return null;
  const changes = { ...fields, updatedAt: new Date().toISOString() };
  const names = FIELDS.filter((f) => f !== 'addedAt' && f in changes);
  const next = { ...current, ...changes };
  assertUnique(db, next.tmdbId, next.mediaType, id);
  const sql = `UPDATE items SET ${names.map((f) => `${q(f)} = ?`).join(', ')} WHERE id = ?`;
  db.prepare(sql).run(...names.map((f) => toColumn(f, changes[f])), id);
  return getItem(db, id);
}

/**
 * Titles whose cast with roles and photos has not been fetched yet (only those with a TMDB match).
 * @returns {{ id: number, tmdbId: number, mediaType: 'movie'|'tv' }[]} by id
 */
export function listMissingCast(db) {
  return db
    .prepare('SELECT id, "tmdb_id", "media_type" FROM items WHERE "tmdb_id" IS NOT NULL AND "cast_info" IS NULL ORDER BY id')
    .all()
    .map((row) => ({ id: row.id, tmdbId: row.tmdb_id, mediaType: row.media_type }));
}

/**
 * Whether the title still waits for its cast: it exists, has this TMDB match and no castInfo yet
 * (the fill-in checks just before asking TMDB, since the list may have changed meanwhile).
 */
export function stillMissingCast(db, { id, tmdbId, mediaType }) {
  return Boolean(db
    .prepare('SELECT 1 FROM items WHERE id = ? AND "tmdb_id" = ? AND "media_type" = ? AND "cast_info" IS NULL')
    .get(id, tmdbId, mediaType));
}

/**
 * Stores a fetched cast for the cast fill-in: only while the title still has this TMDB match and
 * no castInfo yet (it may have been deleted, re-matched or filled in meanwhile). Leaves updatedAt
 * alone: nobody changed the title. Without `cast` the stored names are kept.
 * @param {{ tmdbId: number, mediaType: 'movie'|'tv', cast?: string[],
 *           castInfo: import('./items.js').CastMember[] }} values cleaned already
 * @returns {boolean} whether the title was written
 */
export function setCastInfo(db, id, { tmdbId, mediaType, cast, castInfo }) {
  if (!Array.isArray(castInfo)) throw new TypeError('castInfo must be a list');
  const sets = [`${q('castInfo')} = ?`];
  const params = [toColumn('castInfo', castInfo)];
  if (cast !== undefined) {
    sets.push(`${q('cast')} = ?`);
    params.push(toColumn('cast', cast));
  }
  const sql = `UPDATE items SET ${sets.join(', ')}
    WHERE id = ? AND "tmdb_id" = ? AND "media_type" = ? AND "cast_info" IS NULL`;
  return db.prepare(sql).run(...params, id, tmdbId, mediaType).changes > 0;
}

/**
 * Titles due for an OMDb lookup: those with an IMDb id that were never asked (by id), then those
 * last asked before `before` (an ISO timestamp), oldest first.
 * @returns {{ id: number, imdbId: string }[]}
 */
export function listRatingsDue(db, { before }) {
  return db
    .prepare(`SELECT id, "imdb_id" FROM items
      WHERE "imdb_id" IS NOT NULL AND ("ratings_at" IS NULL OR "ratings_at" < ?)
      ORDER BY "ratings_at" IS NOT NULL, "ratings_at", id`)
    .all(before)
    .map((row) => ({ id: row.id, imdbId: row.imdb_id }));
}

/**
 * Whether the title is still due for a lookup: it exists, has this IMDb id and was not asked
 * since `before` (the ratings pass checks just before asking OMDb; the list may have changed).
 */
export function stillDueForRatings(db, { id, imdbId, before }) {
  return Boolean(db
    .prepare('SELECT 1 FROM items WHERE id = ? AND "imdb_id" = ? AND ("ratings_at" IS NULL OR "ratings_at" < ?)')
    .get(id, imdbId, before));
}

/**
 * Stores an OMDb answer for the ratings pass: exactly the four rating fields (a missing value is
 * stored as null), only while the title still has this IMDb id (it may have been deleted or
 * re-matched meanwhile). Leaves updatedAt alone: nobody changed the title.
 * @param {{ imdbId: string, imdbRating: number|null, rtScore: number|null, rtUrl: string|null,
 *           ratingsAt: string }} values cleaned already
 * @returns {boolean} whether the title was written
 */
export function setRatings(db, id, { imdbId, imdbRating, rtScore, rtUrl, ratingsAt }) {
  if (typeof ratingsAt !== 'string') throw new TypeError('ratingsAt must be a timestamp');
  const sql = `UPDATE items SET ${q('imdbRating')} = ?, ${q('rtScore')} = ?, ${q('rtUrl')} = ?, ${q('ratingsAt')} = ?
    WHERE id = ? AND "imdb_id" = ?`;
  return db.prepare(sql).run(imdbRating ?? null, rtScore ?? null, rtUrl ?? null, ratingsAt, id, imdbId ?? null).changes > 0;
}

export function deleteItem(db, id) {
  return db.prepare('DELETE FROM items WHERE id = ?').run(id).changes > 0;
}

/** Swaps the whole list in one transaction; nothing changes if any row fails. */
export function replaceAll(db, items) {
  return transaction(db, () => {
    const removed = Number(db.prepare('DELETE FROM items').run().changes);
    for (const item of items) insertItem(db, item);
    return { removed, loaded: items.length };
  });
}

export function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row ? row.value : null;
}

export function setMeta(db, key, value) {
  db.prepare(
    'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(key, String(value));
}
