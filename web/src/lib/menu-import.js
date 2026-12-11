// Restoring the list from a backup file (the app menu's Import): checks, in the browser, that a
// chosen file is a Filmder export before anything is sent, and the numbers the confirmation shows.
// The server checks every row again and refuses the whole file on any problem.
// Plain JS, no browser globals, so node --test can load it.

/** The export envelope, as GET /api/export writes it (server/items.js EXPORT_APP, EXPORT_FORMAT). */
const EXPORT_APP = 'filmder';
const EXPORT_FORMAT = 1;

/**
 * Whether parsed JSON looks like a Filmder export: `{ app: 'filmder', format: 1, items: [...] }`.
 * @param {unknown} data
 * @returns {boolean}
 */
export function isFilmderExport(data) {
  return (
    data !== null &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    data.app === EXPORT_APP &&
    data.format === EXPORT_FORMAT &&
    Array.isArray(data.items)
  );
}

/**
 * Reads the text of a chosen file.
 * @param {unknown} text
 * @returns {{ ok: true, body: { app: string, format: number, items: unknown[] } }
 *         | { ok: false, error: 'not_json' | 'not_filmder' }}
 *   body is the parsed file, to be sent to POST /api/import as it is.
 */
export function readExport(text) {
  if (typeof text !== 'string') return { ok: false, error: 'not_json' };
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, '')); // a byte-order mark from an editor
  } catch {
    return { ok: false, error: 'not_json' };
  }
  return isFilmderExport(data) ? { ok: true, body: data } : { ok: false, error: 'not_filmder' };
}

/**
 * What the confirmation says: an import replaces the whole list.
 * @param {readonly unknown[]|undefined} currentItems  the list as it is now
 * @param {{ items: readonly unknown[] }} body          a file accepted by readExport
 * @returns {{ removed: number, loaded: number }}
 */
export function importCounts(currentItems, body) {
  return { removed: currentItems?.length ?? 0, loaded: body.items.length };
}

const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

/**
 * The counts for the notice after an import: the server's answer `{ removed, loaded }`, or the
 * counts the confirmation showed should the answer lack them.
 * @param {unknown} answer
 * @param {{ removed: number, loaded: number }} shown
 * @returns {{ removed: number, loaded: number }}
 */
export function importResult(answer, shown) {
  if (answer && isCount(answer.removed) && isCount(answer.loaded)) {
    return { removed: answer.removed, loaded: answer.loaded };
  }
  return { removed: shown.removed, loaded: shown.loaded };
}
