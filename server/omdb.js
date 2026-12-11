// OMDb client: the IMDb rating, the Rotten Tomatoes critics score and the Rotten Tomatoes page
// address of a title, by its IMDb id (the address comes only with `tomatoes=true`).
// The API key travels as the `apikey` query parameter, so neither the key nor the request address
// ever appears in an error. See docs/superpowers/specs/2026-12-11-ratings-design.md.
import { cleanRtUrl } from './items.js';

const TIMEOUT_MS = 10_000;
const IMDB_ID = /^tt\d{1,12}$/;

export class OmdbError extends Error {
  /** @param {'not_configured'|'key_rejected'|'limit'|'not_found'|'unavailable'} code */
  constructor(code, message) {
    super(message);
    this.name = 'OmdbError';
    this.code = code;
  }
}

const keyRejected = () => new OmdbError('key_rejected', 'OMDb rejected the API key (check OMDB_API_KEY)');
const limitReached = () => new OmdbError('limit', "OMDb's daily request limit is reached");

/** A number from 0 to 10 with one decimal, from "8.7" (or 8.7); "N/A" and anything else → null. */
function imdbRating(value) {
  const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
  return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : null;
}

/** The Rotten Tomatoes entry of `Ratings` ("83%") as a whole number 0–100, or null. */
function rtScore(ratings) {
  if (!Array.isArray(ratings)) return null;
  const entry = ratings.find((r) => r !== null && typeof r === 'object' && r.Source === 'Rotten Tomatoes');
  const m = typeof entry?.Value === 'string' ? /^\s*(\d{1,3})\s*%\s*$/.exec(entry.Value) : null;
  const n = m ? Number(m[1]) : NaN;
  return n >= 0 && n <= 100 ? n : null;
}

/** OMDb's `Error` text → an OmdbError, or null when the text is not one OMDb is known to send. */
function knownError(text) {
  if (typeof text !== 'string') return null;
  if (/request limit/i.test(text)) return limitReached();
  if (/invalid api key|no api key/i.test(text)) return keyRejected();
  if (/incorrect imdb id/i.test(text)) return new OmdbError('not_found', 'OMDb does not know this IMDb id');
  return null;
}

/**
 * @param {{ apiKey?: string|null, fetch?: typeof globalThis.fetch, baseUrl?: string, timeoutMs?: number }} [options]
 *   timeoutMs: how long one request may take (10 s by default; a call may ask for less)
 */
export function createOmdb({
  apiKey, fetch = globalThis.fetch, baseUrl = 'https://www.omdbapi.com/', timeoutMs = TIMEOUT_MS,
} = {}) {
  return {
    /**
     * @param {string} imdbId e.g. "tt0133093"
     * @param {{ timeoutMs?: number }} [options]
     * @returns {Promise<{ imdbRating: number|null, rtScore: number|null, rtUrl: string|null }>} any may
     *   be null; rtUrl is `tomatoURL` when it is an https address on rottentomatoes.com (see cleanRtUrl)
     * @throws {OmdbError} not_configured, key_rejected, limit, not_found (also for an id that is
     *   not "tt" and digits, without asking), unavailable
     */
    async ratings(imdbId, { timeoutMs: limit = timeoutMs } = {}) {
      if (!apiKey) throw new OmdbError('not_configured', 'OMDb is not configured (OMDB_API_KEY is not set)');
      if (typeof imdbId !== 'string' || !IMDB_ID.test(imdbId)) {
        throw new OmdbError('not_found', 'Not an IMDb id OMDb could know');
      }
      const url = new URL(baseUrl);
      url.searchParams.set('i', imdbId);
      url.searchParams.set('tomatoes', 'true'); // adds tomatoURL; the rest of the answer is the same
      url.searchParams.set('apikey', apiKey);

      let res;
      let body;
      try {
        res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(limit) });
      } catch (err) {
        // Only the error's name is kept: a message or cause may carry the request URL, and with it the key.
        throw new OmdbError('unavailable', `OMDb could not be reached (${err?.name ?? 'Error'})`);
      }
      try {
        body = await res.json();
      } catch {
        body = undefined;
      }
      const error = body !== null && typeof body === 'object' ? knownError(body.Error) : null;
      // Both a wrong key and the used-up daily limit are HTTP 401; only the text tells them apart.
      if (res.status === 401) throw error?.code === 'limit' ? error : keyRejected();
      if (!res.ok) throw new OmdbError('unavailable', `OMDb answered with HTTP ${res.status}`);
      if (error) throw error;
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        throw new OmdbError('unavailable', 'OMDb sent an unreadable response');
      }
      // An answered "no": "Incorrect IMDb ID." for a malformed id, "Error getting data." for a
      // well-formed one OMDb does not have. Either way the title is not there to be had.
      if (body.Response === 'False') throw new OmdbError('not_found', 'OMDb has no such title');
      return {
        imdbRating: imdbRating(body.imdbRating),
        rtScore: rtScore(body.Ratings),
        rtUrl: cleanRtUrl(body.tomatoURL),
      };
    },
  };
}
