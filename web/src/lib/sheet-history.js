// Browser-history entries for open sheets, so the browser's Back button (or a phone's back
// gesture) closes the sheet on top instead of leaving the screen. Sheet.svelte uses it for every
// sheet with closeOnBack; ui.svelte.js waits for it (historySettled) before it moves through
// history itself. A plain module: `history` and the source of popstate events are passed in, so
// node --test can drive it with a stand-in (web/test/sheet-history.test.js).
//
// The model:
// - Each open sheet that takes Back owns one entry, pushed on top of the page's entry (the
//   "base") when it opens: { filmderSheet: { page, id, depth } }. `page` is a token drawn once per
//   page load, `id` a number counting up within it (so of two of our entries, the one with the
//   higher id is higher in history), and `depth` the sheet's place in the pile, 1 for the bottom
//   one. Sheet entries always sit in one unbroken run above their base, so an entry of depth d is
//   d steps above its base.
// - An entry is "live" while the sheet that pushed it is open. Any other sheet entry (one from an
//   earlier page load, i.e. a reload with a sheet open, or one of a sheet closed since and reached
//   with Forward or left under a new address) belongs to no sheet: it is never counted as an open
//   sheet's entry. When the page finds itself on one (at start-up or after Back or Forward), it
//   steps over it: down to the base, or, for one above the sheets still open (Forward after
//   closing one with Back), down to the top open sheet's entry.
// - A sheet closed by other means than Back (its button, Escape, the backdrop, the app) gives its
//   entry back: at the end of the current task one history.go(-n) goes down to the deepest
//   sheet still open, whichever order the sheets closed in. Sheets close top first (the one on top
//   before any below it): an entry cannot be taken out of the middle of history.
// - Back or Forward onto a live entry closes the sheets above it; onto a plain entry (the base,
//   another screen) it closes every sheet. They are taken off the pile before any is told, since
//   one that cannot be dismissed takes a new entry straight away.
// - Our own traversals (go(-n)) are asynchronous. While one is under way it is "pending" with the
//   entry it is aiming for, and new sheets wait before pushing their entries. It is settled when
//   a popstate arrives on that entry: events on the way (or several traversals reported as one
//   event, as some browsers do) need no counting. If it never arrives (a lost or out-of-range
//   traversal), a time-out settles it from wherever history is: the page is never left waiting,
//   so later Back presses are not swallowed. A traversal that did not move at all is not tried
//   again; the entry it started from simply stops counting as a sheet's.

/** How long our own step through history may take before the page stops waiting for it. */
export const FALLBACK_MS = 1500;
/** No sheet pile is this deep: a leftover entry claiming more is not stepped over. */
const MAX_DEPTH = 20;

const newToken = () => `${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}`;

/**
 * @typedef {Object} SheetEntry  one open sheet's claim on a history entry
 * @property {number} id         0 until pushed
 * @property {number} depth      0 until pushed
 * @property {boolean} pushed
 * @property {() => void} onBack called when Back (or Forward) has taken the entry away
 */

/**
 * @param {{ history: Pick<History, 'state'|'length'|'pushState'|'replaceState'|'go'>,
 *   events: Pick<EventTarget, 'addEventListener'>, token?: string, fallbackMs?: number }} options
 */
export function createSheetHistory({ history, events, token = newToken(), fallbackMs = FALLBACK_MS }) {
  /** @type {SheetEntry[]} sheets that own (or wait to own) an entry, bottom first */
  const stack = [];
  let nextId = 1;
  /** A sheet gave its entry back in this task; stepBack() is queued. */
  let stepQueued = false;
  /** Our traversal under way: the entry it aims for (id 0 = a plain entry, the base). */
  let pending = /** @type {{ id: number, depth: number, from: string, timer: any }|null} */ (null);
  let waiters = /** @type {(() => void)[]} */ ([]);

  /** The sheet mark of a history state, or null for a plain entry. */
  function read(state) {
    const mark = state?.filmderSheet;
    if (typeof mark === 'number') {
      // The format of versions before page tokens: always from an earlier page load.
      return Number.isSafeInteger(mark) && mark > 0 ? { ours: false, id: 0, depth: mark, key: `old:${mark}` } : null;
    }
    if (mark && typeof mark === 'object' && Number.isSafeInteger(mark.depth) && mark.depth > 0) {
      return { ours: mark.page === token, id: Number(mark.id) || 0, depth: mark.depth, key: `${mark.page}:${mark.id}` };
    }
    return null;
  }
  const keyOf = (state) => read(state)?.key ?? 'plain';
  const busy = () => pending !== null || stepQueued;
  /** The deepest sheet whose entry is in history. */
  const top = () => stack.findLast((entry) => entry.pushed) ?? null;
  const isLive = (mark) => mark.ours && stack.some((entry) => entry.pushed && entry.id === mark.id);

  /** Starts our own step through history towards `target` (an entry), or the base when null. */
  function traverse(delta, target) {
    clearTimeout(pending?.timer);
    pending = {
      id: target?.id ?? 0,
      depth: target?.depth ?? 0,
      from: keyOf(history.state),
      timer: setTimeout(giveUp, fallbackMs),
    };
    history.go(delta);
  }

  /** Takes the sheet mark off the entry we are on, so it counts as a plain entry from now on. */
  function strip() {
    const { filmderSheet, ...rest } = history.state ?? {};
    history.replaceState(Object.keys(rest).length ? rest : null, '');
  }

  /**
   * We are on a sheet entry no open sheet owns: step over it, down to the top open sheet's entry
   * if it is one of ours above them, else down to its base. Returns true when it lies below the
   * open sheets (so Back has gone past them).
   */
  function stepOver(mark) {
    const above = top();
    if (above && mark.ours && mark.id > above.id && mark.depth > above.depth) {
      traverse(above.depth - mark.depth, above);
      return false;
    }
    if (mark.depth > MAX_DEPTH || mark.depth >= history.length) strip();
    else traverse(-mark.depth, null);
    return true;
  }

  /** Sheets above `depth` were left by Back or Forward: take them off, then tell them. */
  function closeAbove(depth) {
    const left = stack.filter((entry) => entry.pushed && entry.depth > depth).reverse();
    for (const entry of left) stack.splice(stack.indexOf(entry), 1);
    for (const entry of left) entry.onBack();
  }

  /** We arrived on the current entry by other means than our own step (Back, Forward, a lost
      step): close what that leaves open and step over an entry that belongs to no sheet. */
  function land() {
    const mark = read(history.state);
    if (!mark) closeAbove(0);
    else if (isLive(mark)) closeAbove(mark.depth);
    else if (stepOver(mark)) closeAbove(0);
  }

  /** Nothing of ours is moving: push the entries that waited, tell whoever waited. */
  function settle() {
    if (busy()) return;
    const mark = read(history.state);
    if (mark && !isLive(mark)) {
      stepOver(mark);
      if (busy()) return;
    }
    for (const entry of stack) {
      if (entry.pushed) continue;
      entry.depth = (top()?.depth ?? 0) + 1;
      entry.id = nextId++;
      entry.pushed = true;
      history.pushState({ filmderSheet: { page: token, id: entry.id, depth: entry.depth } }, '');
    }
    const done = waiters;
    waiters = [];
    for (const resolve of done) resolve();
  }

  /** Steps back from the entry we are on (or will be on) to the deepest sheet still open. */
  function stepBack() {
    stepQueued = false;
    const keep = top();
    let now;
    if (pending) {
      now = pending.depth;
    } else {
      const mark = read(history.state);
      if (mark && !mark.ours) {
        land();
        settle();
        return;
      }
      now = mark?.depth ?? 0;
    }
    if (now > (keep?.depth ?? 0)) traverse((keep?.depth ?? 0) - now, keep);
    else settle();
  }

  /** Our step never reported. If history did not move, leave it there; otherwise act on where
      it is, as for Back. */
  function giveUp() {
    const from = pending?.from;
    pending = null;
    if (stepQueued) return; // the queued step carries on from here
    const mark = read(history.state);
    if (keyOf(history.state) === from) {
      if (mark && !isLive(mark)) strip();
    } else {
      land();
    }
    settle();
  }

  function onPopState() {
    if (pending) {
      const mark = read(history.state);
      const arrived = pending.id === 0 ? mark === null : mark?.ours === true && mark.id === pending.id;
      if (!arrived) return; // on the way there; the time-out covers anything else
      clearTimeout(pending.timer);
      pending = null;
      settle();
      return;
    }
    land();
    settle();
  }

  events.addEventListener('popstate', onPopState);
  // Started on a leftover entry (a reload with a sheet open): step over it now.
  settle();

  return {
    token,
    /**
     * A sheet has opened: it gets an entry now, or once our step under way has landed.
     * @param {() => void} onBack  called when Back has taken the entry away
     * @returns {SheetEntry}
     */
    add(onBack) {
      const entry = { id: 0, depth: 0, pushed: false, onBack };
      stack.push(entry);
      settle();
      return entry;
    },
    /**
     * A sheet closed by other means than Back: give its entry back (at the end of the task).
     * @param {SheetEntry} entry
     */
    remove(entry) {
      const index = stack.indexOf(entry);
      if (index === -1) return;
      stack.splice(index, 1);
      if (!entry.pushed || stepQueued) return;
      stepQueued = true;
      queueMicrotask(stepBack);
    },
    /**
     * Resolves once our steps through history have landed, so history.state is the entry the
     * page will stay on (at once when nothing is moving).
     * @returns {Promise<void>}
     */
    settled() {
      if (!busy()) return Promise.resolve();
      return new Promise((resolve) => waiters.push(resolve));
    },
  };
}

/** @type {ReturnType<typeof createSheetHistory>|null} */
let shared = null;

/** The page's sheet history (created on first use, in the browser only). */
export function sheetHistory() {
  shared ??= createSheetHistory({ history: globalThis.history, events: globalThis.window });
  return shared;
}

/**
 * Resolves once the steps back that closing sheets have asked for have landed (at once when
 * nothing is pending). Code that moves through history itself after sheets close in the same
 * change (ui.svelte.js closeItem) waits for this first, so the two do not overwrite each other's
 * entries.
 * @returns {Promise<void>}
 */
export function historySettled() {
  return shared ? shared.settled() : Promise.resolve();
}
