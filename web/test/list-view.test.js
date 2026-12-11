import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIST_STATUSES, normalizeListStatus, listView, listCellLabel } from '../src/lib/list-view.js';
import { translate } from '../src/lib/i18n.js';

let nextId = 1;
/** A minimal Item; only the fields the list reads. */
function item(fields = {}) {
  const id = fields.id ?? nextId++;
  return {
    id,
    mediaType: 'movie',
    title: `Title ${id}`,
    originalTitle: null,
    year: null,
    tags: [],
    watchedAt: null,
    ...fields,
  };
}

const WATCHED = '2026-12-01T20:00:00.000Z';
const titles = (rows) => rows.map((i) => i.title);

const ITEMS = [
  item({ id: 1, title: 'The Matrix', year: 1999, tags: ['sci-fi'] }),
  item({ id: 2, title: 'Léon: The Professional', year: 1994 }),
  item({ id: 3, title: 'Anatomy of a Fall', year: 2023, tags: ['kino autorskie'], watchedAt: WATCHED }),
  item({ id: 4, title: 'The Matrix Reloaded', year: 2003, tags: ['sci-fi'], watchedAt: WATCHED }),
  item({ id: 5, title: 'Matrix Resurrections', originalTitle: null, year: 2021 }),
  item({ id: 6, title: 'A Ghost Story', year: 2017 }),
  item({ id: 7, title: 'Heat', year: 1995, watchedAt: WATCHED }),
];

test('the three statuses, with "to watch" for anything unknown', () => {
  assert.deepEqual([...LIST_STATUSES], ['towatch', 'watched', 'all']);
  for (const status of LIST_STATUSES) assert.equal(normalizeListStatus(status), status);
  for (const bad of [undefined, null, '', 'ALL', 'unwatched', 3]) assert.equal(normalizeListStatus(bad), 'towatch');
});

test('rows for each status, sorted A–Z ignoring a leading article', () => {
  assert.deepEqual(titles(listView(ITEMS, 'towatch', '').rows),
    ['A Ghost Story', 'Léon: The Professional', 'The Matrix', 'Matrix Resurrections']);
  assert.deepEqual(titles(listView(ITEMS, 'watched', '').rows),
    ['Anatomy of a Fall', 'Heat', 'The Matrix Reloaded']);
  assert.deepEqual(titles(listView(ITEMS, 'all', '').rows), [
    'Anatomy of a Fall', 'A Ghost Story', 'Heat', 'Léon: The Professional', 'The Matrix',
    'The Matrix Reloaded', 'Matrix Resurrections',
  ]);
});

test('an unknown status shows the titles to watch', () => {
  assert.deepEqual(listView(ITEMS, 'nonsense', '').rows, listView(ITEMS, 'towatch', '').rows);
});

test('the same title twice sorts by id, so the order is stable', () => {
  const twins = [item({ id: 20, title: 'Solaris', year: 2002 }), item({ id: 10, title: 'Solaris', year: 1972 })];
  assert.deepEqual(listView(twins, 'all', '').rows.map((i) => i.id), [10, 20]);
});

test('counts without a search cover the whole list', () => {
  assert.deepEqual(listView(ITEMS, 'towatch', '').counts, { towatch: 4, watched: 3, all: 7 });
  // The counts do not depend on the switch position.
  assert.deepEqual(listView(ITEMS, 'watched', '').counts, { towatch: 4, watched: 3, all: 7 });
});

test('the search narrows both the rows and the counts', () => {
  const view = listView(ITEMS, 'towatch', 'matrix');
  assert.deepEqual(titles(view.rows), ['The Matrix', 'Matrix Resurrections']);
  assert.deepEqual(view.counts, { towatch: 2, watched: 1, all: 3 });
  assert.deepEqual(titles(listView(ITEMS, 'watched', 'matrix').rows), ['The Matrix Reloaded']);
  assert.deepEqual(titles(listView(ITEMS, 'all', '  MATRIX  ').rows),
    ['The Matrix', 'The Matrix Reloaded', 'Matrix Resurrections']);
});

test('search ignores accents and finds tags', () => {
  assert.deepEqual(titles(listView(ITEMS, 'all', 'leon').rows), ['Léon: The Professional']);
  assert.deepEqual(titles(listView(ITEMS, 'all', 'autorskie').rows), ['Anatomy of a Fall']);
  assert.deepEqual(listView(ITEMS, 'towatch', 'sci-fi').counts, { towatch: 1, watched: 1, all: 2 });
});

test('the input list is not reordered', () => {
  const items = [item({ id: 31, title: 'Zodiac' }), item({ id: 32, title: 'Alien' })];
  listView(items, 'all', '');
  listView(items, 'all', 'a');
  assert.deepEqual(items.map((i) => i.id), [31, 32]);
});

test('empty states: an empty list, no search match, nothing in this position', () => {
  assert.equal(listView(ITEMS, 'towatch', '').empty, null);
  assert.equal(listView(ITEMS, 'all', 'matrix').empty, null);

  const none = listView([], 'towatch', '');
  assert.equal(none.empty, 'list');
  assert.deepEqual(none.rows, []);
  assert.deepEqual(none.counts, { towatch: 0, watched: 0, all: 0 });
  // An empty list stays "empty list" even with search text left in the box.
  assert.equal(listView([], 'all', 'matrix').empty, 'list');

  // Search text that matches nothing at all, or nothing in this position.
  assert.equal(listView(ITEMS, 'all', 'zzz').empty, 'search');
  assert.equal(listView(ITEMS, 'towatch', 'heat').empty, 'search');
  assert.deepEqual(listView(ITEMS, 'towatch', 'heat').counts, { towatch: 0, watched: 1, all: 1 });

  // No search, but nothing in this position: everything watched, or nothing watched yet.
  const unwatched = [item({ title: 'Alien' })];
  assert.equal(listView(unwatched, 'watched', '').empty, 'status');
  assert.equal(listView(unwatched, 'watched', '   ').empty, 'status');
  const allWatched = [item({ title: 'Alien', watchedAt: WATCHED })];
  assert.equal(listView(allWatched, 'towatch', '').empty, 'status');
});

test('cell labels name the title, its year when known, and whether it is watched', () => {
  const en = (key, params) => translate('en', key, params);
  const pl = (key, params) => translate('pl', key, params);
  assert.equal(listCellLabel(item({ title: 'Heat', year: 1995 }), en), 'Heat (1995)');
  assert.equal(listCellLabel(item({ title: 'Heat', year: 1995, watchedAt: WATCHED }), en), 'Heat (1995), watched');
  assert.equal(listCellLabel(item({ title: 'Heat', year: 1995, watchedAt: WATCHED }), pl), 'Heat (1995), obejrzany');
  assert.equal(listCellLabel(item({ title: 'Untitled home video', year: null }), en), 'Untitled home video');
  assert.equal(listCellLabel(item({ title: 'No year', year: null, watchedAt: WATCHED }), en), 'No year, watched');
  for (const year of [null, undefined, Number.NaN, 0]) {
    const label = listCellLabel(item({ title: 'X', year }), en);
    assert.doesNotMatch(label, /null|undefined|NaN|\(0\)/);
  }
});

test('the list strings exist in both languages, with Polish plural forms', () => {
  for (const lang of ['en', 'pl']) {
    for (const key of ['list.status.towatch', 'list.status.watched', 'list.status.all', 'list.searchLabel', 'list.clearSearch']) {
      assert.notEqual(translate(lang, key), key, `${lang}: ${key}`);
    }
  }
  assert.equal(translate('pl', 'list.showMatches', { n: 1 }), 'Pokaż 1 pasujący tytuł');
  assert.equal(translate('pl', 'list.showMatches', { n: 3 }), 'Pokaż 3 pasujące tytuły');
  assert.equal(translate('pl', 'list.showMatches', { n: 12 }), 'Pokaż 12 pasujących tytułów');
  assert.equal(translate('pl', 'list.showMatches', { n: 22 }), 'Pokaż 22 pasujące tytuły');
  assert.equal(translate('en', 'list.showMatches', { n: 1 }), 'Show 1 matching title');
  assert.equal(translate('en', 'list.showMatches', { n: 2 }), 'Show 2 matching titles');
});
