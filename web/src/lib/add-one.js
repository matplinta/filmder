// Add one (and Add many): the search term, whether a search result is already on the list, and
// the year typed for a title added without a match. Plain JS, so node --test can load it.

/** @typedef {import('../../../server/items.js').Item} Item */
/** @typedef {{ tmdbId: number, mediaType: 'movie'|'tv', existingId?: number|null }} CandidateRef */

/** Shorter searches show the hint instead (the server answers them with nothing too). */
export const MIN_QUERY = 2;
/** How long typing pauses before a title search is sent (Add, Fix match). */
export const SEARCH_DEBOUNCE_MS = 300;

/** Earliest year accepted for a title added without a match (the paste parser uses the same). */
const MIN_YEAR = 1880;
/** How far ahead of this year a title added without a match may be dated. */
const YEARS_AHEAD = 10;

/**
 * The text to search for, or null when there is too little to search.
 * @param {unknown} query
 * @returns {string|null}
 */
export function searchTerm(query) {
  if (typeof query !== 'string') return null;
  const term = query.trim();
  return term.length >= MIN_QUERY ? term : null;
}

/**
 * A key for a TMDB title: a film and a series can share an id.
 * @param {CandidateRef} candidate
 */
export function candidateKey(candidate) {
  return `${candidate.mediaType}:${candidate.tmdbId}`;
}

/**
 * @typedef {Object} ListView
 * @property {Map<string, number>} ids  the list's TMDB titles by candidateKey
 * @property {boolean} checked  true once the list has been refreshed after the answer being shown
 *   arrived (or the answer named no title the list did not know): from then on the list alone
 *   decides. Until then a title the server says is listed counts as listed.
 */

/**
 * The list as seen by one search or resolve answer, for `listedId`.
 * @param {Item[]} items
 * @param {{ checked?: boolean }} [options]
 * @returns {ListView}
 */
export function listIndex(items, { checked = false } = {}) {
  const ids = new Map();
  for (const item of items ?? []) {
    if (item?.tmdbId != null) ids.set(candidateKey(item), item.id);
  }
  return { ids, checked };
}

/** The server's `existingId` of a candidate, when it is a usable id. */
function serverId(candidate) {
  const id = candidate?.existingId;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * The id of the list entry that has this title, or null.
 * The list is authoritative, but it can lag behind the server (a title added on another device
 * since the last refresh). So a title the server reports as listed and the list does not know
 * counts as listed until the list has been refreshed (`view.checked`); after that the list
 * decides, so a title deleted a moment ago is new again.
 * @param {CandidateRef} candidate
 * @param {ListView} view  from listIndex
 * @returns {number|null}
 */
export function listedId(candidate, view) {
  const id = view.ids.get(candidateKey(candidate));
  if (id != null) return id;
  return view.checked ? null : serverId(candidate);
}

/**
 * The candidates of an answer that the server reports as listed but the list does not know.
 * @template {CandidateRef} C
 * @param {C[]|undefined} candidates
 * @param {ListView} view
 * @returns {C[]}
 */
export function unknownToList(candidates, view) {
  return (candidates ?? []).filter((c) => c && serverId(c) !== null && !view.ids.has(candidateKey(c)));
}

/**
 * Whether the answer and the list disagree about a title, so the list should be refreshed once
 * before it decides: the answer names a title the list does not know (added on another device),
 * or says a title the list has is not listed (`existingId: null`: deleted on another device).
 * @param {CandidateRef[]|undefined} candidates
 * @param {ListView} view
 */
export function needsRefresh(candidates, view) {
  if (unknownToList(candidates, view).length > 0) return true;
  return (candidates ?? []).some((c) => c && c.existingId === null && view.ids.has(candidateKey(c)));
}

/**
 * Copies of the candidates with `existingId` as `listedId` decides it.
 * @template {CandidateRef} C
 * @param {C[]|undefined} candidates
 * @param {ListView} view
 * @returns {C[]}
 */
export function withListed(candidates, view) {
  return (candidates ?? []).map((c) => ({ ...c, existingId: listedId(c, view) }));
}

/**
 * The search results with each title once (the first wins) and without entries that lack an id
 * or type, so they can be listed by key.
 * @template {CandidateRef} C
 * @param {C[]|undefined} candidates
 * @returns {C[]}
 */
export function uniqueCandidates(candidates) {
  const seen = new Set();
  const out = [];
  for (const c of candidates ?? []) {
    if (!c || !Number.isSafeInteger(c.tmdbId) || (c.mediaType !== 'movie' && c.mediaType !== 'tv')) continue;
    const key = candidateKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/**
 * The year typed for a title added without a match. Empty means no year.
 * @param {unknown} text
 * @param {Date} [now]
 * @returns {{ ok: true, year: number|null } | { ok: false }}
 */
export function parseYear(text, now = new Date()) {
  const raw = text == null ? '' : String(text).trim();
  if (raw === '') return { ok: true, year: null };
  if (!/^\d{4}$/.test(raw)) return { ok: false };
  const year = Number(raw);
  if (year < MIN_YEAR || year > now.getFullYear() + YEARS_AHEAD) return { ok: false };
  return { ok: true, year };
}
