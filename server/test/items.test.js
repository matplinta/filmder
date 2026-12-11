import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTags, cleanText, cleanCastInfo, validateItem, ValidationError } from '../items.js';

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
