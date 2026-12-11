import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTags, cleanText, cleanCastInfo, cleanRatings, cleanRtUrl, MAX_RT_URL, validateItem, ValidationError,
} from '../items.js';

test('normalizeTags', () => {
  assert.deepEqual(normalizeTags([' Mind-bending ', 'mind-bending', '', 'pętla czasowa']), ['Mind-bending', 'pętla czasowa']);
  assert.deepEqual(normalizeTags('nope'), []);
  assert.equal(normalizeTags(Array.from({ length: 30 }, (_, i) => 't' + i)).length, 20);
});

test('cleanText', () => {
  assert.equal(cleanText('  hi  '), 'hi'); assert.equal(cleanText('   '), null); assert.equal(cleanText(5), null);
  assert.equal(cleanText('x'.repeat(600)).length, 500);
});

test('validateItem fills empties and rejects bad rows', () => {
  const it = validateItem({ title: 'Soul', mediaType: 'movie', genres: 'x', junk: 1 });
  assert.deepEqual(it.genres, []); assert.equal(it.tmdbId, null); assert.equal(it.watchedAt, null);
  assert.ok(!('junk' in it)); assert.ok(it.addedAt);
  assert.throws(() => validateItem({ title: '', mediaType: 'movie' }), ValidationError);
  assert.throws(() => validateItem({ title: 'X', mediaType: 'film' }), ValidationError);
  assert.throws(() => validateItem(null), ValidationError);
});

test('validateItem bounds every whole-number field; out of range becomes empty', () => {
  const base = { title: 'Soul', mediaType: 'tv' };
  const cases = [
    // field, [accepted values], [values that become empty]
    ['year', [1800, 1987, 2200], [1799, 2201, 0, -5, 1e17, 1987.5]],
    ['runtimeMin', [1, 136, 100000], [0, 100001, 1e17, -1]],
    ['seasons', [1, 3, 1000], [0, 1001, 1e17]],
    ['tmdbId', [1, 603, 2147483647], [0, 2147483648, 1e17, -603]],
    ['tvdbId', [1, 371980, 2147483647], [0, 2147483648, 1e17]],
  ];
  for (const [field, good, bad] of cases) {
    for (const value of good) assert.equal(validateItem({ ...base, [field]: value })[field], value, `${field} ${value}`);
    for (const value of bad) assert.equal(validateItem({ ...base, [field]: value })[field], null, `${field} ${value}`);
  }
  assert.deepEqual(validateItem({ ...base, genres: [18, 0, 1e17, -1, 2147483648, 35] }).genres, [18, 35]);
  assert.equal(validateItem({ ...base, rating: 1e308 }).rating, null);
  assert.equal(validateItem({ ...base, rating: 11 }).rating, null);
  assert.equal(validateItem({ ...base, rating: 8.44 }).rating, 8.4);
});

// --- IMDb and Rotten Tomatoes ratings ---

test('validateItem: imdbRating 0–10 with one decimal, rtScore a whole 0–100, ratingsAt a timestamp; else null', () => {
  const base = { title: 'The Matrix', mediaType: 'movie', imdbId: 'tt0133093', rtUrl: null };
  const none = validateItem(base);
  assert.deepEqual([none.imdbRating, none.rtScore, none.ratingsAt], [null, null, null]);

  const full = validateItem({ ...base, imdbRating: 8.66, rtScore: 83, ratingsAt: '2026-12-11T10:00:00Z' });
  assert.deepEqual([full.imdbRating, full.rtScore, full.ratingsAt], [8.7, 83, '2026-12-11T10:00:00.000Z']);
  assert.equal(validateItem({ ...base, imdbRating: '7.25', rtScore: '91' }).imdbRating, 7.3);
  assert.equal(validateItem({ ...base, rtScore: '91' }).rtScore, 91);

  for (const value of [0, 10, 5.5]) assert.equal(validateItem({ ...base, imdbRating: value }).imdbRating, value);
  for (const value of [-0.1, 10.1, 1e308, 'N/A', '', null, [8], {}]) {
    assert.equal(validateItem({ ...base, imdbRating: value }).imdbRating, null, JSON.stringify(value));
  }
  for (const value of [0, 100, 83]) assert.equal(validateItem({ ...base, rtScore: value }).rtScore, value);
  for (const value of [-1, 101, 83.5, '83%', 'N/A', 1e17, null, [83]]) {
    assert.equal(validateItem({ ...base, rtScore: value }).rtScore, null, JSON.stringify(value));
  }
  for (const value of ['yesterday', '', 5, null]) {
    assert.equal(validateItem({ ...base, ratingsAt: value }).ratingsAt, null, JSON.stringify(value));
  }
});

test('a ratingsAt later than now is clamped to now, so it cannot hold off refreshes', () => {
  const now = Date.parse('2026-12-11T10:00:00.000Z');
  const clean = (ratingsAt) => cleanRatings({ imdbId: 'tt1', imdbRating: 7, rtUrl: null, ratingsAt }, { now }).ratingsAt;
  assert.equal(clean('2027-06-01T00:00:00Z'), '2026-12-11T10:00:00.000Z');
  assert.equal(clean('2026-12-11T10:00:00.001Z'), '2026-12-11T10:00:00.000Z');
  assert.equal(clean('2026-12-11T10:00:00.000Z'), '2026-12-11T10:00:00.000Z');
  assert.equal(clean('2026-12-01T00:00:00Z'), '2026-12-01T00:00:00.000Z');

  // validateItem (restore, import, seed) uses the real clock.
  const before = Date.now();
  const item = validateItem({ title: 'X', mediaType: 'movie', imdbId: 'tt1', rtUrl: null, ratingsAt: '2999-01-01T00:00:00Z' });
  const at = Date.parse(item.ratingsAt);
  assert.ok(at >= before && at <= Date.now(), item.ratingsAt);
});

test('validateItem: a title without an IMDb id never has ratings', () => {
  const item = validateItem({
    title: 'Kingsajz', mediaType: 'movie', imdbRating: 7, rtScore: 80,
    rtUrl: 'https://www.rottentomatoes.com/m/kingsajz', ratingsAt: '2026-12-11T10:00:00Z',
  });
  assert.deepEqual([item.imdbRating, item.rtScore, item.rtUrl, item.ratingsAt], [null, null, null, null]);
  const blank = validateItem({
    title: 'X', mediaType: 'tv', imdbId: '  ', imdbRating: 7, rtUrl: 'https://www.rottentomatoes.com/m/x', ratingsAt: '2026-12-11T10:00:00Z',
  });
  assert.deepEqual([blank.imdbRating, blank.rtUrl, blank.ratingsAt], [null, null, null]);
});

// --- Rotten Tomatoes page address ---

test('cleanRtUrl keeps an http or https address on rottentomatoes.com, as a normalised https URL', () => {
  for (const [input, expected] of [
    ['http://www.rottentomatoes.com/m/matrix', 'https://www.rottentomatoes.com/m/matrix'],
    ['http://rottentomatoes.com/m/matrix/', 'https://rottentomatoes.com/m/matrix/'],
    ['HTTP://www.rottentomatoes.com:80/m/matrix', 'https://www.rottentomatoes.com/m/matrix'],
    ['https://www.rottentomatoes.com:443/m/matrix', 'https://www.rottentomatoes.com/m/matrix'],
    ['https://www.rottentomatoes.com/m/matrix/', 'https://www.rottentomatoes.com/m/matrix/'],
    ['https://www.rottentomatoes.com/m/dune_part_two', 'https://www.rottentomatoes.com/m/dune_part_two'],
    ['https://rottentomatoes.com/tv/severance', 'https://rottentomatoes.com/tv/severance'],
    ['  https://WWW.RottenTomatoes.com/m/matrix  ', 'https://www.rottentomatoes.com/m/matrix'],
    ['https://www.rottentomatoes.com/m/am%C3%A9lie', 'https://www.rottentomatoes.com/m/am%C3%A9lie'],
  ]) {
    assert.equal(cleanRtUrl(input), expected, input);
  }
});

test('cleanRtUrl: anything else is null', () => {
  const long = `https://www.rottentomatoes.com/m/${'a'.repeat(300)}`;
  for (const input of [
    'N/A', '', '   ', null, undefined, 42, ['https://www.rottentomatoes.com/m/matrix'], {},
    'ftp://www.rottentomatoes.com/m/matrix',
    'ws://www.rottentomatoes.com/m/matrix',
    'http://www.rottentomatoes.com:443/m/matrix',
    'http://evil.example/m/matrix',
    'http://www.rottentomatoes.com.evil.example/m/matrix',
    'https://www.rottentomatoes.com.evil.example/m/matrix',
    'https://evil.example/www.rottentomatoes.com/m/matrix',
    'https://evilrottentomatoes.com/m/matrix',
    'https://editorial.rottentomatoes.com/m/matrix',
    'https://www.rottentomatoes.com@evil.example/m/matrix',
    'https://user:pass@www.rottentomatoes.com/m/matrix',
    'https://www.rottentomatoes.com:8443/m/matrix',
    'javascript:alert(1)//www.rottentomatoes.com',
    'data:text/html,https://www.rottentomatoes.com',
    '//www.rottentomatoes.com/m/matrix',
    '/m/matrix',
    'www.rottentomatoes.com/m/matrix',
    long,
  ]) {
    assert.equal(cleanRtUrl(input), null, JSON.stringify(input));
  }
  assert.ok(long.length > MAX_RT_URL);
  const atLimit = `https://www.rottentomatoes.com/m/${'a'.repeat(MAX_RT_URL - 'https://www.rottentomatoes.com/m/'.length)}`;
  assert.equal(cleanRtUrl(atLimit), atLimit, 'an address of exactly the limit is kept');
});

test('validateItem and cleanRatings clean rtUrl with the same rule', () => {
  const base = { title: 'The Matrix', mediaType: 'movie', imdbId: 'tt0133093' };
  assert.equal(validateItem(base).rtUrl, null);
  assert.equal(validateItem({ ...base, rtUrl: 'https://www.rottentomatoes.com/m/matrix/' }).rtUrl, 'https://www.rottentomatoes.com/m/matrix/');
  assert.equal(validateItem({ ...base, rtUrl: 'http://www.rottentomatoes.com/m/matrix' }).rtUrl, 'https://www.rottentomatoes.com/m/matrix');
  for (const rtUrl of ['N/A', 'http://evil.example/', 'https://evil.example/', 'javascript:alert(1)', 7]) {
    assert.equal(validateItem({ ...base, rtUrl }).rtUrl, null, JSON.stringify(rtUrl));
  }
  assert.deepEqual(
    cleanRatings({ imdbId: 'tt1', imdbRating: 7, rtScore: 70, rtUrl: 'https://www.rottentomatoes.com/m/x', ratingsAt: null }),
    { imdbRating: 7, rtScore: 70, rtUrl: 'https://www.rottentomatoes.com/m/x', ratingsAt: null },
  );
  assert.equal(cleanRatings({ imdbId: 'tt1', rtUrl: 'https://evil.example/' }).rtUrl, null);
});

test('ratings without an rtUrl key (a backup from before 0.4.0) are kept but due again: ratingsAt null', () => {
  const at = '2026-12-01T10:00:00Z';
  const old = validateItem({ title: 'The Matrix', mediaType: 'movie', imdbId: 'tt0133093', imdbRating: 8.7, rtScore: 83, ratingsAt: at });
  assert.deepEqual([old.imdbRating, old.rtScore, old.rtUrl, old.ratingsAt], [8.7, 83, null, null]);
  const undef = validateItem({ title: 'X', mediaType: 'movie', imdbId: 'tt1', imdbRating: 7, rtUrl: undefined, ratingsAt: at });
  assert.equal(undef.ratingsAt, null, 'undefined counts as absent');

  // An explicit null means "asked, no address": ratingsAt stands.
  const none = validateItem({ title: 'X', mediaType: 'movie', imdbId: 'tt1', imdbRating: 7, rtUrl: null, ratingsAt: at });
  assert.deepEqual([none.imdbRating, none.rtUrl, none.ratingsAt], [7, null, '2026-12-01T10:00:00.000Z']);
  // So does an address that is cleaned away (it was there, just not usable).
  const junk = validateItem({ title: 'X', mediaType: 'movie', imdbId: 'tt1', rtUrl: 'https://evil.example/', ratingsAt: at });
  assert.deepEqual([junk.rtUrl, junk.ratingsAt], [null, '2026-12-01T10:00:00.000Z']);
  assert.equal(cleanRatings({ imdbId: 'tt1', imdbRating: 7, ratingsAt: at }).ratingsAt, null);
  assert.equal(cleanRatings({ imdbId: 'tt1', imdbRating: 7, rtUrl: null, ratingsAt: at }).ratingsAt, '2026-12-01T10:00:00.000Z');
});

// --- Cast with roles and photos ---

test('cleanCastInfo: null unless a list; names required, cut and de-duplicated; at most 6', () => {
  for (const input of [undefined, null, 'Keanu', { name: 'Keanu' }, 5]) assert.equal(cleanCastInfo(input), null);
  assert.deepEqual(cleanCastInfo([]), []);

  const cleaned = cleanCastInfo([
    { name: '  Keanu Reeves ', character: ' Neo ', photoPath: '/keanu.jpg' },
    { name: '', character: 'Nobody', photoPath: '/x.jpg' },
    { character: 'No name' },
    null,
    'Laurence Fishburne',
    ['Carrie-Anne Moss'],
    { name: 'Keanu Reeves', character: 'Again', photoPath: '/again.jpg' },
    { name: 'Laurence Fishburne', character: '', photoPath: null },
    { name: 'n'.repeat(250), character: 'c'.repeat(250), photoPath: 7 },
  ]);
  assert.deepEqual(cleaned, [
    { name: 'Keanu Reeves', character: 'Neo', photoPath: '/keanu.jpg' },
    { name: 'Laurence Fishburne', character: null, photoPath: null },
    { name: 'n'.repeat(200), character: 'c'.repeat(200), photoPath: null },
  ]);

  const many = Array.from({ length: 9 }, (_, i) => ({ name: `Actor ${i}` }));
  assert.deepEqual(cleanCastInfo(many).map((c) => c.name), ['Actor 0', 'Actor 1', 'Actor 2', 'Actor 3', 'Actor 4', 'Actor 5']);
  assert.deepEqual(Object.keys(cleanCastInfo(many)[0]), ['name', 'character', 'photoPath']);
});

test('cleanCastInfo keeps only photo paths shaped like a TMDB image path', () => {
  const photo = (photoPath) => cleanCastInfo([{ name: 'A', photoPath }])[0].photoPath;
  assert.equal(photo('/abc.jpg'), '/abc.jpg');
  assert.equal(photo(' /abc.jpg '), '/abc.jpg');
  for (const bad of [
    'abc.jpg', '/', '/a/b.jpg', '//evil.example/x.jpg', '/a b.jpg', '/a\tb.jpg', '/..', '/a..jpg',
    'https://image.tmdb.org/t/p/w185/abc.jpg', `/${'a'.repeat(200)}.jpg`, '', null, 5, ['/abc.jpg'],
  ]) {
    assert.equal(photo(bad), null, JSON.stringify(bad));
  }
});

test('validateItem: castInfo is null unless a list, and when it has entries cast is exactly its names', () => {
  const base = { title: 'The Matrix', mediaType: 'movie' };
  const plain = validateItem({ ...base, cast: ['Keanu Reeves', 'Laurence Fishburne'] });
  assert.equal(plain.castInfo, null);
  assert.deepEqual(plain.cast, ['Keanu Reeves', 'Laurence Fishburne']);
  assert.equal(validateItem({ ...base, castInfo: 'x' }).castInfo, null);

  const full = validateItem({
    ...base,
    cast: ['Someone Else', 'Keanu Reeves'],
    castInfo: [
      { name: 'Keanu Reeves', character: 'Neo', photoPath: '/k.jpg' },
      { name: 'Carrie-Anne Moss', character: 'Trinity', photoPath: '/c/../x.jpg' },
    ],
  });
  assert.deepEqual(full.castInfo, [
    { name: 'Keanu Reeves', character: 'Neo', photoPath: '/k.jpg' },
    { name: 'Carrie-Anne Moss', character: 'Trinity', photoPath: null },
  ]);
  assert.deepEqual(full.cast, ['Keanu Reeves', 'Carrie-Anne Moss'], 'cast follows castInfo');

  const fetchedEmpty = validateItem({ ...base, cast: ['Keanu Reeves', ''], castInfo: [] });
  assert.deepEqual(fetchedEmpty.castInfo, []);
  assert.deepEqual(fetchedEmpty.cast, ['Keanu Reeves'], 'an empty castInfo keeps the names');

  const onlyNameless = validateItem({ ...base, cast: ['Keanu Reeves'], castInfo: [{ character: 'Neo' }] });
  assert.deepEqual(onlyNameless.castInfo, []);
  assert.deepEqual(onlyNameless.cast, ['Keanu Reeves']);
});
