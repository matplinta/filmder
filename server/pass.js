// A background pass over titles, one at a time: the mechanics shared by the cast fill-in
// (backfill.js) and the ratings pass (ratings.js). Each supplies which titles are due, how to ask
// for one and how to store the answer; the rules below are the same for both:
// - one title at a time, `delayMs` apart (no pause before the first request or after a skipped
//   title); a title is checked just before it is asked for, so one deleted, changed or filled in
//   since the pass began is skipped without asking;
// - each due title is asked for at most once per pass (the list is taken when the pass starts);
// - "not found" stores the empty answer; a fatal error (no key, key rejected, …) stops the pass at
//   once; 3 failures in a row stop it;
// - one pass at a time: a request during a pass runs exactly one more afterwards;
// - one summary line per pass that did anything; stop() ends everything before the database closes;
// - nothing ever escapes: request() never rejects, timers never keep the process alive.

const DELAY_MS = 250;
const MAX_FAILURES_IN_A_ROW = 3;

/** The pause between two titles; the timer never keeps the process alive. */
export const pause = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms).unref();
});

/**
 * @typedef {Object} Summary
 * @property {number} total     titles that were due when the pass started
 * @property {number} filled    written from an answer
 * @property {number} notFound  the service does not know the title: its empty answer stored
 * @property {number} skipped   deleted, changed or filled in by someone else meanwhile
 * @property {number} failed    the service could not be asked or sent an unusable answer
 * @property {null|string} stoppedBy  why the pass ended early: a fatal error's code, 'failures'
 *   (3 in a row), 'error' (the database failed) or 'stop' (stop(), or the database was closed)
 */

/**
 * @template Entry, Answer
 * @param {{
 *   db: import('node:sqlite').DatabaseSync,
 *   name: string,
 *   log: (line: string) => void,
 *   delayMs?: number,
 *   sleep?: (ms: number) => Promise<void>,
 *   listDue: () => Entry[],
 *   stillDue: (entry: Entry) => boolean,
 *   lookup: (entry: Entry) => Promise<Answer>,
 *   store: (entry: Entry, answer: Answer) => boolean,
 *   storeNotFound: (entry: Entry) => boolean,
 *   isNotFound: (err: unknown) => boolean,
 *   isFatal: (err: unknown) => boolean,
 *   describeFailure: (err: unknown) => string,
 *   summaryLine: (summary: Summary, reason: string|null) => string,
 *   retryNote: string,
 * }} options
 *   name: for the last-resort log line ("<name> failed: …").
 *   listDue: the titles due, read when a pass starts. stillDue: checked just before asking.
 *   lookup: asks the service; throws when it cannot answer. store / storeNotFound: write the
 *     answer (or the empty one); false when the title changed meanwhile (counted as skipped).
 *   isFatal: errors that end the pass at once (stoppedBy is the error's code, the reason its message).
 *   describeFailure: an error as text fit for the log; never the key or a URL.
 *   retryNote: what happens after 3 failures in a row, e.g. "the next start tries again".
 * @returns {{ request(): Promise<Summary|null>, stop(): void }}
 *   request: runs a pass, or, during one, one more pass after it (requests made during the same
 *     pass share it); resolves with that pass's summary, or null if stop() came first. Never rejects.
 *   stop: no further request to the service or write (call it before closing the database).
 */
export function createTitlePass({
  db, name, log, delayMs = DELAY_MS, sleep = pause,
  listDue, stillDue, lookup, store, storeNotFound, isNotFound, isFatal, describeFailure, summaryLine, retryNote,
}) {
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
      const todo = listDue();
      summary.total = todo.length;
      let failuresInARow = 0;
      let pauseOwed = false; // a pause is due before the next request
      for (const entry of todo) {
        if (pauseOwed) {
          await sleep(delayMs);
          pauseOwed = false;
        }
        if (halted()) {
          summary.stoppedBy = 'stop';
          break;
        }
        // Deleted, changed, filled in or replaced by an import since the pass began: not asked for.
        if (!stillDue(entry)) {
          summary.skipped += 1;
          continue;
        }
        pauseOwed = true;
        let answer;
        let failure = null;
        try {
          answer = await lookup(entry);
        } catch (err) {
          failure = err ?? new Error('failed');
        }
        if (halted()) {
          summary.stoppedBy = 'stop';
          break;
        }
        if (failure && isNotFound(failure)) {
          failuresInARow = 0;
          if (storeNotFound(entry)) summary.notFound += 1;
          else summary.skipped += 1;
          continue;
        }
        if (failure && isFatal(failure)) {
          summary.stoppedBy = failure.code;
          reason = failure.message;
          break;
        }
        if (failure) {
          summary.failed += 1;
          failuresInARow += 1;
          if (failuresInARow === MAX_FAILURES_IN_A_ROW) {
            summary.stoppedBy = 'failures';
            reason = `${MAX_FAILURES_IN_A_ROW} failures in a row, the last: ${describeFailure(failure)}; ${retryNote}`;
            break;
          }
          continue;
        }
        failuresInARow = 0;
        if (store(entry, answer)) summary.filled += 1;
        else summary.skipped += 1;
      }
    } catch (err) {
      // Only the database throws here; its messages hold nothing from the service.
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
      log(`${name} failed: ${err?.message ?? err}`);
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
