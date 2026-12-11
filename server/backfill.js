// The cast fill-in: titles stored before the cast had roles and photos (castInfo null) get them
// from TMDB in the background, once. A bounded exception to "TMDB is called only when a title is
// added, re-matched, searched for, or looked up for streaming"; see
// docs/superpowers/specs/2026-12-11-cast-portraits-design.md, "Filling in existing titles".
import { cleanCastInfo, cleanText } from './items.js';
import { listMissingCast, setCastInfo, stillMissingCast } from './db.js';
import { TmdbError } from './tmdb.js';
import { createTitlePass } from './pass.js';

/** TmdbError codes that end a pass at once: asking again for the next title cannot help. */
const FATAL_CODES = new Set(['not_configured', 'key_rejected']);

/**
 * A TMDB failure as text fit for the log: a TmdbError's own message (it never holds the key or a
 * URL), otherwise only the error's name, since a message or cause may carry the request URL.
 */
function describeTmdbFailure(err) {
  if (err instanceof TmdbError) return err.message;
  return typeof err?.name === 'string' ? err.name : 'Error';
}

/**
 * @typedef {import('./pass.js').Summary} Summary for the cast fill-in:
 *   notFound: TMDB no longer has the title: castInfo [] stored, names kept;
 *   stoppedBy: null|'not_configured'|'key_rejected'|'failures'|'error'|'stop'
 */

function summaryLine(s, reason) {
  const parts = [`${s.filled} of ${s.total} ${s.total === 1 ? 'title' : 'titles'} filled in`];
  if (s.notFound) parts.push(`${s.notFound} not on TMDB any more`);
  if (s.skipped) parts.push(`${s.skipped} changed meanwhile`);
  if (s.failed) parts.push(`${s.failed} failed`);
  return `Cast fill-in: ${parts.join(', ')}${reason ? `; stopped: ${reason}` : ''}`;
}

/**
 * The cast fill-in, with the rules of pass.js (one title at a time, 250 ms apart, …).
 * @param {{ db: import('node:sqlite').DatabaseSync,
 *           tmdb: { details: ReturnType<import('./tmdb.js').createTmdb>['details'] },
 *           log?: (line: string) => void, delayMs?: number, sleep?: (ms: number) => Promise<void> }} deps
 *   log: one summary line per pass (none when there was nothing to do); never holds the key.
 *   sleep: waits `delayMs` between two titles; tests pass an instant one.
 * @returns {{ request(): Promise<Summary|null>, stop(): void }} see createTitlePass
 */
export function createCastBackfill({ db, tmdb, log = (line) => console.log(line), delayMs, sleep }) {
  return createTitlePass({
    db,
    name: 'Cast fill-in',
    log,
    delayMs,
    sleep,
    listDue: () => listMissingCast(db),
    stillDue: ({ id, tmdbId, mediaType }) => stillMissingCast(db, { id, tmdbId, mediaType }),
    async lookup({ tmdbId, mediaType }) {
      const details = await tmdb.details(tmdbId, mediaType);
      // An answer without a title or a cast list says nothing about the cast: storing it as
      // empty would lose the names for good, so it is a failure and the title is left alone.
      const castInfo = cleanCastInfo(details?.castInfo);
      if (cleanText(details?.title) === null) throw new TmdbError('unavailable', 'TMDB sent no title');
      if (castInfo === null) throw new TmdbError('unavailable', 'TMDB sent no cast list');
      return castInfo;
    },
    store: ({ id, tmdbId, mediaType }, castInfo) => setCastInfo(db, id, {
      tmdbId, mediaType, cast: castInfo.map((m) => m.name), castInfo,
    }),
    // Fetched, nothing to show; the names already stored stay.
    storeNotFound: ({ id, tmdbId, mediaType }) => setCastInfo(db, id, { tmdbId, mediaType, castInfo: [] }),
    isNotFound: (err) => err instanceof TmdbError && err.code === 'not_found',
    isFatal: (err) => err instanceof TmdbError && FATAL_CODES.has(err.code),
    describeFailure: describeTmdbFailure,
    summaryLine,
    retryNote: 'the next start tries again',
  });
}
