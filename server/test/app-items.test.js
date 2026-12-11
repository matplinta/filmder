import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TmdbError } from '../tmdb.js';
import { OmdbError } from '../omdb.js';
import { getItem, listItems } from '../db.js';
import { setup, fakeOmdb, KEY, OMDB_KEY, RATINGS, PROVIDERS, CAST_INFO } from './helpers.js';

const matrix = { 'movie:603': { title: 'The Matrix', year: 1999 } };

/** Adds a TMDB title through the API and returns the created item. */
async function add(api, body) {
  const res = await api('POST', '/api/items', body);
  assert.equal(res.status, 201, res.text);
  return res.body.item;
}

function assertError(res, status, code) {
  assert.equal(res.status, status, res.text);
  assert.equal(res.body.error, code);
  assert.equal(typeof res.body.message, 'string');
  assert.ok(res.body.message.length > 0);
}

test('add by TMDB id stores metadata and user fields', async () => {
  const { api, db, tmdb } = setup({ metadata: matrix });
  const res = await api('POST', '/api/items', {
    tmdbId: 603,
    mediaType: 'movie',
    note: '  with popcorn  ',
    tags: [' sci-fi ', 'Sci-Fi', '', 'classic'],
    premise: '  Red pill or blue pill.  ',
  });

  assert.equal(res.status, 201, res.text);
  const { item } = res.body;
  assert.equal(typeof item.id, 'number');
  assert.equal(item.tmdbId, 603);
  assert.equal(item.mediaType, 'movie');
  assert.equal(item.title, 'The Matrix');
  assert.equal(item.year, 1999);
  assert.equal(item.imdbId, 'tt603');
  assert.equal(item.posterPath, '/poster-603.jpg');
  assert.deepEqual(item.cast, ['Actor One', 'Actor Two']);
  assert.equal(item.note, 'with popcorn');
  assert.deepEqual(item.tags, ['sci-fi', 'classic']);
  assert.equal(item.premise, 'Red pill or blue pill.');
  assert.equal(item.watchedAt, null);
  assert.ok(!Number.isNaN(Date.parse(item.addedAt)));
  assert.deepEqual(getItem(db, item.id), item);
  assert.deepEqual(tmdb.calls, [['details', 603, 'movie']]);

  const list = await api('GET', '/api/items');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body, { items: [item] });
});

test('add cuts note and premise at the same limits as stored items', async () => {
  const { api } = setup();
  const item = await add(api, { tmdbId: 1, mediaType: 'tv', note: 'n'.repeat(2500), premise: 'p'.repeat(800) });
  assert.equal(item.note.length, 2000);
  assert.equal(item.premise.length, 500);
});

test('adding the same title twice is 409 with the existing item', async () => {
  const { api, db, tmdb } = setup({ metadata: matrix });
  const first = await add(api, { tmdbId: 603, mediaType: 'movie', note: 'first' });

  const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie', note: 'second' });

  assertError(res, 409, 'duplicate');
  assert.deepEqual(res.body.item, first);
  assert.deepEqual(listItems(db), [first]);
  assert.equal(tmdb.calls.length, 1, 'the duplicate is caught before asking TMDB');
});

test('add when TMDB is down is 502 and nothing is stored', async () => {
  const { api, db, tmdb } = setup();
  tmdb.fail(new TmdbError('unavailable', 'TMDB could not be reached (TypeError)'));

  const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie' });

  assertError(res, 502, 'tmdb_unavailable');
  assert.deepEqual(listItems(db), []);
});

test('add without a configured key is 503 tmdb_not_configured', async () => {
  const { api, db, tmdb } = setup({ env: {} });
  tmdb.fail(new TmdbError('not_configured', 'TMDB is not configured (TMDB_API_KEY is not set)'));

  const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie' });

  assertError(res, 503, 'tmdb_not_configured');
  assert.deepEqual(listItems(db), []);
});

test('add of an id TMDB does not know is 404 tmdb_not_found, also when TMDB sends no title', async () => {
  const { api, db, tmdb } = setup({ metadata: { 'movie:7': { title: '' } } });

  const untitled = await api('POST', '/api/items', { tmdbId: 7, mediaType: 'movie' });
  assertError(untitled, 404, 'tmdb_not_found');

  tmdb.fail(new TmdbError('not_found', 'TMDB has no such title'));
  const missing = await api('POST', '/api/items', { tmdbId: 8, mediaType: 'movie' });
  assertError(missing, 404, 'tmdb_not_found');

  assert.deepEqual(listItems(db), []);
});

test('malformed metadata from TMDB is 502 tmdb_unavailable, not 400, for add and rematch', async () => {
  const { api, db } = setup({ metadata: { 'movie:5': { mediaType: 'film' } } });

  assertError(await api('POST', '/api/items', { tmdbId: 5, mediaType: 'movie' }), 502, 'tmdb_unavailable');
  assert.deepEqual(listItems(db), []);

  const item = await add(api, { tmdbId: 1, mediaType: 'movie' });
  assertError(await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 5, mediaType: 'movie' }), 502, 'tmdb_unavailable');
  assert.deepEqual(getItem(db, item.id), item);
});

test('add with bad body is 400', async () => {
  const { api, db, tmdb } = setup();

  assertError(await api('POST', '/api/items', { mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', '/api/items', { tmdbId: 603, mediaType: 'film' }), 400, 'invalid');
  assertError(await api('POST', '/api/items', { tmdbId: 'abc', mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', '/api/items', { tmdbId: -3, mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie', tags: 'sci-fi' }), 400, 'invalid');
  assertError(await api('POST', '/api/items', 'not json'), 400, 'invalid');
  assertError(await api('POST', '/api/items', '[1, 2]'), 400, 'invalid');
  assertError(await api('POST', '/api/items', ''), 400, 'invalid');
  assertError(await api('POST', '/api/items'), 415, 'unsupported_media_type');

  assert.deepEqual(tmdb.calls, []);
  assert.deepEqual(listItems(db), []);
});

test('custom entry has no tmdbId and never calls TMDB', async () => {
  const { api, db, tmdb } = setup();

  const res = await api('POST', '/api/items/custom', {
    title: '  Kingsajz  ',
    mediaType: 'movie',
    year: 1987,
    note: ' VHS only ',
    tags: ['polish', 'Polish', 'comedy'],
    premise: ' Krasnoludki. ',
  });

  assert.equal(res.status, 201, res.text);
  const { item } = res.body;
  assert.equal(item.tmdbId, null);
  assert.equal(item.mediaType, 'movie');
  assert.equal(item.title, 'Kingsajz');
  assert.equal(item.year, 1987);
  assert.equal(item.note, 'VHS only');
  assert.deepEqual(item.tags, ['polish', 'comedy']);
  assert.equal(item.premise, 'Krasnoludki.');
  assert.equal(item.posterPath, null);
  assert.equal(item.watchedAt, null);
  assert.deepEqual(getItem(db, item.id), item);
  assert.deepEqual(tmdb.calls, []);
});

test('custom entry without a title is 400', async () => {
  const { api, db } = setup();

  assertError(await api('POST', '/api/items/custom', { mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', '/api/items/custom', { title: '   ', mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', '/api/items/custom', { title: 'Kingsajz', mediaType: 'film' }), 400, 'invalid');
  assertError(await api('POST', '/api/items/custom', 'not json'), 400, 'invalid');

  assert.deepEqual(listItems(db), []);
});

test('custom entry year: omitted or null is no year; anything but a whole number 1800–2200 is 400', async () => {
  const { api, db } = setup();

  const none = await api('POST', '/api/items/custom', { title: 'No year', mediaType: 'movie' });
  assert.equal(none.status, 201, none.text);
  assert.equal(none.body.item.year, null);
  const nullYear = await api('POST', '/api/items/custom', { title: 'Null year', mediaType: 'tv', year: null });
  assert.equal(nullYear.status, 201, nullYear.text);
  assert.equal(nullYear.body.item.year, null);
  for (const year of [1800, 2200]) {
    const res = await api('POST', '/api/items/custom', { title: `Year ${year}`, mediaType: 'movie', year });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.body.item.year, year);
  }
  const before = listItems(db);

  for (const year of [1e17, 1799, 2201, 0, -1987, 1987.5, '1987', 'soon', true, [1987], {}]) {
    assertError(await api('POST', '/api/items/custom', { title: 'Bad year', mediaType: 'movie', year }), 400, 'invalid');
  }
  assert.deepEqual(listItems(db), before);
});

test('an out-of-range number is never stored, and the list stays readable', async () => {
  const { api, db } = setup();
  const huge = 1e17;

  const restored = await api('POST', '/api/items/restore', {
    item: { title: 'Huge', mediaType: 'tv', year: huge, runtimeMin: huge, seasons: huge, tmdbId: huge, tvdbId: huge },
  });
  assert.equal(restored.status, 201, restored.text);
  for (const field of ['year', 'runtimeMin', 'seasons', 'tmdbId', 'tvdbId']) {
    assert.equal(restored.body.item[field], null, field);
  }

  const imported = await api('POST', '/api/import', {
    app: 'filmder', format: 1, items: [{ title: 'Imported', mediaType: 'movie', year: huge, runtimeMin: huge, tmdbId: 5 }],
  });
  assert.equal(imported.status, 200, imported.text);
  assert.deepEqual(listItems(db).map((i) => [i.title, i.year, i.runtimeMin, i.tmdbId]), [['Imported', null, null, 5]]);

  await api('POST', '/api/items/custom', { title: 'Custom', mediaType: 'movie', year: huge });
  const list = await api('GET', '/api/items');
  assert.equal(list.status, 200, list.text);
  assert.equal(list.body.items.length, 1);
  assert.equal((await api('GET', '/api/export')).status, 200);
});

test('PATCH watched true then false sets and clears watchedAt', async () => {
  const { api, db } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  const before = Date.now();
  const watched = await api('PATCH', `/api/items/${item.id}`, { watched: true });
  const after = Date.now();
  assert.equal(watched.status, 200, watched.text);
  const at = Date.parse(watched.body.item.watchedAt);
  assert.ok(at >= before && at <= after, `watchedAt ${watched.body.item.watchedAt} is now`);
  assert.deepEqual(getItem(db, item.id), watched.body.item);

  const unwatched = await api('PATCH', `/api/items/${item.id}`, { watched: false });
  assert.equal(unwatched.status, 200, unwatched.text);
  assert.equal(unwatched.body.item.watchedAt, null);
  assert.equal(getItem(db, item.id).watchedAt, null);
});

test('PATCH watched true on a title already watched keeps the original watchedAt', async () => {
  const { api, db } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  const first = (await api('PATCH', `/api/items/${item.id}`, { watched: true })).body.item;
  await new Promise((resolve) => setTimeout(resolve, 5));

  const again = await api('PATCH', `/api/items/${item.id}`, { watched: true, note: 'seen twice' });

  assert.equal(again.status, 200, again.text);
  assert.equal(again.body.item.watchedAt, first.watchedAt);
  assert.equal(again.body.item.note, 'seen twice');
  assert.equal(getItem(db, item.id).watchedAt, first.watchedAt);

  const cleared = await api('PATCH', `/api/items/${item.id}`, { watched: false });
  assert.equal(cleared.body.item.watchedAt, null);
});

test('PATCH note/tags/premise cleans values; empty note becomes null', async () => {
  const { api } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie', note: 'old note', tags: ['old'], premise: 'old' });

  const res = await api('PATCH', `/api/items/${item.id}`, {
    note: '  new note  ',
    tags: [' a ', 'A', 'b', ''],
    premise: '  new premise  ',
  });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.item.note, 'new note');
  assert.deepEqual(res.body.item.tags, ['a', 'b']);
  assert.equal(res.body.item.premise, 'new premise');
  assert.equal(res.body.item.title, item.title);
  assert.equal(res.body.item.addedAt, item.addedAt);

  const cleared = await api('PATCH', `/api/items/${item.id}`, { note: '   ' });
  assert.equal(cleared.status, 200, cleared.text);
  assert.equal(cleared.body.item.note, null);
  assert.equal(cleared.body.item.premise, 'new premise', 'fields not sent are left alone');
  assert.deepEqual(cleared.body.item.tags, ['a', 'b']);

  const long = await api('PATCH', `/api/items/${item.id}`, { note: 'n'.repeat(2500), premise: 'p'.repeat(800), tags: [] });
  assert.equal(long.body.item.note.length, 2000);
  assert.equal(long.body.item.premise.length, 500);
  assert.deepEqual(long.body.item.tags, []);

  const nulls = await api('PATCH', `/api/items/${item.id}`, { note: null, premise: null });
  assert.equal(nulls.body.item.note, null);
  assert.equal(nulls.body.item.premise, null);
});

test('PATCH with wrong types, nothing to change or a non-JSON body is 400 and changes nothing', async () => {
  const { api, db } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie', note: 'keep' });
  const path = `/api/items/${item.id}`;

  assertError(await api('PATCH', path, { watched: 'yes' }), 400, 'invalid');
  assertError(await api('PATCH', path, { note: 42 }), 400, 'invalid');
  assertError(await api('PATCH', path, { tags: 'a, b' }), 400, 'invalid');
  assertError(await api('PATCH', path, { premise: ['x'] }), 400, 'invalid');
  assertError(await api('PATCH', path, {}), 400, 'invalid');
  assertError(await api('PATCH', path, 'not json'), 400, 'invalid');

  assert.deepEqual(getItem(db, item.id), item);
});

test('PATCH, DELETE, rematch and providers on a missing id are 404 not_found', async () => {
  const { api, tmdb } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assert.equal((await api('DELETE', `/api/items/${item.id}`)).status, 204);
  tmdb.calls.length = 0;

  assertError(await api('PATCH', `/api/items/${item.id}`, { watched: true }), 404, 'not_found');
  assertError(await api('DELETE', `/api/items/${item.id}`), 404, 'not_found');
  assertError(await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 604, mediaType: 'movie' }), 404, 'not_found');
  assertError(await api('GET', `/api/items/${item.id}/providers`), 404, 'not_found');

  assert.deepEqual(tmdb.calls, [], 'TMDB is not asked about a title that is gone');
});

test('PATCH on id "abc" is 404', async () => {
  const { api } = setup();
  await add(api, { tmdbId: 603, mediaType: 'movie' });

  assertError(await api('PATCH', '/api/items/abc', { watched: true }), 404, 'not_found');
  assertError(await api('PATCH', '/api/items/1.0', { watched: true }), 404, 'not_found');
  assertError(await api('DELETE', '/api/items/abc'), 404, 'not_found');
  assertError(await api('GET', '/api/items/abc/providers'), 404, 'not_found');
  assertError(await api('POST', '/api/items/abc/rematch', { tmdbId: 1, mediaType: 'movie' }), 404, 'not_found');
});

test('DELETE then GET /api/items no longer lists it', async () => {
  const { api } = setup();
  const keep = await add(api, { tmdbId: 1, mediaType: 'movie' });
  const gone = await add(api, { tmdbId: 2, mediaType: 'movie' });

  const res = await api('DELETE', `/api/items/${gone.id}`);
  assert.equal(res.status, 204);
  assert.equal(res.text, '');

  const list = await api('GET', '/api/items');
  assert.deepEqual(list.body.items.map((i) => i.id), [keep.id]);
});

test('restore brings back a deleted item with its id, watchedAt, tags and addedAt', async () => {
  const { api, db, tmdb } = setup({ metadata: matrix });
  const added = await add(api, { tmdbId: 603, mediaType: 'movie', note: 'n', tags: ['x', 'y'], premise: 'p' });
  const original = (await api('PATCH', `/api/items/${added.id}`, { watched: true })).body.item;
  assert.equal((await api('DELETE', `/api/items/${original.id}`)).status, 204);
  tmdb.calls.length = 0;

  const res = await api('POST', '/api/items/restore', { item: original });

  assert.equal(res.status, 201, res.text);
  assert.deepEqual(res.body.item, original);
  assert.ok(res.body.item.watchedAt);
  assert.deepEqual(getItem(db, original.id), original);
  assert.deepEqual(tmdb.calls, []);
});

test('restore falls back to a new id when the old one is taken, missing or not a valid id', async () => {
  const { api, db } = setup();
  const first = await add(api, { tmdbId: 1, mediaType: 'movie' });
  let lastId = first.id;
  const cases = [
    ['taken', first.id], ['missing', undefined], ['null', null], ['negative', -3], ['zero', 0],
    ['fraction', 1.5], ['text', String(first.id)], ['never issued', 999], ['huge', 1e17],
  ];
  for (const [name, id] of cases) {
    const item = { title: `Restored ${name}`, mediaType: 'movie', tags: ['t'], addedAt: '2020-01-01T00:00:00.000Z' };
    if (id !== undefined) item.id = id;
    const res = await api('POST', '/api/items/restore', { item });
    assert.equal(res.status, 201, `${name}: ${res.text}`);
    assert.equal(res.body.item.id, lastId + 1, name);
    assert.equal(res.body.item.addedAt, '2020-01-01T00:00:00.000Z', name);
    lastId = res.body.item.id;
  }
  assert.equal(listItems(db).length, cases.length + 1);
});

test('restoring the newest title with its id does not disturb the id sequence', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 1, mediaType: 'movie' });
  const newest = await add(api, { tmdbId: 2, mediaType: 'movie', note: 'n' });
  assert.equal((await api('DELETE', `/api/items/${newest.id}`)).status, 204);

  const restored = await api('POST', '/api/items/restore', { item: newest });
  assert.equal(restored.status, 201, restored.text);
  assert.equal(restored.body.item.id, newest.id);

  const fresh = await add(api, { tmdbId: 3, mediaType: 'movie' });
  assert.ok(fresh.id > newest.id, `new title id ${fresh.id} is above ${newest.id}`);
  assert.deepEqual(listItems(db).map((i) => i.id), [newest.id - 1, newest.id, fresh.id]);
});

test('restore of a title still on the list is 409; a malformed item is 400', async () => {
  const { api, db } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  const dup = await api('POST', '/api/items/restore', { item });
  assertError(dup, 409, 'duplicate');
  assert.deepEqual(dup.body.item, item);

  assertError(await api('POST', '/api/items/restore', {}), 400, 'invalid');
  assertError(await api('POST', '/api/items/restore', { item: { mediaType: 'movie' } }), 400, 'invalid');
  assertError(await api('POST', '/api/items/restore', { item: { title: 'X', mediaType: 'book' } }), 400, 'invalid');
  assertError(await api('POST', '/api/items/restore', 'not json'), 400, 'invalid');

  assert.deepEqual(listItems(db), [item]);
});

test('rematch replaces metadata and keeps premise, note, tags, watchedAt', async () => {
  const { api, db, tmdb } = setup({
    metadata: { ...matrix, 'tv:1399': { title: 'Game of Thrones', year: 2011, posterPath: null, cast: [] } },
  });
  const added = await add(api, { tmdbId: 603, mediaType: 'movie', note: 'n', tags: ['t'], premise: 'p' });
  const before = (await api('PATCH', `/api/items/${added.id}`, { watched: true })).body.item;
  tmdb.calls.length = 0;

  const res = await api('POST', `/api/items/${before.id}/rematch`, { tmdbId: 1399, mediaType: 'tv' });

  assert.equal(res.status, 200, res.text);
  const { item } = res.body;
  assert.deepEqual(tmdb.calls, [['details', 1399, 'tv']]);
  assert.equal(item.id, before.id);
  assert.equal(item.tmdbId, 1399);
  assert.equal(item.mediaType, 'tv');
  assert.equal(item.title, 'Game of Thrones');
  assert.equal(item.year, 2011);
  assert.equal(item.posterPath, null);
  assert.deepEqual(item.cast, []);
  assert.equal(item.tvdbId, 2399);
  assert.equal(item.runtimeMin, null);
  assert.equal(item.seasons, 2);
  assert.equal(item.premise, before.premise);
  assert.equal(item.note, before.note);
  assert.deepEqual(item.tags, before.tags);
  assert.equal(item.watchedAt, before.watchedAt);
  assert.equal(item.addedAt, before.addedAt);
  assert.deepEqual(getItem(db, item.id), item);
});

test('rematch gives an unmatched custom entry its TMDB metadata', async () => {
  const { api } = setup({ metadata: matrix });
  const custom = (await api('POST', '/api/items/custom', { title: 'matrix?', mediaType: 'movie', note: 'n' })).body.item;

  const res = await api('POST', `/api/items/${custom.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });

  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.item.tmdbId, 603);
  assert.equal(res.body.item.title, 'The Matrix');
  assert.equal(res.body.item.note, 'n');
});

test('rematch to a title another entry already has is 409', async () => {
  const { api, db, tmdb } = setup();
  const taken = await add(api, { tmdbId: 1, mediaType: 'movie' });
  const other = await add(api, { tmdbId: 2, mediaType: 'movie' });
  tmdb.calls.length = 0;

  const res = await api('POST', `/api/items/${other.id}/rematch`, { tmdbId: 1, mediaType: 'movie' });

  assertError(res, 409, 'duplicate');
  assert.deepEqual(res.body.item, taken);
  assert.deepEqual(getItem(db, other.id), other);
  assert.deepEqual(tmdb.calls, []);

  const self = await api('POST', `/api/items/${other.id}/rematch`, { tmdbId: 2, mediaType: 'movie' });
  assert.equal(self.status, 200, 'rematching to its own title refreshes it');
});

test('rematch with a bad body is 400 and TMDB failures map as for add', async () => {
  const { api, db, tmdb } = setup({ metadata: { 'movie:9': { title: '' } } });
  const item = await add(api, { tmdbId: 1, mediaType: 'movie' });
  const path = `/api/items/${item.id}/rematch`;

  assertError(await api('POST', path, { mediaType: 'movie' }), 400, 'invalid');
  assertError(await api('POST', path, { tmdbId: 2, mediaType: 'film' }), 400, 'invalid');
  assertError(await api('POST', path, 'not json'), 400, 'invalid');
  assertError(await api('POST', path, { tmdbId: 9, mediaType: 'movie' }), 404, 'tmdb_not_found');

  tmdb.fail(new TmdbError('unavailable', 'TMDB answered with HTTP 500'));
  assertError(await api('POST', path, { tmdbId: 2, mediaType: 'movie' }), 502, 'tmdb_unavailable');
  tmdb.fail(new TmdbError('not_configured', 'TMDB is not configured'));
  assertError(await api('POST', path, { tmdbId: 2, mediaType: 'movie' }), 503, 'tmdb_not_configured');

  assert.deepEqual(getItem(db, item.id), item);
});

test('providers passes the configured region and returns the mapped object', async () => {
  const { api, tmdb } = setup({ env: { TMDB_API_KEY: KEY, WATCH_REGION: 'de' } });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  tmdb.calls.length = 0;

  const res = await api('GET', `/api/items/${item.id}/providers`);

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { providers: PROVIDERS });
  assert.deepEqual(tmdb.calls, [['providers', 603, 'movie', 'DE']]);
});

test('providers is null when TMDB has nothing for the region, and maps TMDB failures', async () => {
  const { api, tmdb } = setup({ providers: null });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  const res = await api('GET', `/api/items/${item.id}/providers`);
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { providers: null });

  tmdb.fail(new TmdbError('unavailable', 'TMDB could not be reached (TimeoutError)'));
  assertError(await api('GET', `/api/items/${item.id}/providers`), 502, 'tmdb_unavailable');
});

test('providers for an unmatched entry is null without calling TMDB', async () => {
  const { api, tmdb } = setup();
  const custom = (await api('POST', '/api/items/custom', { title: 'Kingsajz', mediaType: 'movie' })).body.item;

  const res = await api('GET', `/api/items/${custom.id}/providers`);

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { providers: null });
  assert.deepEqual(tmdb.calls, []);
});

test('config exposes URLs, region, version, build, tmdbConfigured, omdbConfigured and never a key', async () => {
  const { api, config } = setup({
    env: {
      TMDB_API_KEY: KEY,
      OMDB_API_KEY: `http://www.omdbapi.com/?i=tt3896198&apikey=${OMDB_KEY}`,
      RADARR_URL: 'http://nas:7878/',
      SONARR_URL: 'http://nas:8989',
      WATCH_REGION: 'pl',
    },
  });

  const res = await api('GET', '/api/config');

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, {
    radarrUrl: 'http://nas:7878',
    sonarrUrl: 'http://nas:8989',
    region: 'PL',
    version: config.version,
    build: null,
    tmdbConfigured: true,
    omdbConfigured: true,
  });
  assert.ok(!res.text.includes(KEY));
  assert.ok(!res.text.includes(OMDB_KEY));
  assert.ok(!res.text.includes('apikey'));

  const bare = await setup({ env: {} }).api('GET', '/api/config');
  assert.deepEqual(bare.body, {
    radarrUrl: null,
    sonarrUrl: null,
    region: 'PL',
    version: config.version,
    build: null,
    tmdbConfigured: false,
    omdbConfigured: false,
  });
});

test('config passes on the build stamp of a packaged app', async () => {
  const { createApp } = await import('../app.js');
  const { openDb } = await import('../db.js');
  const { loadConfig } = await import('../config.js');
  const build = { commit: 'abc1234', builtAt: '2026-12-11T10:00:00.000Z' };
  const app = createApp({ db: openDb(':memory:'), tmdb: null, config: { ...loadConfig({}), build } });
  const res = await app.request('/api/config');
  assert.deepEqual((await res.json()).build, build);
});

/** Sends `body` as it is, with the given Content-Type (none when null). */
async function raw(app, method, path, body, contentType) {
  const headers = contentType === null ? {} : { 'content-type': contentType };
  const res = await app.request(path, { method, headers, body });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null };
}

test('every route that reads a body requires Content-Type application/json (415 otherwise)', async () => {
  const { app, api, db, tmdb } = setup({ metadata: matrix });
  const item = await add(api, { tmdbId: 1, mediaType: 'movie' });
  const before = listItems(db);
  tmdb.calls.length = 0;
  const routes = [
    ['POST', '/api/items', { tmdbId: 603, mediaType: 'movie' }],
    ['POST', '/api/items/custom', { title: 'Kingsajz', mediaType: 'movie' }],
    ['POST', '/api/items/restore', { item: { title: 'Kingsajz', mediaType: 'movie' } }],
    ['PATCH', `/api/items/${item.id}`, { watched: true }],
    ['POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' }],
    ['POST', '/api/tmdb/resolve', { text: 'Dune' }],
    ['POST', '/api/import', { app: 'filmder', format: 1, items: [] }],
  ];
  for (const [method, path, body] of routes) {
    for (const type of ['text/plain', 'text/plain;charset=UTF-8', 'application/x-www-form-urlencoded',
      'multipart/form-data; boundary=x', 'application/jsonp', 'application/json-patch+json', null]) {
      const res = await raw(app, method, path, JSON.stringify(body), type);
      assertError(res, 415, 'unsupported_media_type');
    }
  }
  assert.deepEqual(listItems(db), before, 'nothing changed');
  assert.deepEqual(tmdb.calls, [], 'TMDB was not asked');

  for (const type of ['application/json', 'application/json; charset=utf-8', 'Application/JSON;charset=UTF-8']) {
    const res = await raw(app, 'POST', '/api/items/custom', JSON.stringify({ title: type, mediaType: 'tv' }), type);
    assert.equal(res.status, 201, `${type}: ${res.text}`);
  }
});

test('a body over 1 MB is 413 too_large and changes nothing', async () => {
  const { api, db } = setup();
  const fits = await api('POST', '/api/items/custom', { title: 'Fits', mediaType: 'movie', note: 'n'.repeat(900_000) });
  assert.equal(fits.status, 201, fits.text);
  const before = listItems(db);

  const big = { title: 'Too big', mediaType: 'movie', note: 'n'.repeat(1_100_000) };
  assertError(await api('POST', '/api/items/custom', big), 413, 'too_large');
  assertError(await api('POST', '/api/tmdb/resolve', { text: 'Dune\n'.repeat(250_000) }), 413, 'too_large');
  assertError(await api('PATCH', `/api/items/${fits.body.item.id}`, { note: 'n'.repeat(1_100_000) }), 413, 'too_large');
  assert.deepEqual(listItems(db), before);
});

test('an import over 32 MB is 413 too_large and leaves the list untouched', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 603, mediaType: 'movie' });
  const before = listItems(db);
  const rows = Array.from({ length: 1700 }, (_, i) => ({
    tmdbId: i + 1, mediaType: 'movie', title: `Title ${i}`, overviewEn: 'x'.repeat(20_000),
  }));
  const body = JSON.stringify({ app: 'filmder', format: 1, items: rows });
  assert.ok(body.length > 32 * 1024 * 1024, `body is ${body.length} bytes`);

  assertError(await api('POST', '/api/import', body), 413, 'too_large');
  assert.deepEqual(listItems(db), before);
});

test('API responses are never cached: success, error and unknown path', async () => {
  const { api } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  for (const [method, path, body] of [
    ['GET', '/api/items'], ['GET', '/api/config'], ['GET', '/api/export'],
    ['PATCH', `/api/items/${item.id}`, { note: 'x' }], ['DELETE', `/api/items/${item.id}`],
    ['GET', '/api/items/999/providers'], ['POST', '/api/items', { mediaType: 'film' }], ['GET', '/api/nope'],
  ]) {
    const res = await api(method, path, body);
    assert.equal(res.headers.get('cache-control'), 'no-store', `${method} ${path} → ${res.status}`);
  }
});

test('unknown /api path is 404 JSON', async () => {
  const { api } = setup();

  for (const [method, path] of [['GET', '/api/nope'], ['POST', '/api/items/1/nope'], ['PUT', '/api/items']]) {
    const res = await api(method, path);
    assert.match(res.headers.get('content-type'), /application\/json/);
    assertError(res, 404, 'not_found');
  }
});

test('an unexpected error is 500 internal with a generic message, logged to stderr', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const { api, tmdb } = setup();
  tmdb.fail(new Error('database exploded at row 7'));

  const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie' });

  assertError(res, 500, 'internal');
  assert.ok(!res.text.includes('exploded'));
  assert.equal(logged.mock.callCount(), 1);
  assert.ok(logged.mock.calls[0].arguments.some((a) => a instanceof Error && a.message.includes('exploded')));
});

// --- Cast with roles and photos (castInfo) ---

const INCEPTION_CAST = [
  { name: 'Leonardo DiCaprio', character: 'Dom Cobb', photoPath: '/leo.jpg' },
  { name: 'Ken Watanabe', character: 'Saito', photoPath: null },
];

test('add stores castInfo from TMDB, with cast as its names; the body cannot supply it', async () => {
  const { api, db } = setup();
  const item = await add(api, {
    tmdbId: 603, mediaType: 'movie', castInfo: [{ name: 'Sneaky', character: null, photoPath: null }], cast: ['Sneaky'],
  });
  assert.deepEqual(item.castInfo, CAST_INFO);
  assert.deepEqual(item.cast, ['Actor One', 'Actor Two']);
  assert.deepEqual(getItem(db, item.id), item);
});

test('a custom title has castInfo null', async () => {
  const { api } = setup();
  const res = await api('POST', '/api/items/custom', {
    title: 'Kingsajz', mediaType: 'movie', castInfo: INCEPTION_CAST, cast: ['Someone'],
  });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.body.item.castInfo, null);
  assert.deepEqual(res.body.item.cast, []);
});

test('rematch replaces castInfo with the new title\'s, also [] and for a custom title', async () => {
  const { api, db } = setup({
    metadata: {
      'movie:27205': { title: 'Inception', cast: INCEPTION_CAST.map((m) => m.name), castInfo: INCEPTION_CAST },
      'tv:1399': { title: 'Game of Thrones', cast: [], castInfo: [] },
    },
  });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  const first = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 27205, mediaType: 'movie' });
  assert.equal(first.status, 200, first.text);
  assert.deepEqual(first.body.item.castInfo, INCEPTION_CAST);
  assert.deepEqual(first.body.item.cast, ['Leonardo DiCaprio', 'Ken Watanabe']);

  const second = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 1399, mediaType: 'tv' });
  assert.deepEqual(second.body.item.castInfo, []);
  assert.deepEqual(second.body.item.cast, []);
  assert.deepEqual(getItem(db, item.id), second.body.item);

  const custom = (await api('POST', '/api/items/custom', { title: 'inception?', mediaType: 'movie' })).body.item;
  const matched = await api('POST', `/api/items/${custom.id}/rematch`, { tmdbId: 1, mediaType: 'movie' });
  assert.deepEqual(matched.body.item.castInfo, CAST_INFO);
});

test('restore keeps castInfo as sent, cleaned; a title without it stays null', async () => {
  const { api, tmdb } = setup();
  const item = await add(api, { tmdbId: 27205, mediaType: 'movie' });
  await api('DELETE', `/api/items/${item.id}`);
  tmdb.calls.length = 0;

  const sent = {
    ...item,
    cast: ['Out Of Date'],
    castInfo: [...INCEPTION_CAST, { name: 'Bad Photo', character: 'X', photoPath: 'https://evil.example/x.jpg' }],
  };
  const res = await api('POST', '/api/items/restore', { item: sent });
  assert.equal(res.status, 201, res.text);
  assert.deepEqual(res.body.item.castInfo, [...INCEPTION_CAST, { name: 'Bad Photo', character: 'X', photoPath: null }]);
  assert.deepEqual(res.body.item.cast, ['Leonardo DiCaprio', 'Ken Watanabe', 'Bad Photo']);
  assert.deepEqual(tmdb.calls, [], 'restore never asks TMDB');

  await api('DELETE', `/api/items/${item.id}`);
  const old = await api('POST', '/api/items/restore', { item: { ...item, castInfo: undefined } });
  assert.equal(old.body.item.castInfo, null);
  assert.deepEqual(old.body.item.cast, item.cast);

  await api('DELETE', `/api/items/${item.id}`);
  const empty = await api('POST', '/api/items/restore', { item: { ...item, castInfo: [] } });
  assert.deepEqual(empty.body.item.castInfo, []);
  assert.deepEqual(empty.body.item.cast, item.cast, 'an empty castInfo keeps the names');
});

test('PATCH cannot set castInfo or cast', async () => {
  const { api, db } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  assertError(await api('PATCH', `/api/items/${item.id}`, { castInfo: INCEPTION_CAST }), 400, 'invalid');
  assertError(await api('PATCH', `/api/items/${item.id}`, { cast: ['X'] }), 400, 'invalid');
  assert.deepEqual(getItem(db, item.id), item);

  const res = await api('PATCH', `/api/items/${item.id}`, { note: 'n', castInfo: INCEPTION_CAST, cast: ['X'] });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.item.castInfo, CAST_INFO);
  assert.deepEqual(res.body.item.cast, item.cast);
});

test('a TMDB answer without a cast list is stored as castInfo [] by add and rematch, as before', async () => {
  const { api, db } = setup({ metadata: { 'movie:5': { cast: [], castInfo: null }, 'movie:6': { cast: [], castInfo: null } } });
  const item = await add(api, { tmdbId: 5, mediaType: 'movie' });
  assert.deepEqual(item.castInfo, []);
  assert.deepEqual(item.cast, []);

  const other = await add(api, { tmdbId: 1, mediaType: 'movie' });
  const res = await api('POST', `/api/items/${other.id}/rematch`, { tmdbId: 6, mediaType: 'movie' });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.item.castInfo, []);
  assert.deepEqual(res.body.item.cast, []);
  assert.deepEqual(getItem(db, other.id), res.body.item);
});

// --- IMDb and Rotten Tomatoes ratings ---

const WITH_OMDB = { TMDB_API_KEY: KEY, OMDB_API_KEY: OMDB_KEY };

/** Asserts that `item` has ratings looked up just now (between `since` and now). */
function assertFreshRatings(item, { imdbRating, rtScore, rtUrl = null }, since) {
  assert.equal(item.imdbRating, imdbRating);
  assert.equal(item.rtScore, rtScore);
  assert.equal(item.rtUrl, rtUrl);
  const at = Date.parse(item.ratingsAt);
  assert.ok(at >= since && at <= Date.now(), item.ratingsAt);
}

const NO_RATINGS = { imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: null };
const ratingsOf = ({ imdbRating, rtScore, rtUrl, ratingsAt }) => ({ imdbRating, rtScore, rtUrl, ratingsAt });

test('add looks the ratings up once, within 4 seconds, and stores them with the title', async () => {
  const since = Date.now();
  const { api, db, tmdb, omdb, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(), metadata: matrix });

  const item = await add(api, {
    tmdbId: 603, mediaType: 'movie', imdbRating: 1, rtScore: 1, rtUrl: 'https://www.rottentomatoes.com/m/body', ratingsAt: '2020-01-01T00:00:00Z',
  });

  assert.deepEqual(omdb.calls, [['tt603', { timeoutMs: 4000 }]]);
  assert.deepEqual(tmdb.calls, [['details', 603, 'movie']]);
  assertFreshRatings(item, RATINGS, since);
  assert.deepEqual(getItem(db, item.id), item);
  assert.deepEqual(logs, []);
});

test('add does not ask OMDb without a key or for a title without an IMDb id', async () => {
  const unconfigured = setup({ omdb: fakeOmdb() });
  const item = await add(unconfigured.api, { tmdbId: 603, mediaType: 'movie' });
  assert.deepEqual(ratingsOf(item), NO_RATINGS);
  assert.deepEqual(unconfigured.omdb.calls, []);

  const noClient = setup({ env: WITH_OMDB });
  assert.deepEqual(ratingsOf(await add(noClient.api, { tmdbId: 603, mediaType: 'movie' })), NO_RATINGS);

  const noImdb = setup({ env: WITH_OMDB, omdb: fakeOmdb(), metadata: { 'tv:5': { imdbId: null } } });
  assert.deepEqual(ratingsOf(await add(noImdb.api, { tmdbId: 5, mediaType: 'tv' })), NO_RATINGS);
  assert.deepEqual(noImdb.omdb.calls, []);
});

test('OMDb down: the add still answers 201 with null ratings and logs one line without key or URL', async () => {
  for (const error of [
    new OmdbError('unavailable', 'OMDb could not be reached (TypeError)'),
    new OmdbError('key_rejected', 'OMDb rejected the API key (check OMDB_API_KEY)'),
    new OmdbError('limit', "OMDb's daily request limit is reached"),
    Object.assign(new Error(`fetch failed https://www.omdbapi.com/?i=tt603&apikey=${OMDB_KEY}`), { name: 'FetchError' }),
  ]) {
    const { api, db, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => error) });
    const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie', note: 'kept' });

    assert.equal(res.status, 201, res.text);
    assert.deepEqual(ratingsOf(res.body.item), NO_RATINGS);
    assert.equal(res.body.item.note, 'kept');
    assert.deepEqual(listItems(db), [res.body.item]);
    assert.equal(logs.length, 1, error.message);
    assert.match(logs[0], /^POST \/api\/items: no ratings from OMDb for tt603: /);
    assert.equal(logs[0].includes(OMDB_KEY), false, logs[0]);
    assert.doesNotMatch(logs[0], /:\/\/|apikey/, logs[0]);
    if (error instanceof OmdbError) assert.ok(logs[0].includes(error.message), logs[0]);
    assert.ok(!res.text.includes(OMDB_KEY));
  }
});

test('OMDb slow: the add answers within the limit, with null ratings', async () => {
  const hung = new Promise(() => {});
  const { api, logs, omdb } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => hung), ratingsTimeoutMs: 50 });
  const started = Date.now();

  const res = await api('POST', '/api/items', { tmdbId: 603, mediaType: 'movie' });

  assert.equal(res.status, 201, res.text);
  assert.ok(Date.now() - started < 1000, `answered after ${Date.now() - started} ms`);
  assert.deepEqual(ratingsOf(res.body.item), NO_RATINGS);
  assert.deepEqual(omdb.calls, [['tt603', { timeoutMs: 50 }]], 'the client is told the same limit');
  assert.equal(logs.length, 1);
  assert.match(logs[0], /did not answer within/);
});

test('an IMDb id OMDb does not know is stored as asked: null ratings with ratingsAt', async () => {
  const since = Date.now();
  const { api, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => new OmdbError('not_found', 'OMDb does not know this IMDb id')) });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assertFreshRatings(item, { imdbRating: null, rtScore: null }, since);
  assert.deepEqual(logs, []);
});

test('the ratings from OMDb are cleaned before they are stored', async () => {
  const { api } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => ({ imdbRating: 8.66, rtScore: 101, rtUrl: 'javascript:alert(1)' })) });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(item.imdbRating, 8.7);
  assert.equal(item.rtScore, null);
  assert.equal(item.rtUrl, null);
});

test('rematch stores the new title\'s Rotten Tomatoes address, and null when the answer has none', async () => {
  let answer = RATINGS;
  const { api, db } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answer), metadata: { 'tv:1399': { imdbId: 'tt0944947' } } });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(item.rtUrl, RATINGS.rtUrl);

  answer = { imdbRating: 9.2, rtScore: null, rtUrl: null };
  const series = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 1399, mediaType: 'tv' });
  assert.equal(series.body.item.rtUrl, null);

  answer = { ...RATINGS, rtUrl: 'https://www.rottentomatoes.com/m/matrix_reloaded' };
  const back = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(back.body.item.rtUrl, 'https://www.rottentomatoes.com/m/matrix_reloaded');
  assert.equal(getItem(db, item.id).rtUrl, 'https://www.rottentomatoes.com/m/matrix_reloaded');
});

test('rematch replaces the ratings; a title without an IMDb id or a failed lookup clears them', async () => {
  let answer = { imdbRating: 9.2, rtScore: null };
  const omdb = fakeOmdb(() => answer);
  const { api, db, logs } = setup({
    env: WITH_OMDB,
    omdb,
    metadata: { 'movie:603': { imdbId: 'tt0133093' }, 'tv:1399': { imdbId: 'tt0944947' }, 'movie:7': { imdbId: null } },
  });
  answer = RATINGS;
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(item.imdbRating, 8.7);

  answer = { imdbRating: 9.2, rtScore: null };
  const since = Date.now();
  const series = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 1399, mediaType: 'tv' });
  assert.equal(series.status, 200, series.text);
  assertFreshRatings(series.body.item, answer, since);
  assert.deepEqual(omdb.calls.map(([id]) => id), ['tt0133093', 'tt0944947']);

  const none = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 7, mediaType: 'movie' });
  assert.equal(none.status, 200, none.text);
  assert.deepEqual(ratingsOf(none.body.item), NO_RATINGS);
  assert.equal(omdb.calls.length, 2, 'no lookup without an IMDb id');

  await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(getItem(db, item.id).imdbRating, 9.2);
  answer = new OmdbError('unavailable', 'OMDb answered with HTTP 503');
  const failed = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 1399, mediaType: 'tv' });
  assert.equal(failed.status, 200, failed.text);
  assert.deepEqual(ratingsOf(failed.body.item), NO_RATINGS, 'old ratings belong to the old title');
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^POST \/api\/items\/\d+\/rematch: no ratings from OMDb for tt0944947: OMDb answered with HTTP 503$/);
});

test('a custom title has no ratings and never asks OMDb', async () => {
  const { api, omdb } = setup({ env: WITH_OMDB, omdb: fakeOmdb() });
  const res = await api('POST', '/api/items/custom', {
    title: 'Kingsajz', mediaType: 'movie', imdbId: 'tt0093334', imdbRating: 7, rtScore: 80,
    rtUrl: 'https://www.rottentomatoes.com/m/kingsajz', ratingsAt: '2026-12-01T00:00:00Z',
  });
  assert.equal(res.status, 201, res.text);
  assert.deepEqual(ratingsOf(res.body.item), NO_RATINGS);
  assert.equal(res.body.item.imdbId, null);
  assert.deepEqual(omdb.calls, []);
});

test('restore keeps the ratings as sent, cleaned, without asking OMDb', async () => {
  const { api, db, omdb } = setup({ env: WITH_OMDB, omdb: fakeOmdb() });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  await api('DELETE', `/api/items/${item.id}`);
  omdb.calls.length = 0;

  const sent = { ...item, imdbRating: 7.25, rtScore: 64, rtUrl: 'https://www.rottentomatoes.com/m/other', ratingsAt: '2026-11-01T00:00:00Z' };
  const res = await api('POST', '/api/items/restore', { item: sent });
  assert.equal(res.status, 201, res.text);
  assert.deepEqual(ratingsOf(res.body.item), {
    imdbRating: 7.3, rtScore: 64, rtUrl: 'https://www.rottentomatoes.com/m/other', ratingsAt: '2026-11-01T00:00:00.000Z',
  });
  assert.deepEqual(getItem(db, item.id), res.body.item);
  assert.deepEqual(omdb.calls, []);
  await api('DELETE', `/api/items/${item.id}`);

  const junk = await api('POST', '/api/items/restore', {
    item: { ...item, imdbRating: 'great', rtScore: '83%', rtUrl: 'https://evil.example/m/matrix', ratingsAt: 'soon' },
  });
  assert.deepEqual(ratingsOf(junk.body.item), NO_RATINGS);
  await api('DELETE', `/api/items/${item.id}`);

  const old = await api('POST', '/api/items/restore', { item: { ...item, imdbRating: undefined, rtScore: undefined, rtUrl: undefined, ratingsAt: undefined } });
  assert.deepEqual(ratingsOf(old.body.item), NO_RATINGS, 'an item from before 0.3.0');
  await api('DELETE', `/api/items/${item.id}`);

  const before04 = await api('POST', '/api/items/restore', { item: { ...item, rtUrl: undefined } });
  assert.deepEqual(
    ratingsOf(before04.body.item),
    { ...ratingsOf(item), rtUrl: null, ratingsAt: null },
    'an item from before 0.4.0 keeps its scores and is due for the ratings pass again',
  );
});

test('PATCH cannot set the ratings', async () => {
  const { api, db } = setup({ env: WITH_OMDB, omdb: fakeOmdb() });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });

  const evil = 'https://www.rottentomatoes.com/m/other';
  assertError(await api('PATCH', `/api/items/${item.id}`, { imdbRating: 1, rtScore: 1, rtUrl: evil, ratingsAt: null }), 400, 'invalid');
  const res = await api('PATCH', `/api/items/${item.id}`, { note: 'n', imdbRating: 1, rtScore: 1, rtUrl: evil, ratingsAt: null });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(ratingsOf(res.body.item), ratingsOf(item));
  assert.deepEqual(ratingsOf(getItem(db, item.id)), ratingsOf(item));
});

test('re-matching to the same IMDb id keeps the stored ratings when the lookup fails', async () => {
  let answer = RATINGS;
  const { api, db } = setup({
    env: WITH_OMDB,
    omdb: fakeOmdb(() => answer),
    metadata: { 'movie:604': { imdbId: 'tt603' } }, // another TMDB entry for the same IMDb title
  });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(item.imdbRating, 8.7);

  answer = new OmdbError('unavailable', 'OMDb answered with HTTP 503');
  const same = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });
  assert.equal(same.status, 200, same.text);
  assert.deepEqual(ratingsOf(same.body.item), ratingsOf(item), 'refreshing the same title keeps them');

  const sameImdb = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 604, mediaType: 'movie' });
  assert.deepEqual(ratingsOf(sameImdb.body.item), ratingsOf(item), 'another TMDB entry with the same IMDb id keeps them');
  assert.deepEqual(ratingsOf(getItem(db, item.id)), ratingsOf(item));
});

test('re-matching to another IMDb id clears the stored ratings when the lookup fails', async () => {
  let answer = RATINGS;
  const { api } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answer), metadata: { 'movie:9': { imdbId: null } } });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  answer = new OmdbError('unavailable', 'OMDb answered with HTTP 503');

  const other = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 604, mediaType: 'movie' });
  assert.deepEqual(ratingsOf(other.body.item), NO_RATINGS);

  answer = RATINGS;
  await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });
  answer = new OmdbError('unavailable', 'OMDb answered with HTTP 503');
  const none = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 9, mediaType: 'movie' });
  assert.deepEqual(ratingsOf(none.body.item), NO_RATINGS, 'a title without an IMDb id');
});

/** A settable clock for the app. */
const clockAt = (ms) => { const clock = { ms, now: () => clock.ms }; return clock; };
const MINUTE = 60_000;

test('after OMDb rejects the key, adds skip OMDb for an hour: 200 adds make 1 request and 1 log line', async () => {
  for (const code of ['key_rejected', 'limit']) {
    const clock = clockAt(Date.parse('2026-06-01T12:00:00Z'));
    const error = new OmdbError(code, code === 'limit' ? "OMDb's daily request limit is reached" : 'OMDb rejected the API key (check OMDB_API_KEY)');
    let answer = error;
    const { api, omdb, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answer), now: clock.now });

    for (let n = 1; n <= 200; n += 1) {
      const item = await add(api, { tmdbId: n, mediaType: 'movie' });
      assert.deepEqual(ratingsOf(item), NO_RATINGS);
    }
    assert.equal(omdb.calls.length, 1, code);
    assert.equal(logs.length, 1, code);
    assert.match(logs[0], /no OMDb lookups on add or re-match for 60 minutes/);
    assert.equal(logs[0].includes(OMDB_KEY), false);

    clock.ms += 60 * MINUTE - 1;
    await add(api, { tmdbId: 201, mediaType: 'movie' });
    assert.equal(omdb.calls.length, 1, 'still paused just before the hour');

    clock.ms += 1;
    answer = RATINGS;
    assert.equal((await add(api, { tmdbId: 202, mediaType: 'movie' })).imdbRating, 8.7, 'asked again after the hour');
    assert.equal(omdb.calls.length, 2);
  }
});

test('a hung OMDb costs adds at most 3 times the limit, then nothing for 5 minutes', async () => {
  const clock = clockAt(Date.parse('2026-06-01T12:00:00Z'));
  const hung = new Promise(() => {});
  let answer = hung;
  const { api, omdb, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answer), ratingsTimeoutMs: 50, now: clock.now });

  const started = Date.now();
  for (let n = 1; n <= 10; n += 1) await add(api, { tmdbId: n, mediaType: 'movie' });
  assert.ok(Date.now() - started < 1000, `took ${Date.now() - started} ms`);
  assert.equal(omdb.calls.length, 3);
  assert.equal(logs.length, 3);
  assert.doesNotMatch(logs[1], /no OMDb lookups/);
  assert.match(logs[2], /did not answer within .*; no OMDb lookups on add or re-match for 5 minutes/);

  clock.ms += 5 * MINUTE;
  answer = RATINGS;
  assert.equal((await add(api, { tmdbId: 11, mediaType: 'movie' })).imdbRating, 8.7);
  assert.equal(omdb.calls.length, 4);
});

test('an answer resets the count of failures in a row, also a "no such title" one', async () => {
  const clock = clockAt(Date.parse('2026-06-01T12:00:00Z'));
  const down = new OmdbError('unavailable', 'OMDb answered with HTTP 503');
  const answers = [down, down, RATINGS, down, down, new OmdbError('not_found', 'OMDb has no such title'), down, down];
  const { api, omdb, logs } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answers.shift() ?? down), now: clock.now });

  for (let n = 1; n <= 8; n += 1) await add(api, { tmdbId: n, mediaType: 'movie' });
  assert.equal(omdb.calls.length, 8, 'never three failures in a row');
  assert.ok(logs.every((line) => !/no OMDb lookups/.test(line)), logs.join('\n'));
  await add(api, { tmdbId: 9, mediaType: 'movie' }); // the third in a row: the pause starts
  await add(api, { tmdbId: 10, mediaType: 'movie' });
  assert.equal(omdb.calls.length, 9);
});

test('a re-match during a pause keeps the stored ratings of the same IMDb id', async () => {
  const clock = clockAt(Date.parse('2026-06-01T12:00:00Z'));
  let answer = RATINGS;
  const { api, omdb } = setup({ env: WITH_OMDB, omdb: fakeOmdb(() => answer), now: clock.now });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  answer = new OmdbError('key_rejected', 'OMDb rejected the API key (check OMDB_API_KEY)');
  await add(api, { tmdbId: 2, mediaType: 'movie' }); // the pause starts

  const res = await api('POST', `/api/items/${item.id}/rematch`, { tmdbId: 603, mediaType: 'movie' });
  assert.deepEqual(ratingsOf(res.body.item), ratingsOf(item));
  assert.equal(omdb.calls.length, 2, 'not asked during the pause');
});
