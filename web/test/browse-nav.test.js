import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeFilterCount, hasTag, toggleGenre, toggleTag, genreChoices, genreChips, tagChoices, landingId,
  indexAtScroll, splitTags, chooseOrder, isTextEntry, undoReturn,
} from '../src/lib/browse-nav.js';

const NO_FILTERS = { type: 'all', genres: [], tags: [] };

test('activeFilterCount counts a type other than all, each genre and each tag', () => {
  assert.equal(activeFilterCount(NO_FILTERS), 0);
  assert.equal(activeFilterCount({ type: 'tv', genres: [], tags: [] }), 1);
  assert.equal(activeFilterCount({ type: 'movie', genres: [18, 53], tags: ['kino'] }), 4);
  assert.equal(activeFilterCount({ type: 'all', genres: [18], tags: [] }), 1);
  assert.equal(activeFilterCount(undefined), 0);
  assert.equal(activeFilterCount({}), 0);
});

test('hasTag and toggleTag ignore case and keep the other tags in order', () => {
  assert.equal(hasTag(['Kino Autorskie'], 'kino autorskie'), true);
  assert.equal(hasTag([], 'x'), false);
  assert.deepEqual(toggleTag(['a', 'B'], 'c'), ['a', 'B', 'c']);
  assert.deepEqual(toggleTag(['a', 'B', 'c'], 'b'), ['a', 'c']);
  const before = ['a'];
  toggleTag(before, 'z');
  assert.deepEqual(before, ['a'], 'the input is not changed');
});

test('toggleGenre adds or removes one id', () => {
  assert.deepEqual(toggleGenre([18], 53), [18, 53]);
  assert.deepEqual(toggleGenre([18, 53], 18), [53]);
  assert.deepEqual(toggleGenre([], 18), [18]);
});

test('genreChoices: the available genres plus selected ones no longer present, ascending', () => {
  assert.deepEqual(genreChoices([18, 35, 53], []), [18, 35, 53]);
  assert.deepEqual(genreChoices([18, 53], [27, 18]), [18, 27, 53]);
});

test('tagChoices: the available tags plus selected ones no longer present, once each regardless of case', () => {
  assert.deepEqual(tagChoices(['kino', 'Netflix'], []), ['kino', 'Netflix']);
  assert.deepEqual(tagChoices(['kino', 'Netflix'], ['netflix', 'old one']), ['kino', 'Netflix', 'old one']);
  assert.deepEqual(tagChoices(['b'], ['A']), ['A', 'b'], 'sorted A–Z');
});

test('genreChips names the genres, sorted by name; an unnamed genre stays only while selected', () => {
  const names = { 18: 'Drama', 35: 'Comedy', 53: 'Thriller' };
  const nameOf = (id) => names[id] ?? null;
  const fallback = (id) => `Genre ${id}`;
  assert.deepEqual(genreChips([18, 35, 53, 999], [], nameOf, fallback, 'en'), [
    { id: 35, name: 'Comedy' }, { id: 18, name: 'Drama' }, { id: 53, name: 'Thriller' },
  ]);
  assert.deepEqual(genreChips([18, 999], [999], nameOf, fallback, 'en'), [
    { id: 18, name: 'Drama' }, { id: 999, name: 'Genre 999' },
  ]);
  assert.deepEqual(genreChips([], [], nameOf, fallback, 'en'), []);
});

test('landingId keeps the current title when it is in the pile, otherwise the first; null for none', () => {
  const pile = [{ id: 4 }, { id: 9 }, { id: 2 }];
  assert.equal(landingId(pile, 9), 9);
  assert.equal(landingId(pile, 7), 4);
  assert.equal(landingId(pile, null), 4);
  assert.equal(landingId([], 9), null);
});

test('indexAtScroll rounds to the nearest card and stays inside the pile', () => {
  assert.equal(indexAtScroll(0, 390, 10), 0);
  assert.equal(indexAtScroll(390 * 3, 390, 10), 3);
  assert.equal(indexAtScroll(390 * 3 + 194, 390, 10), 3);
  assert.equal(indexAtScroll(390 * 3 + 196, 390, 10), 4);
  assert.equal(indexAtScroll(390 * 3 - 0.4, 390, 10), 3, 'fractional pixels');
  assert.equal(indexAtScroll(99999, 390, 10), 9);
  assert.equal(indexAtScroll(-50, 390, 10), 0);
  assert.equal(indexAtScroll(500, 0, 10), 0, 'no width yet');
  assert.equal(indexAtScroll(500, 390, 0), 0, 'empty pile');
});

test('splitTags shows up to max tags and counts the rest', () => {
  assert.deepEqual(splitTags(['a', 'b'], 4), { shown: ['a', 'b'], extra: 0 });
  assert.deepEqual(splitTags(['a', 'b', 'c', 'd'], 4), { shown: ['a', 'b', 'c', 'd'], extra: 0 });
  // One over: show max - 1 and "+2", so the "+n" chip never stands for a single hidden tag.
  assert.deepEqual(splitTags(['a', 'b', 'c', 'd', 'e'], 4), { shown: ['a', 'b', 'c'], extra: 2 });
  assert.deepEqual(splitTags(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 4), { shown: ['a', 'b', 'c'], extra: 4 });
  assert.deepEqual(splitTags([], 4), { shown: [], extra: 0 });
  assert.deepEqual(splitTags(undefined, 4), { shown: [], extra: 0 });
});

test('chooseOrder: shuffle again deals a new seed; switching order keeps the seed', () => {
  const draw = () => 777;
  assert.deepEqual(chooseOrder({ order: 'shuffle', seed: 5 }, 'shuffle', draw), { order: 'shuffle', seed: 777 });
  assert.deepEqual(chooseOrder({ order: 'shuffle', seed: 5 }, 'az', draw), { order: 'az', seed: 5 });
  assert.deepEqual(chooseOrder({ order: 'az', seed: 5 }, 'shuffle', draw), { order: 'shuffle', seed: 5 });
  assert.deepEqual(chooseOrder({ order: 'az', seed: 5 }, 'recent', draw), { order: 'recent', seed: 5 });
  // A new seed always differs from the old one.
  assert.notEqual(chooseOrder({ order: 'shuffle', seed: 5 }, 'shuffle', () => 5).seed, 5);
});

test('chooseOrder draws a non-negative 31-bit seed by default', () => {
  for (let i = 0; i < 20; i++) {
    const { seed } = chooseOrder({ order: 'shuffle', seed: 1 }, 'shuffle');
    assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed < 2 ** 31);
  }
});

test('isTextEntry: inputs, text areas, selects and editable content take arrow keys', () => {
  const el = (tag, extra = {}) => ({ tagName: tag, isContentEditable: false, ...extra });
  assert.equal(isTextEntry(el('INPUT')), true);
  assert.equal(isTextEntry(el('TEXTAREA')), true);
  assert.equal(isTextEntry(el('SELECT')), true);
  assert.equal(isTextEntry(el('DIV', { isContentEditable: true })), true);
  assert.equal(isTextEntry(el('BUTTON')), false);
  assert.equal(isTextEntry(el('BODY')), false);
  assert.equal(isTextEntry(null), false);
});

test('undoReturn: bring a title back after Undo only if nobody has moved since it left', () => {
  const watch = { id: 7, landedOn: 8 };
  const inPile = (ids) => (id) => ids.includes(id);
  assert.equal(undoReturn(null, 8, inPile([8])), 'none');
  assert.equal(undoReturn(watch, 9, inPile([7, 8, 9])), 'forget', 'moved on: forget it');
  assert.equal(undoReturn(watch, 8, inPile([8, 9])), 'wait', 'still gone: keep waiting');
  assert.equal(undoReturn(watch, 8, inPile([7, 8, 9])), 'show', 'back (Undo, with the same id): show it');
});
