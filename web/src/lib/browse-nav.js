// Small pure helpers for the Browse screen: filter choices and counts, where to land
// after a change, which card a scroll position shows, and the order control.
// The pile itself (filtering, ordering, resolving the position) lives in pile.js.

/** @typedef {{ type?: 'all'|'movie'|'tv', genres?: number[], tags?: string[] }} Filters */

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * How many filters are on: a type other than "all" counts one, each genre and each tag one.
 * @param {Filters|undefined} filters
 * @returns {number}
 */
export function activeFilterCount(filters) {
  const { type = 'all', genres = [], tags = [] } = filters ?? {};
  return (type === 'all' ? 0 : 1) + genres.length + tags.length;
}

/**
 * Whether `tag` is among `tags`, ignoring case (as the pile's tag filter does).
 * @param {string[]} tags
 * @param {string} tag
 */
export function hasTag(tags, tag) {
  const key = tag.toLowerCase();
  return tags.some((t) => t.toLowerCase() === key);
}

/**
 * `tags` with `tag` added, or removed (in any spelling) when it is already there. A new array.
 * @param {string[]} tags
 * @param {string} tag
 * @returns {string[]}
 */
export function toggleTag(tags, tag) {
  const key = tag.toLowerCase();
  return hasTag(tags, tag) ? tags.filter((t) => t.toLowerCase() !== key) : [...tags, tag];
}

/**
 * `genres` with `id` added, or removed when it is already there. A new array.
 * @param {number[]} genres
 * @param {number} id
 * @returns {number[]}
 */
export function toggleGenre(genres, id) {
  return genres.includes(id) ? genres.filter((g) => g !== id) : [...genres, id];
}

/**
 * The genre chips to offer: those present on the list, plus any still selected that no longer
 * are (so they can be switched off). Ascending ids.
 * @param {number[]} available
 * @param {number[]} selected
 * @returns {number[]}
 */
export function genreChoices(available, selected) {
  return [...new Set([...available, ...selected])].sort((a, b) => a - b);
}

/**
 * The genre chips to show, sorted by name: each id with its name. A genre with no name is left
 * out, unless it is selected: then it keeps a fallback name, so it can still be switched off.
 * @param {number[]} ids  e.g. from genreChoices
 * @param {number[]} selected
 * @param {(id: number) => string|null} nameOf
 * @param {(id: number) => string} fallbackName
 * @param {string} lang  for sorting
 * @returns {{ id: number, name: string }[]}
 */
export function genreChips(ids, selected, nameOf, fallbackName, lang) {
  const byName = new Intl.Collator(lang, { sensitivity: 'base', numeric: true });
  return ids
    .map((id) => ({ id, name: nameOf(id) ?? (selected.includes(id) ? fallbackName(id) : null) }))
    .filter((chip) => chip.name !== null)
    .sort((a, b) => byName.compare(a.name, b.name));
}

/**
 * The tag chips to offer: those present on the list, plus any still selected that no longer are;
 * once each regardless of case, sorted A–Z.
 * @param {string[]} available
 * @param {string[]} selected
 * @returns {string[]}
 */
export function tagChoices(available, selected) {
  const choices = [...available];
  for (const tag of selected) if (!hasTag(choices, tag)) choices.push(tag);
  return choices.sort(collator.compare);
}

/**
 * Where to stand after the filters change: on the same title if it still matches, otherwise on
 * the first one; null for an empty pile.
 * @param {{ id: number }[]} pile
 * @param {number|null} currentId
 * @returns {number|null}
 */
export function landingId(pile, currentId) {
  if (pile.length === 0) return null;
  return pile.some((item) => item.id === currentId) ? currentId : pile[0].id;
}

/**
 * The card a horizontal pager shows at a scroll offset: the nearest one, inside the pile.
 * @param {number} scrollLeft
 * @param {number} width  one card's width (the pager's width)
 * @param {number} length  number of cards
 * @returns {number}
 */
export function indexAtScroll(scrollLeft, width, length) {
  if (!(width > 0) || length <= 0) return 0;
  return Math.min(Math.max(Math.round(scrollLeft / width), 0), length - 1);
}

/**
 * The tags a card shows: all of them up to `max`; beyond that `max - 1` and a count of the rest,
 * so the "+n" never stands for a single hidden tag.
 * @param {string[]|undefined} tags
 * @param {number} max
 * @returns {{ shown: string[], extra: number }}
 */
export function splitTags(tags, max) {
  const list = tags ?? [];
  if (list.length <= max) return { shown: list.slice(), extra: 0 };
  const shown = list.slice(0, Math.max(max - 1, 0));
  return { shown, extra: list.length - shown.length };
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * The order and seed after choosing an order: choosing shuffle while shuffled deals a new seed
 * (never the same one); any other choice keeps the seed, so going back to shuffle shows the
 * same order as before.
 * @param {{ order: 'shuffle'|'az'|'recent', seed: number }} current
 * @param {'shuffle'|'az'|'recent'} chosen
 * @param {() => number} [draw]  source of new seeds
 * @returns {{ order: 'shuffle'|'az'|'recent', seed: number }}
 */
export function chooseOrder(current, chosen, draw = randomSeed) {
  if (chosen !== 'shuffle' || current.order !== 'shuffle') return { order: chosen, seed: current.seed };
  let seed = draw();
  if (seed === current.seed) seed = (seed + 1) % 2 ** 31;
  return { order: 'shuffle', seed };
}

/**
 * Whether an element takes arrow keys for itself (a form field or editable text), so a screen's
 * own arrow-key handling must leave them alone.
 * @param {{ tagName?: string, isContentEditable?: boolean }|null|undefined} el
 */
export function isTextEntry(el) {
  if (!el) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable === true;
}

/**
 * After the current title left the pile (Watched, deleted, gone in a refresh) Browse remembers
 * `watch` = { id: the title, landedOn: the card it moved to }. What to do now:
 * 'none' nothing remembered; 'forget' the user has moved on; 'wait' the title is still gone;
 * 'show' it is back in the pile (Undo) and nobody has moved: show it again.
 * @param {{ id: number, landedOn: number|null }|null} watch
 * @param {number|null} here  the current card's id
 * @param {(id: number) => boolean} inPile
 * @returns {'none'|'forget'|'wait'|'show'}
 */
export function undoReturn(watch, here, inPile) {
  if (!watch) return 'none';
  if (here !== watch.landedOn) return 'forget';
  return inPile(watch.id) ? 'show' : 'wait';
}
