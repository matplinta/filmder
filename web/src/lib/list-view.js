// The List screen's view of the watch-list: which titles show, in what order, and the counts on
// the To watch / Watched / All switch. Plain JS with no browser globals (node --test).
import { searchItems, compareTitles } from './pile.js';
import { yearOf } from './detail-info.js';

/** @typedef {import('../../../server/items.js').Item} Item */
/** @typedef {'towatch'|'watched'|'all'} ListStatus */

/** The switch positions, in the order shown (the same values prefs accepts for `listStatus`). */
export const LIST_STATUSES = Object.freeze(['towatch', 'watched', 'all']);

/**
 * A known switch position, or 'towatch' for anything else.
 * @param {unknown} value
 * @returns {ListStatus}
 */
export function normalizeListStatus(value) {
  return LIST_STATUSES.includes(/** @type {any} */ (value)) ? /** @type {ListStatus} */ (value) : 'towatch';
}

const isWatched = (item) => item.watchedAt != null;
const isBlank = (text) => String(text ?? '').trim() === '';

/**
 * What the List shows.
 *   rows    the titles matching the search in this switch position, A–Z (the Browse A–Z rule)
 *   counts  how many titles match the search in each position (the whole list when it is blank)
 *   empty   why there are no rows: 'list' (nothing on the list at all), 'search' (search text
 *           that matches nothing here), 'status' (no search, nothing in this position); else null
 * @param {Item[]} items
 * @param {string} status  one of LIST_STATUSES; anything else means 'towatch'
 * @param {string} text    the search text (title, original title, tags; case and accents ignored)
 * @returns {{ rows: Item[], counts: Record<ListStatus, number>, empty: 'list'|'search'|'status'|null }}
 */
export function listView(items, status, text) {
  const matches = searchItems(items, text); // a new array, safe to sort
  let watched = 0;
  for (const item of matches) if (isWatched(item)) watched++;
  const counts = { towatch: matches.length - watched, watched, all: matches.length };

  const wanted = normalizeListStatus(status);
  const rows = wanted === 'all'
    ? matches
    : matches.filter((item) => isWatched(item) === (wanted === 'watched'));
  rows.sort(compareTitles);

  let empty = null;
  if (items.length === 0) empty = 'list';
  else if (rows.length === 0) empty = isBlank(text) ? 'status' : 'search';
  return { rows, counts, empty };
}

/**
 * A grid cell's accessible name: the title, its year when known, and "watched" when it is.
 * @param {Item} item
 * @param {(key: string, params?: Record<string, string|number>) => string} t
 * @returns {string}
 */
export function listCellLabel(item, t) {
  const name = yearOf(item) !== null
    ? t('list.titleYear', { title: item.title, year: item.year })
    : item.title;
  return isWatched(item) ? t('list.cellWatched', { name }) : name;
}
