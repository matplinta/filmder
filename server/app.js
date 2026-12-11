// Hono app: the JSON API. Errors are always { error: <code>, message: <text> }.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  ValidationError, MEDIA_TYPES, MAX_NOTE, MAX_PREMISE, EXPORT_APP, EXPORT_FORMAT, INT_RANGES,
  cleanText, cleanRatings, normalizeTags, validateItem, validateExport, isIntInRange,
} from './items.js';
import {
  DuplicateError, listItems, getItem, findByTmdb, insertItem, updateItem, deleteItem, replaceAll,
} from './db.js';
import { TmdbError } from './tmdb.js';
import { OmdbError } from './omdb.js';
import { parseLines, rankCandidates, isConfident, MAX_QUERY_LENGTH } from './match.js';

/** The TMDB-derived part of an Item; rematch replaces exactly these. */
const METADATA_FIELDS = [
  'tmdbId', 'mediaType', 'imdbId', 'tvdbId', 'title', 'originalTitle', 'year', 'overviewEn',
  'overviewPl', 'posterPath', 'genres', 'runtimeMin', 'seasons', 'rating', 'directors', 'cast', 'castInfo',
];

/** TmdbError codes that are logged (one line each) when they reach the client. */
const LOGGED_TMDB_ERRORS = new Set(['key_rejected', 'unavailable']);

/** TmdbError code → [HTTP status, API error code]. */
const TMDB_ERRORS = {
  not_configured: [503, 'tmdb_not_configured'],
  key_rejected: [503, 'tmdb_key_rejected'],
  unavailable: [502, 'tmdb_unavailable'],
  not_found: [404, 'tmdb_not_found'],
};

const MIN_SEARCH_LENGTH = 2;
const MB = 1024 * 1024;
const BODY_LIMIT = 1 * MB;
const IMPORT_BODY_LIMIT = 32 * MB; // an export of thousands of titles is a few MB
const JSON_TYPE = /^application\/json\s*(?:;|$)/i;
const RESOLVE_CONCURRENCY = 4;
const RESOLVE_CANDIDATES = 5;
const RETRY_DELAY_MS = 500;
/** How long an add or re-match waits for OMDb's ratings before it goes on without them. */
const RATINGS_TIMEOUT_MS = 4000;
const NO_RATINGS = Object.freeze({ imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: null });
/**
 * After OMDb refuses (no key, key rejected, daily limit), adds and re-matches stop asking it for
 * an hour; after 3 failures or timeouts in a row, for 5 minutes. The ratings pass fills in what
 * they skipped.
 */
const REFUSED_PAUSE_MS = 60 * 60 * 1000;
const UNAVAILABLE_PAUSE_MS = 5 * 60 * 1000;
const MAX_UNAVAILABLE_IN_A_ROW = 3;
const REFUSALS = new Set(['not_configured', 'key_rejected', 'limit']);

class NotFoundError extends Error {
  constructor(message = 'That title is not on the list (it may have been deleted)') {
    super(message);
    this.name = 'NotFoundError';
  }
}

class UnsupportedMediaTypeError extends Error {
  constructor() {
    super('The request body must be sent as application/json');
    this.name = 'UnsupportedMediaTypeError';
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The request body as a JSON object; UnsupportedMediaTypeError unless it is declared as JSON
 * (a page on another origin can send text/plain without asking first), ValidationError otherwise.
 */
async function readBody(c) {
  if (!JSON_TYPE.test(c.req.header('content-type') ?? '')) throw new UnsupportedMediaTypeError();
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw new ValidationError('The request body must be JSON');
  }
  if (!isPlainObject(body)) throw new ValidationError('The request body must be a JSON object');
  return body;
}

/** `{ tmdbId, mediaType }` from a body, checked. */
function readTmdbRef(body) {
  const { tmdbId, mediaType } = body;
  if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
    throw new ValidationError('tmdbId must be a positive whole number');
  }
  if (!MEDIA_TYPES.includes(mediaType)) throw new ValidationError('mediaType must be "movie" or "tv"');
  return { tmdbId, mediaType };
}

/** Whichever of note, premise and tags the body has, type-checked and cleaned. */
function readUserFields(body) {
  const fields = {};
  for (const [name, max] of [['note', MAX_NOTE], ['premise', MAX_PREMISE]]) {
    const value = body[name];
    if (value === undefined) continue;
    if (value !== null && typeof value !== 'string') throw new ValidationError(`${name} must be text`);
    fields[name] = cleanText(value, max);
  }
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || !body.tags.every((t) => typeof t === 'string')) {
      throw new ValidationError('tags must be a list of text');
    }
    fields.tags = normalizeTags(body.tags);
  }
  return fields;
}

/** The `:id` route parameter as a number; NotFoundError when it is not a whole number. */
function idParam(c) {
  const raw = c.req.param('id');
  if (!/^[1-9]\d{0,14}$/.test(raw)) throw new NotFoundError();
  return Number(raw);
}

/**
 * `fn` over every element with at most `limit` running at once; results keep the input order.
 * The first failure rejects the whole run and no further work is started.
 */
async function mapLimit(list, limit, fn) {
  const results = new Array(list.length);
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < list.length) {
      const i = next++;
      try {
        results[i] = await fn(list[i]);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return results;
}

/** Local calendar date as YYYY-MM-DD (for file names). */
function localDate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * @param {{ db: import('node:sqlite').DatabaseSync, tmdb: ReturnType<import('./tmdb.js').createTmdb>,
 *           omdb?: { ratings: ReturnType<import('./omdb.js').createOmdb>['ratings'] } | null,
 *           config: ReturnType<import('./config.js').loadConfig>,
 *           log?: (line: string) => void, retryDelayMs?: number, ratingsTimeoutMs?: number,
 *           now?: () => number, onImported?: () => void }} deps
 *   omdb: the OMDb client; ratings are looked up on add and re-match only when it is given and
 *     config.omdbApiKey is set.
 *   log: where TMDB and OMDb failures are reported (stderr by default); messages never hold a key.
 *   retryDelayMs: the wait before a pasted line's failed search is tried again.
 *   ratingsTimeoutMs: how long an add or re-match waits for OMDb (4 s by default).
 *   now: the clock (ms), for ratingsAt and the pauses after OMDb refused or failed.
 *   onImported: called after an import replaced the list (to ask for the background passes, see
 *     backfill.js and ratings.js); not awaited, and a failure in it is logged, never sent to the client.
 */
export function createApp({
  db, tmdb, omdb = null, config, log = (line) => console.error(line), retryDelayMs = RETRY_DELAY_MS,
  ratingsTimeoutMs = RATINGS_TIMEOUT_MS, now = Date.now, onImported = () => {},
}) {
  const app = new Hono();

  // The list changes all the time and is shared by every device: no API answer may be cached.
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  const tooLarge = (c) => c.json({
    error: 'too_large',
    message: 'The request is too large (at most 1 MB, or 32 MB for an import)',
  }, 413);
  const limitBody = bodyLimit({ maxSize: BODY_LIMIT, onError: tooLarge });
  const limitImport = bodyLimit({ maxSize: IMPORT_BODY_LIMIT, onError: tooLarge });
  app.use('/api/*', (c, next) => (c.req.path === '/api/import' ? limitImport : limitBody)(c, next));

  function itemParam(c) {
    const item = getItem(db, idParam(c));
    if (!item) throw new NotFoundError();
    return item;
  }

  /** Fails early, without asking TMDB, when another entry already has this title. */
  function assertNotListed({ tmdbId, mediaType }, ownId = null) {
    const existing = findByTmdb(db, tmdbId, mediaType);
    if (existing && existing.id !== ownId) throw new DuplicateError(existing);
  }

  /**
   * TMDB metadata, cleaned like any stored item. A title TMDB cannot name counts as not found;
   * an answer that does not make a valid item is TMDB's fault (502), not the client's (400).
   */
  async function fetchMetadata({ tmdbId, mediaType }) {
    const details = await tmdb.details(tmdbId, mediaType);
    if (cleanText(details?.title) === null) throw new TmdbError('not_found', 'TMDB has no title for this id');
    let clean;
    try {
      clean = validateItem(details);
    } catch (err) {
      if (err instanceof ValidationError) throw new TmdbError('unavailable', `TMDB sent unusable details: ${err.message}`);
      throw err;
    }
    const metadata = Object.fromEntries(METADATA_FIELDS.map((f) => [f, clean[f]]));
    // An answer without a cast list (castInfo null) is stored as "fetched, nothing to show", so
    // the fill-in does not ask again; only the fill-in itself treats it as a failure.
    metadata.castInfo ??= [];
    return metadata;
  }

  /** Add-time lookups are skipped until this time (ms); see REFUSED_PAUSE_MS. */
  let omdbPausedUntil = 0;
  let omdbUnavailableInARow = 0;

  /**
   * Ratings looked up just now (`imdbRating`, `rtScore` and `rtUrl` may be null), cleaned. A missing
   * address is passed as null ("asked, none"), so ratingsAt stands (see cleanRatings).
   */
  function answered(imdbId, { imdbRating, rtScore, rtUrl } = {}) {
    const at = now();
    return cleanRatings({ imdbId, imdbRating, rtScore, rtUrl: rtUrl ?? null, ratingsAt: new Date(at).toISOString() }, { now: at });
  }

  /**
   * The IMDb rating, Rotten Tomatoes score and address for a title being added or re-matched: one OMDb
   * lookup of at most `ratingsTimeoutMs`. A title without an IMDb id has none (NO_RATINGS).
   * Null when there is no fresh answer: OMDb is not configured, paused, or the lookup failed (the
   * caller decides what stays; the ratings pass picks the title up later). Never throws; a failure
   * logs one line, without the key or a URL. A title OMDb does not have counts as answered.
   * @returns {Promise<{ imdbRating: number|null, rtScore: number|null, rtUrl: string|null,
   *   ratingsAt: string|null }|null>}
   */
  async function lookupRatings(imdbId, c) {
    if (!imdbId) return { ...NO_RATINGS };
    if (!omdb || !config.omdbApiKey || now() < omdbPausedUntil) return null;
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new OmdbError('unavailable', `OMDb did not answer within ${ratingsTimeoutMs / 1000} seconds`));
      }, ratingsTimeoutMs);
      timer.unref?.();
    });
    const asked = Promise.resolve().then(() => omdb.ratings(imdbId, { timeoutMs: ratingsTimeoutMs }));
    try {
      const answer = await Promise.race([asked, timeout]);
      omdbUnavailableInARow = 0;
      return answered(imdbId, answer ?? {});
    } catch (err) {
      if (err instanceof OmdbError && err.code === 'not_found') {
        omdbUnavailableInARow = 0;
        return answered(imdbId);
      }
      let pauseMs = 0;
      if (err instanceof OmdbError && REFUSALS.has(err.code)) {
        pauseMs = REFUSED_PAUSE_MS;
        omdbUnavailableInARow = 0;
      } else {
        omdbUnavailableInARow += 1;
        if (omdbUnavailableInARow >= MAX_UNAVAILABLE_IN_A_ROW) {
          pauseMs = UNAVAILABLE_PAUSE_MS;
          omdbUnavailableInARow = 0;
        }
      }
      if (pauseMs) omdbPausedUntil = now() + pauseMs;
      // Only an OmdbError's own message is safe: any other error may carry the request URL.
      const reason = err instanceof OmdbError ? err.message : (typeof err?.name === 'string' ? err.name : 'Error');
      const pause = pauseMs
        ? `; no OMDb lookups on add or re-match for ${pauseMs / 60_000} minutes (the ratings pass fills them in)`
        : '';
      log(`${c.req.method} ${c.req.path}: no ratings from OMDb for ${imdbId}: ${reason}${pause}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Titles ---

  app.get('/api/items', (c) => c.json({ items: listItems(db) }));

  app.post('/api/items', async (c) => {
    const body = await readBody(c);
    const ref = readTmdbRef(body);
    const user = readUserFields(body);
    assertNotListed(ref);
    const metadata = await fetchMetadata(ref);
    const ratings = (await lookupRatings(metadata.imdbId, c)) ?? NO_RATINGS;
    const item = insertItem(db, validateItem({ ...metadata, ...ratings, ...user }));
    return c.json({ item }, 201);
  });

  app.post('/api/items/custom', async (c) => {
    const body = await readBody(c);
    const user = readUserFields(body);
    if (body.year != null && !isIntInRange(body.year, 'year')) {
      const [min, max] = INT_RANGES.year;
      throw new ValidationError(`year must be a whole number from ${min} to ${max}, or left out`);
    }
    const item = insertItem(db, validateItem({
      title: body.title, mediaType: body.mediaType, year: body.year, tmdbId: null, ...user,
    }));
    return c.json({ item }, 201);
  });

  app.post('/api/items/restore', async (c) => {
    const body = await readBody(c);
    // Undo after a delete: the title gets its old id back when it can (see insertItem), so the
    // screens find it where it was.
    const item = insertItem(db, validateItem(body.item), { preferredId: body.item.id });
    return c.json({ item }, 201);
  });

  app.patch('/api/items/:id', async (c) => {
    const { id, watchedAt } = itemParam(c);
    const body = await readBody(c);
    const changes = readUserFields(body);
    if (body.watched !== undefined) {
      if (typeof body.watched !== 'boolean') throw new ValidationError('watched must be true or false');
      // Marking a watched title as watched again keeps the date it was first watched.
      changes.watchedAt = body.watched ? (watchedAt ?? new Date().toISOString()) : null;
    }
    if (Object.keys(changes).length === 0) {
      throw new ValidationError('Nothing to change: send watched, note, tags or premise');
    }
    const item = updateItem(db, id, changes);
    if (!item) throw new NotFoundError();
    return c.json({ item });
  });

  app.post('/api/items/:id/rematch', async (c) => {
    const { id } = itemParam(c);
    const ref = readTmdbRef(await readBody(c));
    assertNotListed(ref, id);
    const metadata = await fetchMetadata(ref);
    // Replaced by a fresh answer. Without one, the stored ratings stay if they belong to the same
    // IMDb title (read again: the lookup took time) and are cleared otherwise.
    let ratings = await lookupRatings(metadata.imdbId, c);
    if (ratings === null) {
      const current = getItem(db, id);
      ratings = current && current.imdbId === metadata.imdbId
        ? { imdbRating: current.imdbRating, rtScore: current.rtScore, rtUrl: current.rtUrl, ratingsAt: current.ratingsAt }
        : NO_RATINGS;
    }
    const item = updateItem(db, id, { ...metadata, ...ratings });
    if (!item) throw new NotFoundError();
    return c.json({ item });
  });

  app.delete('/api/items/:id', (c) => {
    if (!deleteItem(db, idParam(c))) throw new NotFoundError();
    return c.body(null, 204);
  });

  app.get('/api/items/:id/providers', async (c) => {
    const item = itemParam(c);
    const providers = item.tmdbId === null
      ? null
      : await tmdb.providers(item.tmdbId, item.mediaType, config.region);
    return c.json({ providers });
  });

  // --- TMDB search and batch resolve ---

  /** The id of the list entry that already has this TMDB title, or null. */
  const withExistingId = (candidate) => ({
    ...candidate,
    existingId: findByTmdb(db, candidate.tmdbId, candidate.mediaType)?.id ?? null,
  });

  app.get('/api/tmdb/search', async (c) => {
    const q = (c.req.query('q') ?? '').trim();
    if (q.length < MIN_SEARCH_LENGTH || q.length > MAX_QUERY_LENGTH) return c.json({ results: [] });
    const found = await tmdb.search(q, { type: 'multi' });
    return c.json({ results: found.map(withExistingId) });
  });

  /**
   * Search results for one pasted line. A title TMDB does not know, or a line too long to be a
   * title, finds nothing; a transient failure is tried once more before it fails the request.
   */
  async function searchLine(query) {
    if (query.length > MAX_QUERY_LENGTH) return [];
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await tmdb.search(query, { type: 'multi' });
      } catch (err) {
        if (err instanceof TmdbError && err.code === 'not_found') return [];
        if (attempt > 1 || !(err instanceof TmdbError && err.code === 'unavailable')) throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  app.post('/api/tmdb/resolve', async (c) => {
    const body = await readBody(c);
    if (typeof body.text !== 'string') throw new ValidationError('text must be the pasted list, as text');
    const { entries, truncated } = parseLines(body.text);
    // Multi search has no year filter: the year takes effect in the ranking.
    const results = await mapLimit(entries, RESOLVE_CONCURRENCY, async ({ line, query, year }) => {
      const ranked = rankCandidates(await searchLine(query), { query, year });
      return {
        line,
        query,
        year,
        candidates: ranked.slice(0, RESOLVE_CANDIDATES).map(withExistingId),
        confident: isConfident(ranked),
      };
    });
    return c.json({ results, truncated });
  });

  // --- Backup ---

  app.get('/api/export', (c) => {
    const now = new Date();
    c.header('Content-Disposition', `attachment; filename="filmder-${localDate(now)}.json"`);
    return c.json({ app: EXPORT_APP, format: EXPORT_FORMAT, exportedAt: now.toISOString(), items: listItems(db) });
  });

  // The body limit here is IMPORT_BODY_LIMIT (see the middleware above), not BODY_LIMIT.
  app.post('/api/import', async (c) => {
    const items = validateExport(await readBody(c)); // every row is checked before the list is touched
    const result = replaceAll(db, items);
    try {
      onImported(); // rows from an older backup have no castInfo or ratings yet
    } catch (err) {
      console.error('After the import, the background passes could not be started:', err);
    }
    return c.json(result);
  });

  // --- Settings for the client ---

  app.get('/api/config', (c) => c.json({
    radarrUrl: config.radarrUrl,
    sonarrUrl: config.sonarrUrl,
    region: config.region,
    version: config.version,
    build: config.build ?? null, // { commit, builtAt } in a packaged app, null in development
    // The key is set; whether TMDB accepts it shows only when it is used (tmdb_key_rejected).
    tmdbConfigured: Boolean(config.tmdbApiKey),
    // The OMDb key is set: ratings are looked up (never the key itself).
    omdbConfigured: Boolean(config.omdbApiKey),
  }));

  // --- Errors ---

  app.notFound((c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return c.json({ error: 'not_found', message: 'There is no such API endpoint' }, 404);
    }
    return c.text('Not found', 404);
  });

  app.onError((err, c) => {
    if (err instanceof ValidationError) return c.json({ error: 'invalid', message: err.message }, 400);
    if (err instanceof UnsupportedMediaTypeError) {
      return c.json({ error: 'unsupported_media_type', message: err.message }, 415);
    }
    if (err instanceof NotFoundError) return c.json({ error: 'not_found', message: err.message }, 404);
    if (err instanceof DuplicateError) {
      return c.json({ error: 'duplicate', message: err.message, item: err.existing }, 409);
    }
    if (err instanceof TmdbError && TMDB_ERRORS[err.code]) {
      const [status, error] = TMDB_ERRORS[err.code];
      if (LOGGED_TMDB_ERRORS.has(err.code)) log(`${c.req.method} ${c.req.path}: ${err.message}`);
      return c.json({ error, message: err.message }, status);
    }
    console.error(`${c.req.method} ${c.req.path} failed:`, err);
    return c.json({ error: 'internal', message: 'Something went wrong on the server' }, 500);
  });

  return app;
}
