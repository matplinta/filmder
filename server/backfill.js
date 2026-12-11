// The cast fill-in: titles stored before the cast had roles and photos (castInfo null) get them
// from TMDB in the background, once. A bounded exception to "TMDB is called only when a title is
// added, re-matched, searched for, or looked up for streaming"; see
// docs/superpowers/specs/2026-12-11-cast-portraits-design.md, "Filling in existing titles".
import { cleanCastInfo, cleanText } from './items.js';
import { listMissingCast, setCastInfo, stillMissingCast } from './db.js';
import { TmdbError } from './tmdb.js';

const DELAY_MS = 250;
const MAX_FAILURES_IN_A_ROW = 3;
/** TmdbError codes that end a pass at once: asking again for the next title cannot help. */
const FATAL_CODES = new Set(['not_configured', 'key_rejected']);

/** The pause between two titles; the timer never keeps the process alive. */
const pause = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms).unref();
});

/**
 * A TMDB failure as text fit for the log: a TmdbError's own message (it never holds the key or a
 * URL), otherwise only the error's name, since a message or cause may carry the request URL.
 */
function describeTmdbFailure(err) {
  if (err instanceof TmdbError) return err.message;
  return typeof err?.name === 'string' ? err.name : 'Error';
}

/**
 * @typedef {Object} Summary
 * @property {number} total     titles that needed a cast when the pass started
 * @property {number} filled    written from TMDB's answer
 * @property {number} notFound  TMDB no longer has the title: castInfo [] stored, names kept
 * @property {number} skipped   deleted, re-matched or filled in by someone else meanwhile
 * @property {number} failed    TMDB could not be asked or sent an unusable answer
 * @property {null|'not_configured'|'key_rejected'|'failures'|'error'|'stop'} stoppedBy
 *   why the pass ended early: TMDB refused, 3 failures in a row, the database failed, or stop()
 *   (or the database was closed)
 */

function summaryLine(s, reason) {
  const parts = [`${s.filled} of ${s.total} ${s.total === 1 ? 'title' : 'titles'} filled in`];
  if (s.notFound) parts.push(`${s.notFound} not on TMDB any more`);
  if (s.skipped) parts.push(`${s.skipped} changed meanwhile`);
  if (s.failed) parts.push(`${s.failed} failed`);
  return `Cast fill-in: ${parts.join(', ')}${reason ? `; stopped: ${reason}` : ''}`;
}

/**
 * @param {{ db: import('node:sqlite').DatabaseSync,
 *           tmdb: { details: ReturnType<import('./tmdb.js').createTmdb>['details'] },
 *           log?: (line: string) => void, delayMs?: number, sleep?: (ms: number) => Promise<void> }} deps
 *   log: one summary line per pass (none when there was nothing to do); never holds the key.
 *   sleep: waits `delayMs` between two titles; tests pass an instant one.
 * @returns {{ request(): Promise<Summary|null>, stop(): void }}
 *   request: runs a pass, or, during one, one more pass after it (requests made during the same
 *     pass share it); resolves with that pass's summary, or null if stop() came first. Never rejects.
 *   stop: no further TMDB request or write (call it before closing the database).
 */
export function createCastBackfill({ db, tmdb, log = (line) => console.log(line), delayMs = DELAY_MS, sleep = pause }) {
  let stopped = false;
  let running = false;
  /** The pass asked for during the running one, as { promise, resolve }. */
  let next = null;

  const halted = () => stopped || db.isOpen === false;

  /** @returns {Promise<Summary>} */
  async function pass() {
    const summary = { total: 0, filled: 0, notFound: 0, skipped: 0, failed: 0, stoppedBy: null };
    let reason = null;
    // Start after the current request or start-up work is done: the pass never delays them.
    await new Promise((resolve) => setImmediate(resolve));
    try {
      if (halted()) {
        summary.stoppedBy = 'stop';
        return summary;
      }
      const todo = listMissingCast(db);
      summary.total = todo.length;
      let failuresInARow = 0;
      let pauseOwed = false; // a pause is due before the next TMDB request
      for (const { id, tmdbId, mediaType } of todo) {
        if (pauseOwed) {
          await sleep(delayMs);
          pauseOwed = false;
        }
        if (halted()) {
          summary.stoppedBy = 'stop';
          break;
        }
        // Deleted, re-matched, filled in or replaced by an import since the pass began: not asked for.
        if (!stillMissingCast(db, { id, tmdbId, mediaType })) {
          summary.skipped += 1;
          continue;
        }
        pauseOwed = true;
        let castInfo;
        let failure = null;
        try {
          const details = await tmdb.details(tmdbId, mediaType);
          // An answer without a title or a cast list says nothing about the cast: storing it as
          // empty would lose the names for good, so it is a failure and the title is left alone.
          castInfo = cleanCastInfo(details?.castInfo);
          if (cleanText(details?.title) === null) failure = new TmdbError('unavailable', 'TMDB sent no title');
          else if (castInfo === null) failure = new TmdbError('unavailable', 'TMDB sent no cast list');
        } catch (err) {
          failure = err;
        }
        if (halted()) {
          summary.stoppedBy = 'stop';
          break;
        }
        if (failure instanceof TmdbError && failure.code === 'not_found') {
          failuresInARow = 0;
          // Fetched, nothing to show; the names already stored stay.
          if (setCastInfo(db, id, { tmdbId, mediaType, castInfo: [] })) summary.notFound += 1;
          else summary.skipped += 1;
          continue;
        }
        if (failure instanceof TmdbError && FATAL_CODES.has(failure.code)) {
          summary.stoppedBy = failure.code;
          reason = failure.message;
          break;
        }
        if (failure) {
          summary.failed += 1;
          failuresInARow += 1;
          if (failuresInARow === MAX_FAILURES_IN_A_ROW) {
            summary.stoppedBy = 'failures';
            reason = `${MAX_FAILURES_IN_A_ROW} failures in a row, the last: ${describeTmdbFailure(failure)}; `
              + 'the next start tries again';
            break;
          }
          continue;
        }
        failuresInARow = 0;
        const written = setCastInfo(db, id, { tmdbId, mediaType, cast: castInfo.map((m) => m.name), castInfo });
        if (written) summary.filled += 1;
        else summary.skipped += 1;
      }
    } catch (err) {
      // Only the database throws here; its messages hold nothing from TMDB.
      if (halted()) {
        summary.stoppedBy = 'stop';
      } else {
        summary.stoppedBy = 'error';
        reason = `the database failed (${err?.message ?? err})`;
      }
    }
    const nothingToSay = summary.stoppedBy === 'stop' || (summary.total === 0 && summary.stoppedBy === null);
    if (!nothingToSay) log(summaryLine(summary, reason));
    return summary;
  }

  /** Runs passes until none is queued; hands each its summary. */
  async function loop(resolve) {
    let done = resolve;
    try {
      for (;;) {
        done(await pass());
        const queued = next;
        next = null;
        if (!queued) break;
        if (stopped) {
          queued.resolve(null);
          break;
        }
        done = queued.resolve;
      }
    } catch (err) {
      // pass() handles its own failures; this is a last guard so nothing escapes.
      log(`Cast fill-in failed: ${err?.message ?? err}`);
      done(null);
      next?.resolve(null);
      next = null;
    } finally {
      running = false;
    }
  }

  return {
    request() {
      if (stopped) return Promise.resolve(null);
      if (running) {
        next ??= Promise.withResolvers();
        return next.promise;
      }
      running = true;
      const { promise, resolve } = Promise.withResolvers();
      loop(resolve);
      return promise;
    },
    stop() {
      stopped = true;
    },
  };
}
