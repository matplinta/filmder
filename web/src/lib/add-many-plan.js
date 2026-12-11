// Add many: the review table's rows and what adding them came to. Pure functions over the
// answer of POST /api/tmdb/resolve and a view of the list (listIndex in add-one.js); the screen
// keeps the rows in its state and replaces them with what these functions return.
// Plain JS, so node --test can load it.
import { listedId, candidateKey } from './add-one.js';

/** @typedef {import('./add-one.js').ListView} ListView */
/**
 * @typedef {Object} Candidate
 * @property {number} tmdbId
 * @property {'movie'|'tv'} mediaType
 * @property {string} title
 * @property {number|null} existingId   as the server sent it (see listedId in add-one.js)
 */
/**
 * @typedef {Object} Row
 * @property {number} key            the line's position in the answer; unique and stable
 * @property {string} line           the pasted line, as the server read it
 * @property {string} query
 * @property {number|null} year
 * @property {Candidate[]} candidates best first
 * @property {boolean} confident     false: flagged for a look, listed first
 * @property {number} choice         index into candidates; -1 when there are none
 * @property {boolean} skip
 */
/**
 * new: can be added; listed: already on the list; none: no match; repeat: an earlier line in the
 * table (`of`) adds the same title.
 * @typedef {{ status: 'new'|'listed'|'none'|'repeat', of: string|null }} RowState
 */
/** @typedef {'added'|'duplicate'|'failed'} Outcome */

/**
 * The chosen candidate, or null when the line found nothing.
 * @param {Row} row
 * @returns {Candidate|null}
 */
export function chosen(row) {
  return row.candidates[row.choice] ?? null;
}

/** The row's status on its own, without looking at the other lines. */
function ownStatus(row, view) {
  const pick = chosen(row);
  if (!pick) return 'none';
  return listedId(pick, view) === null ? 'new' : 'listed';
}

/** Whether a line's own status means it is always skipped. */
const alwaysSkipped = (row, view) => ownStatus(row, view) !== 'new';

/**
 * Every line's status, by key. Going down the table, the first line not skipped that adds a
 * title claims it; a later line with the same title is a repeat of it.
 * @param {Row[]} rows
 * @param {ListView} view
 * @returns {Map<number, RowState>}
 */
export function rowStatuses(rows, view) {
  const claimed = new Map();
  const states = new Map();
  for (const row of rows) {
    const status = ownStatus(row, view);
    if (status !== 'new') {
      states.set(row.key, { status, of: null });
      continue;
    }
    const key = candidateKey(chosen(row));
    if (claimed.has(key)) {
      states.set(row.key, { status: 'repeat', of: claimed.get(key) });
      continue;
    }
    if (!row.skip) claimed.set(key, row.line);
    states.set(row.key, { status: 'new', of: null });
  }
  return states;
}

/**
 * Every candidate of a resolve answer (for needsRefresh in add-one.js).
 * @param {Array<{ candidates?: Candidate[] }>|undefined} results
 * @returns {Candidate[]}
 */
export function answerCandidates(results) {
  return (results ?? []).flatMap((r) => (Array.isArray(r?.candidates) ? r.candidates : []));
}

/** Uncertain matches first (they need a look), then lines with no match, then the rest. */
function group(row) {
  if (row.confident) return 2;
  return row.candidates.length > 0 ? 0 : 1;
}

/** A copy of `list` with the element at `at` replaced. */
function replaceAt(list, at, value) {
  const copy = list.slice();
  copy[at] = value;
  return copy;
}

/**
 * The review rows for a resolve answer: the best candidate chosen, lines with no match or whose
 * match is already on the list skipped, uncertain lines first (pasted order within each group).
 * @param {Array<{ line: string, query: string, year: number|null, candidates?: Candidate[], confident?: boolean }>|undefined} results
 * @param {ListView} view
 * @returns {Row[]}
 */
export function buildRows(results, view) {
  const rows = (results ?? []).map((r, key) => {
    const candidates = Array.isArray(r.candidates) ? r.candidates : [];
    /** @type {Row} */
    const row = {
      key,
      line: String(r.line ?? ''),
      query: String(r.query ?? ''),
      year: r.year ?? null,
      candidates,
      confident: r.confident === true && candidates.length > 0,
      choice: candidates.length > 0 ? 0 : -1,
      skip: false,
    };
    row.skip = alwaysSkipped(row, view);
    return row;
  });
  return rows.sort((a, b) => group(a) - group(b) || a.key - b.key);
}

/**
 * The rows with another candidate chosen for one line. Choosing a title already on the list
 * skips the line; choosing one that is not un-skips it.
 * @param {Row[]} rows
 * @param {number} key
 * @param {number} choice
 * @param {ListView} view
 * @returns {Row[]}  the same array when nothing changes
 */
export function choose(rows, key, choice, view) {
  const at = rows.findIndex((r) => r.key === key);
  if (at === -1 || !Number.isInteger(choice) || !rows[at].candidates[choice]) return rows;
  const row = { ...rows[at], choice };
  row.skip = alwaysSkipped(row, view);
  return replaceAt(rows, at, row);
}

/**
 * The rows with one line skipped or not.
 * @param {Row[]} rows
 * @param {number} key
 * @param {boolean} skip
 * @returns {Row[]}
 */
export function setSkip(rows, key, skip) {
  const at = rows.findIndex((r) => r.key === key);
  if (at === -1) return rows;
  return replaceAt(rows, at, { ...rows[at], skip: Boolean(skip) });
}

/**
 * The lines "Add N titles" will add, in table order: not skipped, with a chosen match that is
 * not on the list and not a repeat of an earlier line.
 * @param {Row[]} rows
 * @param {ListView} view
 * @returns {Row[]}
 */
export function rowsToAdd(rows, view) {
  const states = rowStatuses(rows, view);
  return rows.filter((r) => !r.skip && states.get(r.key).status === 'new');
}

/**
 * What a run came to. Lines not in the queue count as skipped, and so does a title the server
 * already had (409 duplicate), except lines TMDB found nothing for (noMatch): those most need a
 * spelling fix, so they go back in the box. The text to retry holds the failed lines, then those
 * the run did not reach (stopped), then the no-match lines, then `overflow` (lines past the
 * lookup limit). `refreshed` says whether the list could be refreshed afterwards.
 * @param {{ rows: Row[], queue: Row[], outcomes: Map<number, Outcome>, overflow?: string[], refreshed?: boolean }} run
 * @returns {{ added: number, skipped: number, noMatch: number, failed: number, notAdded: number, retryText: string, refreshed: boolean }}
 */
export function summarize({ rows, queue, outcomes, overflow = [], refreshed = true }) {
  let added = 0;
  let duplicates = 0;
  const failedLines = [];
  const notReached = [];
  for (const row of queue) {
    const outcome = outcomes.get(row.key);
    if (outcome === 'added') added++;
    else if (outcome === 'duplicate') duplicates++;
    else if (outcome === 'failed') failedLines.push(row.line);
    else notReached.push(row.line);
  }
  const queued = new Set(queue.map((row) => row.key));
  const noMatch = rows.filter((row) => !queued.has(row.key) && row.candidates.length === 0).map((row) => row.line);
  return {
    added,
    skipped: rows.length - queue.length - noMatch.length + duplicates,
    noMatch: noMatch.length,
    failed: failedLines.length,
    notAdded: notReached.length,
    retryText: [...failedLines, ...notReached, ...noMatch, ...overflow].join('\n'),
    refreshed,
  };
}

/**
 * The notice shown when the screen was left during a run (its summary will not be seen): how
 * many were added, how many failed, that the lines not added wait in Add many (its draft), and
 * whether the list is out of date.
 * @param {ReturnType<typeof summarize>} summary
 * @param {(key: string, params?: Record<string, number>) => string} t
 * @returns {string}
 */
export function leaveNotice(summary, t) {
  const parts = [t(summary.notAdded > 0 ? 'add.many.leftStopped' : 'add.many.leftDone', { n: summary.added })];
  if (summary.failed > 0) parts.push(t('add.many.leftFailed', { n: summary.failed }));
  if (summary.retryText !== '') parts.push(t('add.many.leftWaiting'));
  if (!summary.refreshed) parts.push(t('add.many.refreshFailed'));
  return parts.join(' ');
}

/**
 * The pasted lines after the last one the server looked up (for a paste cut at the limit), so
 * they can be kept for another go. Matches the answer's lines in order against the trimmed
 * pasted lines; when one cannot be found, nothing is returned rather than a guess.
 * @param {string} text  what was pasted
 * @param {Array<{ line: string }>} results  the resolve answer's results
 * @returns {string[]}  trimmed, non-empty lines
 */
export function overflowLines(text, results) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
  let at = 0;
  for (const { line } of results ?? []) {
    while (at < lines.length && lines[at] !== line) at++;
    if (at === lines.length) return [];
    at++;
  }
  return lines.slice(at);
}
