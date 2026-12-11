// Test helpers: an app over an in-memory database with a fake TMDB client.
import { openDb } from '../db.js';
import { loadConfig } from '../config.js';
import { createApp } from '../app.js';

export const KEY = 'test-key-app-7d21e4';

/** The cast every canned title has, unless `over` gives another. */
export const CAST_INFO = [
  { name: 'Actor One', character: 'The Hero', photoPath: '/actor-one.jpg' },
  { name: 'Actor Two', character: null, photoPath: null },
];

/**
 * Canned Metadata for a TMDB id; `over` replaces individual fields. A `cast` without a
 * `castInfo` gets a matching castInfo (names only), as the real client would give.
 */
export function metadataFor(tmdbId, mediaType, over = {}) {
  const movie = mediaType === 'movie';
  const castInfo = 'cast' in over && !('castInfo' in over)
    ? over.cast.map((name) => ({ name, character: null, photoPath: null }))
    : CAST_INFO;
  return {
    tmdbId,
    mediaType,
    imdbId: `tt${tmdbId}`,
    tvdbId: movie ? null : tmdbId + 1000,
    title: `Title ${tmdbId}`,
    originalTitle: `Original ${tmdbId}`,
    year: 2000,
    overviewEn: 'An overview.',
    overviewPl: 'Opis.',
    posterPath: `/poster-${tmdbId}.jpg`,
    genres: [18],
    runtimeMin: movie ? 120 : null,
    seasons: movie ? null : 2,
    rating: 7.5,
    directors: ['Some Director'],
    cast: ['Actor One', 'Actor Two'],
    castInfo,
    ...over,
  };
}

export const PROVIDERS = {
  link: 'https://www.themoviedb.org/movie/603/watch?locale=PL',
  stream: [{ name: 'Netflix', logoPath: '/netflix.jpg' }],
  rent: [],
  buy: [{ name: 'Apple TV', logoPath: null }],
};

/** A search Candidate as createTmdb().search returns it; `over` replaces individual fields. */
export function candidate(tmdbId, mediaType, title, over = {}) {
  return {
    tmdbId,
    mediaType,
    title,
    originalTitle: title,
    year: 2000,
    posterPath: `/poster-${tmdbId}.jpg`,
    overview: 'An overview.',
    popularity: 1,
    ...over,
  };
}

/**
 * A stand-in for createTmdb(): same three methods, records every call.
 * @param {{ metadata?: Record<string, Object>, providers?: Object|null, search?: Record<string, Object[]|Error> }} options
 *   metadata: field overrides keyed by "<mediaType>:<tmdbId>"
 *   search: candidates (or an error to throw, or a function returning either, called on every
 *           search) keyed by the exact query; any other query finds nothing
 */
export function fakeTmdb({ metadata = {}, providers = PROVIDERS, search = {} } = {}) {
  const calls = [];
  let failure = null;
  let inFlight = 0;
  let maxInFlight = 0;
  const check = () => {
    if (failure) throw failure;
  };
  return {
    calls,
    /** The most search requests that were waiting for an answer at the same time. */
    get maxInFlight() {
      return maxInFlight;
    },
    /** Every later call throws `error`; null makes it answer again. */
    fail(error) {
      failure = error;
    },
    async search(query, options) {
      calls.push(['search', query, options]);
      check();
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((resolve) => setImmediate(resolve)); // answer later, like a real request
        const entry = search[query];
        const answer = typeof entry === 'function' ? entry() : entry;
        if (answer instanceof Error) throw answer;
        return structuredClone(answer ?? []);
      } finally {
        inFlight -= 1;
      }
    },
    async details(tmdbId, mediaType) {
      calls.push(['details', tmdbId, mediaType]);
      check();
      return metadataFor(tmdbId, mediaType, metadata[`${mediaType}:${tmdbId}`]);
    },
    async providers(tmdbId, mediaType, region) {
      calls.push(['providers', tmdbId, mediaType, region]);
      check();
      return providers;
    },
  };
}

export const OMDB_KEY = 'test-omdb-key-app-2b8f';
export const RATINGS = { imdbRating: 8.7, rtScore: 83, rtUrl: 'https://www.rottentomatoes.com/m/matrix/' };

/**
 * A stand-in for createOmdb(): ratings() records every call and answers with `answer(imdbId)`:
 * a value, an Error to throw, or a promise (one that never settles stands for a hung request).
 * By default every title has RATINGS.
 */
export function fakeOmdb(answer = () => RATINGS) {
  const calls = [];
  return {
    calls,
    async ratings(imdbId, options) {
      calls.push([imdbId, options]);
      const value = await answer(imdbId);
      if (value instanceof Error) throw value;
      return structuredClone(value);
    },
  };
}

/**
 * Builds an app over ':memory:' with a fake TMDB.
 * `api(method, path, body)` sends `body` as JSON (a string is sent as it is)
 * and returns { status, headers, text, body } with the JSON body parsed.
 * Lines the app logs go to `logs`; a failed TMDB search is retried at once; every call the app
 * makes to `onImported` (after a successful import) is counted in `imported.count`.
 * `omdb` (e.g. fakeOmdb()) is handed to the app as it is; without it the app has no OMDb client.
 * OMDb counts as configured only when `env` also has OMDB_API_KEY. `now` replaces the app's clock.
 */
export function setup({ env = { TMDB_API_KEY: KEY }, onImported, omdb, ratingsTimeoutMs, now, ...fakeOptions } = {}) {
  const db = openDb(':memory:');
  const tmdb = fakeTmdb(fakeOptions);
  const config = loadConfig(env);
  const logs = [];
  const imported = { count: 0 };
  const app = createApp({
    db,
    tmdb,
    omdb,
    ratingsTimeoutMs,
    now,
    config,
    log: (line) => logs.push(line),
    retryDelayMs: 0,
    onImported: () => {
      imported.count += 1;
      onImported?.();
    },
  });

  async function api(method, path, body) {
    const init = { method };
    if (body !== undefined) {
      init.headers = { 'content-type': 'application/json' };
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await app.request(path, init);
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null };
  }

  return { app, db, tmdb, omdb, config, api, logs, imported };
}
