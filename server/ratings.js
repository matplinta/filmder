// The ratings pass: titles with an IMDb id whose ratings were never looked up, or last looked up
// more than 30 days ago, get their IMDb rating, Rotten Tomatoes score and Rotten Tomatoes page
// address from OMDb in the background. It runs after start-up, after an import and once a day (see index.js), with the
// rules of pass.js; see docs/superpowers/specs/2026-12-11-ratings-design.md, "When OMDb is asked".
import { cleanRatings } from './items.js';
import { listRatingsDue, setRatings, stillDueForRatings } from './db.js';
import { OmdbError } from './omdb.js';
import { createTitlePass } from './pass.js';

/** How long a lookup's answer stands before the title is due again. */
export const RATINGS_MAX_AGE_DAYS = 30;
const MAX_AGE_MS = RATINGS_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
/** OmdbError codes that end a pass at once: asking again for the next title cannot help. */
const FATAL_CODES = new Set(['not_configured', 'key_rejected', 'limit']);

/** An OmdbError's own message (never the key or a URL), otherwise only the error's name. */
function describeOmdbFailure(err) {
  if (err instanceof OmdbError) return err.message;
  return typeof err?.name === 'string' ? err.name : 'Error';
}

/**
 * @typedef {import('./pass.js').Summary} Summary for the ratings pass:
 *   filled: an answer stored (either value may be null); notFound: OMDb has no such title
 *   (nulls stored, with ratingsAt); stoppedBy: null|'not_configured'|'key_rejected'|'limit'|
 *   'failures'|'error'|'stop'
 */

function summaryLine(s, reason) {
  const parts = [`${s.filled} of ${s.total} ${s.total === 1 ? 'title' : 'titles'} updated`];
  if (s.notFound) parts.push(`${s.notFound} unknown to OMDb`);
  if (s.skipped) parts.push(`${s.skipped} changed meanwhile`);
  if (s.failed) parts.push(`${s.failed} failed`);
  const next = s.stoppedBy === 'limit' ? '; the next pass carries on' : '';
  return `Ratings from OMDb: ${parts.join(', ')}${reason ? `; stopped: ${reason}${next}` : ''}`;
}

/**
 * @param {{ db: import('node:sqlite').DatabaseSync,
 *           omdb: { ratings: ReturnType<import('./omdb.js').createOmdb>['ratings'] },
 *           log?: (line: string) => void, delayMs?: number, sleep?: (ms: number) => Promise<void>,
 *           now?: () => number }} deps
 *   log: one summary line per pass (none when there was nothing to do); never holds the key.
 *   sleep: waits `delayMs` between two titles; tests pass an instant one.
 *   now: the clock (ms), for which titles are due and the ratingsAt written.
 * @returns {{ request(): Promise<Summary|null>, stop(): void }} see createTitlePass
 */
export function createRatingsPass({ db, omdb, log = (line) => console.log(line), delayMs, sleep, now = Date.now }) {
  /** Titles asked before this are due; set when a pass starts (passes never overlap). */
  let cutoff = null;
  const write = (id, imdbId, values) => {
    const at = now();
    // A missing address is "asked, none" (null), so ratingsAt stands (see cleanRatings).
    return setRatings(db, id, {
      imdbId, ...cleanRatings({ imdbId, ...values, rtUrl: values.rtUrl ?? null, ratingsAt: new Date(at).toISOString() }, { now: at }),
    });
  };

  return createTitlePass({
    db,
    name: 'Ratings pass',
    log,
    delayMs,
    sleep,
    listDue() {
      cutoff = new Date(now() - MAX_AGE_MS).toISOString();
      return listRatingsDue(db, { before: cutoff });
    },
    stillDue: ({ id, imdbId }) => stillDueForRatings(db, { id, imdbId, before: cutoff }),
    lookup: ({ imdbId }) => omdb.ratings(imdbId),
    // An answer without an address stores null, so an address OMDb no longer gives does not linger.
    store: ({ id, imdbId }, answer) => write(id, imdbId, {
      imdbRating: answer?.imdbRating, rtScore: answer?.rtScore, rtUrl: answer?.rtUrl,
    }),
    // OMDb has no such title ("Incorrect IMDb ID.", "Error getting data."): nothing to show, and
    // not asked again for 30 days.
    storeNotFound: ({ id, imdbId }) => write(id, imdbId, { imdbRating: null, rtScore: null, rtUrl: null }),
    isNotFound: (err) => err instanceof OmdbError && err.code === 'not_found',
    isFatal: (err) => err instanceof OmdbError && FATAL_CODES.has(err.code),
    describeFailure: describeOmdbFailure,
    summaryLine,
    retryNote: 'the next pass tries again',
  });
}
