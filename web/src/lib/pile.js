// The browse pile and the list: filtering, ordering, position, search. Pure functions over Items.

/** @typedef {import('../../../server/items.js').Item} Item */

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const isUnwatched = (item) => item.watchedAt == null;

/** Lower case without accents, for matching ("Łódź" → "lodz", "Léon" → "leon"). */
export function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    // Letters that do not decompose into a base letter plus an accent.
    .replace(/ł/g, 'l')
    .replace(/ø/g, 'o')
    .replace(/đ/g, 'd')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ß/g, 'ss');
}

/**
 * Titles matching the filters: type AND (any selected genre) AND (any selected tag).
 * An empty genre or tag selection does not filter. Tags compare case-insensitively.
 * @param {Item[]} items
 * @param {{ type?: 'all'|'movie'|'tv', genres?: number[], tags?: string[] }} filters
 * @returns {Item[]}
 */
export function filterItems(items, { type = 'all', genres = [], tags = [] } = {}) {
  const wantedTags = new Set(tags.map((t) => t.toLowerCase()));
  return items.filter((item) => (type === 'all' || item.mediaType === type)
    && (genres.length === 0 || item.genres.some((g) => genres.includes(g)))
    && (wantedTags.size === 0 || item.tags.some((t) => wantedTags.has(t.toLowerCase()))));
}

/**
 * A 32-bit hash of (seed, id). Each title's place in the shuffle depends only on its own id,
 * so adding or removing a title never moves the others relative to each other.
 */
function shuffleKey(seed, id) {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(id | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The title as it sorts A–Z: without a leading "The ", "A " or "An ". */
function sortTitle(title) {
  return title.replace(/^(?:the|an|a)\s+/i, '');
}

/** Title comparison for A–Z, shared by Browse and List. */
export function compareTitles(a, b) {
  return collator.compare(sortTitle(a.title), sortTitle(b.title)) || a.id - b.id;
}

const ORDERINGS = {
  shuffle: (seed) => (a, b) => shuffleKey(seed, a.id) - shuffleKey(seed, b.id) || a.id - b.id,
  az: () => compareTitles,
  recent: () => (a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : b.id - a.id),
};

/**
 * The Browse pile: unwatched titles that pass the filters, in the chosen order.
 * @param {Item[]} items
 * @param {{ type?: string, genres?: number[], tags?: string[] }} filters
 * @param {'shuffle'|'az'|'recent'} order
 * @param {number} seed  used by 'shuffle'
 * @returns {Item[]}
 */
export function browsePile(items, filters, order, seed) {
  const compare = (ORDERINGS[order] ?? ORDERINGS.shuffle)(seed);
  return filterItems(items.filter(isUnwatched), filters).sort(compare);
}

/**
 * Where to stand in the pile: the current title's index; if it is gone, the title that slid
 * into its place (or the new last one); 0 for an empty pile.
 * @param {Item[]} pile
 * @param {number|null} currentId
 * @param {number} lastIndex  the index the current title had before
 * @returns {number}
 */
export function resolveIndex(pile, currentId, lastIndex) {
  if (pile.length === 0) return 0;
  const found = currentId == null ? -1 : pile.findIndex((item) => item.id === currentId);
  if (found !== -1) return found;
  const last = Number.isInteger(lastIndex) ? Math.max(lastIndex, 0) : 0;
  return Math.min(last, pile.length - 1);
}

/**
 * Genre ids present among unwatched titles, ascending.
 * @param {Item[]} items
 * @returns {number[]}
 */
export function availableGenres(items) {
  const ids = new Set(items.filter(isUnwatched).flatMap((item) => item.genres));
  return [...ids].sort((a, b) => a - b);
}

/**
 * Tags present among unwatched titles, once each regardless of case (the first spelling seen),
 * sorted A–Z.
 * @param {Item[]} items
 * @returns {string[]}
 */
export function availableTags(items) {
  return uniqueTags(items.filter(isUnwatched));
}

/**
 * Tags on any title, watched ones too (suggestions while tagging, so a tag that lives only on
 * watched titles is offered and keeps its spelling), de-duplicated case-insensitively (first
 * spelling wins) and sorted.
 * @param {Item[]} items
 * @returns {string[]}
 */
export function allTags(items) {
  return uniqueTags(items);
}

function uniqueTags(items) {
  const byKey = new Map();
  for (const tag of items.flatMap((item) => item.tags ?? [])) {
    const key = tag.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, tag);
  }
  return [...byKey.values()].sort(collator.compare);
}

/**
 * Titles whose title, original title or tags contain every word of `text`, ignoring case and
 * accents. Blank text matches everything. The input order is kept.
 * @param {Item[]} items
 * @param {string} text
 * @returns {Item[]}
 */
export function searchItems(items, text) {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return items.slice();
  return items.filter((item) => {
    const haystack = fold([item.title, item.originalTitle ?? '', ...item.tags].join('\n'));
    return words.every((word) => haystack.includes(word));
  });
}
