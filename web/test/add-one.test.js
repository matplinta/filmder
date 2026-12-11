import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_QUERY, searchTerm, candidateKey, listIndex, listedId, unknownToList, needsRefresh, withListed,
  uniqueCandidates, parseYear,
} from '../src/lib/add-one.js';

const candidate = (tmdbId, mediaType = 'movie', existingId = null) => ({
  tmdbId, mediaType, title: `T${tmdbId}`, originalTitle: null, year: 2000, posterPath: null, existingId,
});

test('searchTerm: trimmed text of at least two characters, otherwise null', () => {
  assert.equal(MIN_QUERY, 2);
  assert.equal(searchTerm(''), null);
  assert.equal(searchTerm('  m  '), null);
  assert.equal(searchTerm(null), null);
  assert.equal(searchTerm(undefined), null);
  assert.equal(searchTerm('ma'), 'ma');
  assert.equal(searchTerm('  the matrix '), 'the matrix');
});

test('candidateKey tells films and series with the same id apart', () => {
  assert.equal(candidateKey(candidate(603)), 'movie:603');
  assert.notEqual(candidateKey(candidate(603, 'movie')), candidateKey(candidate(603, 'tv')));
});

const ITEMS = [
  { id: 7, tmdbId: 603, mediaType: 'movie' },
  { id: 8, tmdbId: 1399, mediaType: 'tv' },
  { id: 9, tmdbId: null, mediaType: 'movie' }, // unmatched entry
];

test('listedId: a title the list has is listed, whatever the answer said', () => {
  for (const checked of [false, true]) {
    const view = listIndex(ITEMS, { checked });
    assert.equal(listedId(candidate(603), view), 7);
    assert.equal(listedId(candidate(1399, 'tv'), view), 8);
    // Added a moment ago: the answer said nothing, the list has it.
    assert.equal(listedId(candidate(603, 'movie', null), view), 7);
    // The same id as a film is another title.
    assert.equal(listedId(candidate(1399, 'movie'), view), null);
  }
});

test('listedId: a title only the server reports counts as listed until the list is refreshed', () => {
  // Added on another device since this device last loaded the list.
  const before = listIndex(ITEMS);
  assert.equal(before.checked, false);
  assert.equal(listedId(candidate(42, 'movie', 12), before), 12);
  // The refresh brought it in: listed, under the list's id.
  const after = listIndex([...ITEMS, { id: 12, tmdbId: 42, mediaType: 'movie' }], { checked: true });
  assert.equal(listedId(candidate(42, 'movie', 12), after), 12);
});

test('listedId: a title the server reports but the refreshed list has lost is new again', () => {
  // Deleted a moment ago: the answer still says 12; after the refresh the list decides.
  const view = listIndex(ITEMS, { checked: true });
  assert.equal(listedId(candidate(42, 'movie', 12), view), null);
  // A malformed server id never counts.
  assert.equal(listedId(candidate(43, 'movie', 'x'), listIndex(ITEMS)), null);
});

test('needsRefresh / unknownToList: only titles the server reports and the list does not know', () => {
  const view = listIndex(ITEMS);
  const answer = [candidate(603, 'movie', 7), candidate(42, 'movie', 12), candidate(5), candidate(44, 'tv', 13)];
  assert.deepEqual(unknownToList(answer, view).map(candidateKey), ['movie:42', 'tv:44']);
  assert.equal(needsRefresh(answer, view), true);
  // Nothing unknown: no refresh.
  assert.equal(needsRefresh([candidate(603, 'movie', 7), candidate(5)], view), false);
  assert.equal(needsRefresh([], view), false);
  assert.equal(needsRefresh(undefined, view), false);
});

test('needsRefresh: also when the answer says a title the list has is no longer listed', () => {
  // Deleted on another device: the server's answer says "not listed", this device's list still
  // has it. Without a refresh it would show as "On your list" and open a title that is gone.
  const view = listIndex(ITEMS);
  assert.equal(needsRefresh([candidate(603, 'movie', null)], view), true);
  assert.equal(needsRefresh([candidate(1399, 'tv', null), candidate(5)], view), true);
  // The answer agrees with the list: no refresh.
  assert.equal(needsRefresh([candidate(603, 'movie', 7), candidate(1399, 'tv', 8), candidate(5)], view), false);
  // An answer that does not say (no existingId at all) is not a disagreement.
  const { existingId, ...silent } = candidate(603, 'movie');
  assert.equal(needsRefresh([silent], view), false);
  // unknownToList still lists only titles the list lacks.
  assert.deepEqual(unknownToList([candidate(603, 'movie', null)], view), []);
});

test('withListed rewrites existingId on copies and leaves the input alone', () => {
  const input = [candidate(603), candidate(42, 'movie', 12), candidate(5)];
  assert.deepEqual(withListed(input, listIndex(ITEMS)).map((c) => c.existingId), [7, 12, null]);
  const out = withListed(input, listIndex(ITEMS, { checked: true }));
  assert.deepEqual(out.map((c) => c.existingId), [7, null, null]);
  assert.deepEqual(input.map((c) => c.existingId), [null, 12, null]);
  assert.equal(out[0].title, 'T603');
  assert.deepEqual(withListed(undefined, listIndex([])), []);
});

test('uniqueCandidates keeps the first of each title and drops malformed entries', () => {
  const list = [candidate(1), candidate(2), candidate(1), candidate(1, 'tv'), null, { title: 'x' }, candidate(2)];
  assert.deepEqual(uniqueCandidates(list).map(candidateKey), ['movie:1', 'movie:2', 'tv:1']);
  assert.deepEqual(uniqueCandidates(undefined), []);
});

test('parseYear: empty is no year; a plausible whole year is kept; anything else is invalid', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  assert.deepEqual(parseYear('', now), { ok: true, year: null });
  assert.deepEqual(parseYear('   ', now), { ok: true, year: null });
  assert.deepEqual(parseYear(null, now), { ok: true, year: null });
  assert.deepEqual(parseYear(' 1999 ', now), { ok: true, year: 1999 });
  assert.deepEqual(parseYear(2023, now), { ok: true, year: 2023 });
  assert.deepEqual(parseYear('1880', now), { ok: true, year: 1880 });
  assert.deepEqual(parseYear('2036', now), { ok: true, year: 2036 });
  for (const bad of ['1879', '2037', '99', '19 99', '2000.5', 'abcd', '-2000', '1e3']) {
    assert.deepEqual(parseYear(bad, now), { ok: false }, bad);
  }
});
