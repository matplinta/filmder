import { test } from 'node:test';
import assert from 'node:assert/strict';
import { originalTitleOf, genreNames, peopleKey, yearOf, watchedDate, castMembers } from '../src/lib/detail-info.js';

test('castMembers: from castInfo when it has entries, cleaned', () => {
  const item = {
    cast: ['Sandra Hüller', 'Swann Arlaud'],
    castInfo: [
      { name: ' Sandra Hüller ', character: ' Sandra Voyter ', photoPath: '/a.jpg' },
      { name: 'Swann Arlaud', character: '', photoPath: '  ' },
      { name: '  ', character: 'Nobody', photoPath: '/x.jpg' },
      { character: 'No name', photoPath: '/y.jpg' },
      null,
      'Milo Machado-Graner',
      { name: 'Milo Machado-Graner', character: 42, photoPath: 7 },
    ],
  };
  assert.deepEqual(castMembers(item), [
    { name: 'Sandra Hüller', character: 'Sandra Voyter', photoPath: '/a.jpg' },
    { name: 'Swann Arlaud', character: null, photoPath: null },
    { name: 'Milo Machado-Graner', character: null, photoPath: null },
  ]);
});

test('castMembers: from the cast names when castInfo is null, missing or empty', () => {
  const names = ['Keanu Reeves', ' ', null, 'Carrie-Anne Moss '];
  const expected = [
    { name: 'Keanu Reeves', character: null, photoPath: null },
    { name: 'Carrie-Anne Moss', character: null, photoPath: null },
  ];
  assert.deepEqual(castMembers({ cast: names, castInfo: null }), expected);
  assert.deepEqual(castMembers({ cast: names }), expected, 'an old server sends no castInfo');
  assert.deepEqual(castMembers({ cast: names, castInfo: [] }), expected);
  assert.deepEqual(castMembers({ cast: names, castInfo: 'oops' }), expected);
  assert.deepEqual(castMembers({ cast: names, castInfo: [{ name: ' ' }] }), expected, 'nothing usable in castInfo');
});

test('castMembers: at most six, and [] when there is nobody', () => {
  const many = Array.from({ length: 9 }, (_, i) => `Actor ${i + 1}`);
  assert.equal(castMembers({ cast: many }).length, 6);
  assert.equal(castMembers({ castInfo: many.map((name) => ({ name, character: null, photoPath: null })) }).length, 6);
  assert.deepEqual(castMembers({ cast: [], castInfo: [] }), []);
  assert.deepEqual(castMembers({ cast: 'Keanu Reeves' }), []);
  assert.deepEqual(castMembers({}), []);
  assert.deepEqual(castMembers(null), []);
  assert.deepEqual(castMembers(undefined), []);
});

test('originalTitleOf: only when it differs from the title (ignoring case and spaces)', () => {
  assert.equal(originalTitleOf({ title: 'Anatomy of a Fall', originalTitle: 'Anatomie d’une chute' }), 'Anatomie d’une chute');
  assert.equal(originalTitleOf({ title: 'Heat', originalTitle: 'heat ' }), null);
  assert.equal(originalTitleOf({ title: 'Heat', originalTitle: null }), null);
  assert.equal(originalTitleOf({ title: 'Heat', originalTitle: '  ' }), null);
  assert.equal(originalTitleOf({ title: 'Heat' }), null);
});

test('genreNames: names in the language, unknown ids left out', () => {
  assert.deepEqual(genreNames([18, 53], 'en'), ['Drama', 'Thriller']);
  assert.deepEqual(genreNames([18, 99999, 878], 'pl'), ['Dramat', 'Sci-Fi']);
  assert.deepEqual(genreNames(undefined, 'en'), []);
  assert.deepEqual(genreNames(null, 'en'), []);
});

test('peopleKey: director(s) for films, creator(s) for series, null when there is nobody', () => {
  assert.equal(peopleKey({ mediaType: 'movie', directors: ['Justine Triet'] }), 'detail.director');
  assert.equal(peopleKey({ mediaType: 'movie', directors: ['Lana Wachowski', 'Lilly Wachowski'] }), 'detail.directors');
  assert.equal(peopleKey({ mediaType: 'tv', directors: ['Dan Erickson'] }), 'detail.creator');
  assert.equal(peopleKey({ mediaType: 'tv', directors: ['A', 'B'] }), 'detail.creators');
  assert.equal(peopleKey({ mediaType: 'movie', directors: [] }), null);
  assert.equal(peopleKey({ mediaType: 'tv' }), null);
});

test('yearOf: a plausible whole year or null', () => {
  assert.equal(yearOf({ year: 2023 }), 2023);
  assert.equal(yearOf({ year: null }), null);
  assert.equal(yearOf({ year: 0 }), null);
  assert.equal(yearOf({ year: Number.NaN }), null);
  assert.equal(yearOf({}), null);
});

test('watchedDate: the day it was watched, in the language; null when not watched or unreadable', () => {
  assert.equal(watchedDate({ watchedAt: '2026-12-03T12:15:00.000Z' }, 'en'), '3 Dec 2026');
  assert.equal(watchedDate({ watchedAt: '2026-12-03T12:15:00.000Z' }, 'pl'), '3 gru 2026');
  assert.equal(watchedDate({ watchedAt: null }, 'en'), null);
  assert.equal(watchedDate({ watchedAt: 'yesterday' }, 'en'), null);
  assert.equal(watchedDate({}, 'pl'), null);
});
