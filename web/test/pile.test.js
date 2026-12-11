import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterItems, browsePile, resolveIndex, availableGenres, availableTags, allTags, searchItems,
} from '../src/lib/pile.js';

let nextId = 1;
/** A minimal Item; only the fields the pile functions read. */
function item(fields = {}) {
  const id = fields.id ?? nextId++;
  return {
    id,
    tmdbId: null,
    mediaType: 'movie',
    title: `Title ${id}`,
    originalTitle: null,
    genres: [],
    tags: [],
    watchedAt: null,
    addedAt: '2026-12-10T00:00:00.000Z',
    ...fields,
  };
}

const NO_FILTERS = { type: 'all', genres: [], tags: [] };
const ids = (list) => list.map((i) => i.id);

test('filter by type, by any-of genres, by any-of tags, and combined', () => {
  const items = [
    item({ id: 1, mediaType: 'movie', genres: [18, 53], tags: ['kino autorskie'] }),
    item({ id: 2, mediaType: 'tv', genres: [18], tags: ['satyra'] }),
    item({ id: 3, mediaType: 'movie', genres: [35], tags: [] }),
    item({ id: 4, mediaType: 'tv', genres: [99, 35], tags: ['satyra', 'polityczny'] }),
  ];
  assert.deepEqual(ids(filterItems(items, NO_FILTERS)), [1, 2, 3, 4]);
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, type: 'movie' })), [1, 3]);
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, type: 'tv' })), [2, 4]);
  // Any of the selected genres is enough.
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, genres: [53, 99] })), [1, 4]);
  // Any of the selected tags is enough.
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, tags: ['kino autorskie', 'polityczny'] })), [1, 4]);
  // Type AND genres AND tags.
  assert.deepEqual(ids(filterItems(items, { type: 'tv', genres: [18, 35], tags: ['satyra'] })), [2, 4]);
  assert.deepEqual(ids(filterItems(items, { type: 'tv', genres: [18], tags: ['polityczny'] })), []);
  assert.deepEqual(ids(filterItems(items, { type: 'movie', genres: [35], tags: [] })), [3]);
  // Missing filter fields count as "no filter".
  assert.deepEqual(ids(filterItems(items, {})), [1, 2, 3, 4]);
});

test('tag filter ignores case', () => {
  const items = [item({ id: 1, tags: ['Mind-Bending'] }), item({ id: 2, tags: ['satyra'] })];
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, tags: ['mind-bending'] })), [1]);
  assert.deepEqual(ids(filterItems(items, { ...NO_FILTERS, tags: ['SATYRA'] })), [2]);
});

test('browsePile excludes watched titles', () => {
  const items = [
    item({ id: 1 }),
    item({ id: 2, watchedAt: '2026-12-01T20:00:00.000Z' }),
    item({ id: 3 }),
  ];
  for (const order of ['shuffle', 'az', 'recent']) {
    assert.deepEqual(ids(browsePile(items, NO_FILTERS, order, 7)).sort(), [1, 3], order);
  }
  // Filters apply on top.
  const typed = [item({ id: 10, mediaType: 'tv' }), item({ id: 11, mediaType: 'movie' })];
  assert.deepEqual(ids(browsePile(typed, { ...NO_FILTERS, type: 'tv' }, 'az', 1)), [10]);
});

test('shuffle is stable for a seed and differs between seeds', () => {
  const items = Array.from({ length: 40 }, (_, i) => item({ id: i + 1 }));
  const a1 = ids(browsePile(items, NO_FILTERS, 'shuffle', 12345));
  const a2 = ids(browsePile([...items].reverse(), NO_FILTERS, 'shuffle', 12345));
  const b = ids(browsePile(items, NO_FILTERS, 'shuffle', 54321));
  assert.deepEqual(a1, a2, 'the input order does not matter');
  assert.notDeepEqual(a1, b);
  assert.notDeepEqual(a1, ids(items), 'it is actually shuffled');
  assert.deepEqual([...a1].sort((x, y) => x - y), ids(items), 'nothing lost or duplicated');
});

test('removing or adding a title does not reorder the others in shuffle', () => {
  const items = Array.from({ length: 30 }, (_, i) => item({ id: i + 1 }));
  const before = ids(browsePile(items, NO_FILTERS, 'shuffle', 99));
  const removed = before[7];
  const after = ids(browsePile(items.filter((i) => i.id !== removed), NO_FILTERS, 'shuffle', 99));
  assert.deepEqual(after, before.filter((id) => id !== removed));
  const added = ids(browsePile([...items, item({ id: 500 })], NO_FILTERS, 'shuffle', 99));
  assert.deepEqual(added.filter((id) => id !== 500), before);
  // Marking a title watched behaves like removing it.
  const watched = items.map((i) => (i.id === removed ? { ...i, watchedAt: '2026-12-10T21:00:00.000Z' } : i));
  assert.deepEqual(ids(browsePile(watched, NO_FILTERS, 'shuffle', 99)), after);
});

test('az ignores leading articles: "The Matrix" sorts under M', () => {
  const items = [
    item({ id: 1, title: 'The Matrix' }),
    item({ id: 2, title: 'Anatomy of a Fall' }),
    item({ id: 3, title: 'Nope' }),
    item({ id: 4, title: 'A Quiet Place' }),
    item({ id: 5, title: 'An Education' }),
    item({ id: 6, title: 'Léon: The Professional' }),
    item({ id: 7, title: 'Theater Camp' }),
    item({ id: 8, title: 'lady bird' }),
    item({ id: 9, title: '12 Angry Men' }),
    item({ id: 10, title: '2001: A Space Odyssey' }),
  ];
  assert.deepEqual(
    browsePile(items, NO_FILTERS, 'az', 1).map((i) => i.title),
    ['12 Angry Men', '2001: A Space Odyssey', 'Anatomy of a Fall', 'An Education', 'lady bird',
      'Léon: The Professional', 'The Matrix', 'Nope', 'A Quiet Place', 'Theater Camp'],
  );
});

test('recent is newest first', () => {
  const items = [
    item({ id: 1, addedAt: '2026-11-01T10:00:00.000Z' }),
    item({ id: 2, addedAt: '2026-12-09T10:00:00.000Z' }),
    item({ id: 3, addedAt: '2026-12-01T10:00:00.000Z' }),
    // Same moment: the higher id was added later.
    item({ id: 4, addedAt: '2026-12-01T10:00:00.000Z' }),
  ];
  assert.deepEqual(ids(browsePile(items, NO_FILTERS, 'recent', 1)), [2, 4, 3, 1]);
});

test('resolveIndex finds the current title; falls back to the neighbour when it is gone; 0 when empty', () => {
  const pile = [item({ id: 10 }), item({ id: 20 }), item({ id: 30 }), item({ id: 40 })];
  assert.equal(resolveIndex(pile, 30, 0), 2, 'found wherever it is now');
  assert.equal(resolveIndex(pile, 10, 3), 0);
  // The title that was at index 1 is gone: the one that slid into its place is shown.
  assert.equal(resolveIndex(pile, 99, 1), 1);
  // It was the last one: show the new last.
  assert.equal(resolveIndex(pile, 99, 4), 3);
  assert.equal(resolveIndex(pile, 99, 10), 3);
  // Nothing remembered.
  assert.equal(resolveIndex(pile, null, 0), 0);
  assert.equal(resolveIndex(pile, null, undefined), 0);
  assert.equal(resolveIndex(pile, 99, -5), 0);
  assert.equal(resolveIndex([], 10, 5), 0);
  assert.equal(resolveIndex([], null, 0), 0);
});

test('availableGenres lists the genres of unwatched titles once each', () => {
  const items = [
    item({ genres: [18, 53] }),
    item({ genres: [53, 35] }),
    item({ genres: [99], watchedAt: '2026-12-01T20:00:00.000Z' }),
    item({ genres: [] }),
  ];
  assert.deepEqual(availableGenres(items), [18, 35, 53]);
  assert.deepEqual(availableGenres([]), []);
});

test('availableTags de-duplicates case-insensitively and ignores watched titles', () => {
  const items = [
    item({ tags: ['satyra', 'Mind-bending'] }),
    item({ tags: ['mind-bending', 'kino autorskie'] }),
    item({ tags: ['ŚWIĘTA', 'Satyra'] }),
    item({ tags: ['zombie'], watchedAt: '2026-12-01T20:00:00.000Z' }),
  ];
  const tags = availableTags(items);
  assert.equal(tags.length, 4);
  assert.deepEqual(tags.map((t) => t.toLowerCase()), ['kino autorskie', 'mind-bending', 'satyra', 'święta']);
  assert.ok(!tags.some((t) => t.toLowerCase() === 'zombie'));
  // The first spelling seen is kept.
  assert.ok(tags.includes('satyra') && tags.includes('Mind-bending'));
});

test('searchItems ignores case and accents: "leon" finds "Léon: The Professional"', () => {
  const items = [
    item({ id: 1, title: 'Léon: The Professional', originalTitle: 'Léon' }),
    item({ id: 2, title: 'The Matrix', tags: ['mind-bending'] }),
    item({ id: 3, title: 'Cold War', originalTitle: 'Zimna wojna', tags: ['Kino autorskie'] }),
    item({ id: 4, title: 'Ida', originalTitle: 'Ida', tags: ['Łódź'] }),
  ];
  assert.deepEqual(ids(searchItems(items, 'leon')), [1]);
  assert.deepEqual(ids(searchItems(items, 'LÉON')), [1]);
  assert.deepEqual(ids(searchItems(items, 'professional')), [1]);
  assert.deepEqual(ids(searchItems(items, 'zimna')), [3], 'original title');
  assert.deepEqual(ids(searchItems(items, 'autorskie')), [3], 'tags');
  assert.deepEqual(ids(searchItems(items, 'MIND')), [2]);
  assert.deepEqual(ids(searchItems(items, 'lodz')), [4], 'Polish ł and ó');
  assert.deepEqual(ids(searchItems(items, 'cold wojna')), [3], 'every word must match somewhere');
  assert.deepEqual(ids(searchItems(items, '  ')), [1, 2, 3, 4], 'blank text matches everything');
  assert.deepEqual(ids(searchItems(items, 'nothing like this')), []);
});

test('allTags: every title’s tags, watched ones too, one spelling per tag, sorted', () => {
  const items = [
    { id: 1, watchedAt: null, tags: ['satire', 'Comfort'] },
    { id: 2, watchedAt: '2026-01-01T00:00:00Z', tags: ['Heist', 'comfort'] },
    { id: 3, watchedAt: '2026-01-02T00:00:00Z', tags: [] },
  ];
  assert.deepEqual(allTags(items), ['Comfort', 'Heist', 'satire']);
  assert.deepEqual(availableTags(items), ['Comfort', 'satire'], 'Browse’s filter list is unchanged');
  assert.deepEqual(allTags([]), []);
});
