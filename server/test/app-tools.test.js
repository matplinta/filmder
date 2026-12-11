import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TmdbError } from '../tmdb.js';
import { listItems } from '../db.js';
import { rankCandidates } from '../match.js';
import { setup, candidate, fakeOmdb, KEY, OMDB_KEY } from './helpers.js';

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

const withoutId = (items) => items.map(({ id, ...rest }) => rest);

/** An export body with the given rows. */
const envelope = (items) => ({ app: 'filmder', format: 1, exportedAt: new Date().toISOString(), items });

// --- Search ---

test('search marks titles already on the list with existingId', async () => {
  const results = [
    candidate(603, 'movie', 'The Matrix', { year: 1999 }),
    candidate(604, 'movie', 'The Matrix Reloaded', { year: 2003 }),
    candidate(603, 'tv', 'Matrix', { year: 1993 }),
  ];
  const { api, tmdb } = setup({ search: { matrix: results } });
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  tmdb.calls.length = 0;

  const res = await api('GET', '/api/tmdb/search?q=%20matrix%20');

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, {
    results: [
      { ...results[0], existingId: item.id },
      { ...results[1], existingId: null },
      { ...results[2], existingId: null }, // same id, other media type: a different title
    ],
  });
  assert.deepEqual(tmdb.calls, [['search', 'matrix', { type: 'multi' }]]);
});

test('search with q shorter than 2 characters returns [] and does not call TMDB', async () => {
  const { api, tmdb } = setup({ env: {}, search: { a: [candidate(1, 'movie', 'A')] } });

  for (const path of ['/api/tmdb/search?q=a', '/api/tmdb/search?q=%20a%20', '/api/tmdb/search?q=', '/api/tmdb/search']) {
    const res = await api('GET', path);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.body, { results: [] });
  }
  assert.deepEqual(tmdb.calls, []);
});

test('search maps TMDB failures as for add', async () => {
  const { api, tmdb } = setup();

  tmdb.fail(new TmdbError('unavailable', 'TMDB answered with HTTP 500'));
  assertError(await api('GET', '/api/tmdb/search?q=matrix'), 502, 'tmdb_unavailable');
  tmdb.fail(new TmdbError('not_configured', 'TMDB is not configured'));
  assertError(await api('GET', '/api/tmdb/search?q=matrix'), 503, 'tmdb_not_configured');
});

// --- Batch resolve ---

test('resolve returns ranked candidates per line, confident flag, and existingId', async () => {
  const matrix = [
    candidate(604, 'movie', 'The Matrix Reloaded', { year: 2003, popularity: 50 }),
    candidate(603, 'movie', 'The Matrix', { year: 1999, popularity: 10 }),
    candidate(605, 'movie', 'The Matrix Revolutions', { year: 2003, popularity: 9 }),
    candidate(624860, 'movie', 'The Matrix Resurrections', { year: 2021, popularity: 8 }),
    candidate(55931, 'movie', 'The Matrix Revisited', { year: 2001, popularity: 7 }),
    candidate(1, 'tv', 'Matrix', { year: 1993, popularity: 6 }),
    candidate(999, 'movie', 'Unrelated', { year: 1999, popularity: 99 }),
  ];
  const dune = [
    candidate(438631, 'movie', 'Dune', { year: 2021, popularity: 100 }),
    candidate(841, 'movie', 'Dune', { year: 1984, popularity: 20 }),
  ];
  const { api, tmdb } = setup({ search: { 'The Matrix': matrix, Dune: dune } });
  const listed = await add(api, { tmdbId: 603, mediaType: 'movie' });
  tmdb.calls.length = 0;

  const res = await api('POST', '/api/tmdb/resolve', { text: '- The Matrix (1999)\r\n\r\n2. Dune  \n' });

  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.truncated, false);
  const [m, d] = res.body.results;
  assert.equal(res.body.results.length, 2);

  assert.equal(m.line, '- The Matrix (1999)');
  assert.equal(m.query, 'The Matrix');
  assert.equal(m.year, 1999);
  assert.equal(m.confident, true);
  assert.equal(m.candidates.length, 5, 'at most 5 candidates per line');
  assert.equal(m.candidates[0].tmdbId, 603, 'best first');
  assert.equal(m.candidates[0].score, 1);
  assert.equal(m.candidates[0].existingId, listed.id);
  assert.ok(m.candidates.slice(1).every((c) => c.existingId === null));
  assert.ok(!m.candidates.some((c) => c.tmdbId === 999));
  const expected = rankCandidates(matrix, { query: 'The Matrix', year: 1999 }).slice(0, 5);
  assert.deepEqual(m.candidates.map(({ existingId, ...c }) => c), expected);

  assert.equal(d.line, '2. Dune');
  assert.equal(d.query, 'Dune');
  assert.equal(d.year, null);
  assert.equal(d.confident, false, 'two equally good matches need a choice');
  assert.deepEqual(d.candidates.map((c) => [c.tmdbId, c.score, c.existingId]), [[438631, 1, null], [841, 1, null]]);

  assert.deepEqual(tmdb.calls, [['search', 'The Matrix', { type: 'multi' }], ['search', 'Dune', { type: 'multi' }]]);
});

test('resolve with a line TMDB has nothing for returns candidates: []', async () => {
  const { api } = setup({
    search: {
      Dune: [candidate(438631, 'movie', 'Dune', { year: 2021 })],
      Gone: new TmdbError('not_found', 'TMDB has no such title'),
    },
  });

  const res = await api('POST', '/api/tmdb/resolve', { text: 'Asdfghjkl\nGone\nDune' });

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.results.map((r) => [r.query, r.candidates.length, r.confident]), [
    ['Asdfghjkl', 0, false],
    ['Gone', 0, false],
    ['Dune', 1, true],
  ]);
});

test('resolve with 250 lines returns 200 results and truncated: true', async () => {
  const { api, tmdb } = setup();
  const text = Array.from({ length: 250 }, (_, i) => `Title ${i}`).join('\n');

  const res = await api('POST', '/api/tmdb/resolve', { text });

  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.truncated, true);
  assert.equal(res.body.results.length, 200);
  assert.deepEqual(res.body.results.map((r) => r.query), Array.from({ length: 200 }, (_, i) => `Title ${i}`), 'in pasted order');
  assert.equal(tmdb.calls.length, 200);
  assert.ok(tmdb.maxInFlight <= 4, `at most 4 TMDB requests at once (saw ${tmdb.maxInFlight})`);
  assert.ok(tmdb.maxInFlight > 1, 'lines are looked up in parallel');
});

test('resolve when TMDB is down is 502', async () => {
  const { api, tmdb } = setup({
    search: { Broken: new TmdbError('unavailable', 'TMDB answered with HTTP 500') },
  });

  assertError(await api('POST', '/api/tmdb/resolve', { text: 'Dune\nBroken\nAlien' }), 502, 'tmdb_unavailable');

  tmdb.fail(new TmdbError('unavailable', 'TMDB could not be reached (TypeError)'));
  assertError(await api('POST', '/api/tmdb/resolve', { text: 'Dune' }), 502, 'tmdb_unavailable');
  tmdb.fail(new TmdbError('not_configured', 'TMDB is not configured'));
  assertError(await api('POST', '/api/tmdb/resolve', { text: 'Dune' }), 503, 'tmdb_not_configured');
});

test('resolve with a bad body is 400; a paste with no titles is empty', async () => {
  const { api, tmdb } = setup();

  assertError(await api('POST', '/api/tmdb/resolve', {}), 400, 'invalid');
  assertError(await api('POST', '/api/tmdb/resolve', { text: 42 }), 400, 'invalid');
  assertError(await api('POST', '/api/tmdb/resolve', { text: ['Dune'] }), 400, 'invalid');
  assertError(await api('POST', '/api/tmdb/resolve', 'not json'), 400, 'invalid');

  const blank = await api('POST', '/api/tmdb/resolve', { text: '\n  \r\n# just a comment\n' });
  assert.equal(blank.status, 200, blank.text);
  assert.deepEqual(blank.body, { results: [], truncated: false });
  assert.deepEqual(tmdb.calls, []);
});

// --- Export / import ---

test('export has the attachment header and the envelope', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 603, mediaType: 'movie', note: 'n' });
  await api('POST', '/api/items/custom', { title: 'Kingsajz', mediaType: 'movie', year: 1987 });

  const before = Date.now();
  const res = await api('GET', '/api/export');

  assert.equal(res.status, 200, res.text);
  assert.match(res.headers.get('content-type'), /application\/json/);
  const { app, format, exportedAt, items, ...rest } = res.body;
  assert.equal(app, 'filmder');
  assert.equal(format, 1);
  assert.deepEqual(rest, {});
  assert.deepEqual(items, listItems(db));
  const at = Date.parse(exportedAt);
  assert.ok(at >= before && at <= Date.now(), `exportedAt ${exportedAt} is now`);

  const d = new Date(at);
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  assert.equal(res.headers.get('content-disposition'), `attachment; filename="filmder-${day}.json"`);
});

test('export → import round-trip preserves every field except id', async () => {
  const source = setup({ metadata: { 'movie:603': { title: 'The Matrix', year: 1999 } } });
  const watched = await add(source.api, { tmdbId: 603, mediaType: 'movie', note: 'n', tags: ['a', 'b'], premise: 'p' });
  await source.api('PATCH', `/api/items/${watched.id}`, { watched: true });
  await add(source.api, { tmdbId: 1399, mediaType: 'tv' });
  await source.api('POST', '/api/items/custom', { title: 'Kingsajz', mediaType: 'movie', year: 1987, tags: ['vhs'] });
  const exported = (await source.api('GET', '/api/export')).body;
  assert.ok(exported.items[0].watchedAt);

  const target = setup();
  const res = await target.api('POST', '/api/import', exported);

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { removed: 0, loaded: 3 });
  assert.deepEqual(withoutId(listItems(target.db)), withoutId(listItems(source.db)));
  assert.deepEqual(target.tmdb.calls, [], 'import does not ask TMDB');
});

test('import replaces the list and reports counts', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 1, mediaType: 'movie' });
  const last = await add(api, { tmdbId: 2, mediaType: 'tv' });

  const rows = [
    { tmdbId: 10, mediaType: 'movie', title: 'Ten', note: 'imported' },
    { tmdbId: 11, mediaType: 'tv', title: 'Eleven', watchedAt: '2024-05-01T20:00:00.000Z' },
    { tmdbId: null, mediaType: 'movie', title: 'Kingsajz' },
  ];
  const res = await api('POST', '/api/import', envelope(rows));

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { removed: 2, loaded: 3 });
  const items = listItems(db);
  assert.deepEqual(items.map((i) => i.title), ['Ten', 'Eleven', 'Kingsajz']);
  assert.equal(items[0].note, 'imported');
  assert.equal(items[1].watchedAt, '2024-05-01T20:00:00.000Z');
  assert.ok(items.every((i) => i.id > last.id), 'ids are never reused');
});

test('import accepts an export of a few thousand titles (megabytes of JSON)', async () => {
  const { api, db } = setup();
  const rows = Array.from({ length: 3000 }, (_, i) => ({
    tmdbId: i + 1, mediaType: 'movie', title: `Title ${i}`, overviewEn: 'x'.repeat(1200),
  }));
  const body = JSON.stringify(envelope(rows));
  assert.ok(body.length > 3_000_000, `body is ${body.length} bytes`);

  const res = await api('POST', '/api/import', body);

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { removed: 0, loaded: 3000 });
  assert.equal(listItems(db).length, 3000);
});

test('import refuses a foreign file and leaves the list untouched', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 603, mediaType: 'movie' });
  await add(api, { tmdbId: 1399, mediaType: 'tv' });
  const before = listItems(db);
  const full = JSON.stringify((await api('GET', '/api/export')).body);

  const bodies = [
    { foo: 1 },
    { app: 'filmder', format: 2, items: [] },
    'not json',
    full.slice(0, full.length - 40), // a truncated file
    { app: 'other', format: 1, items: [] },
    { app: 'filmder', format: '1', items: [] },
    { app: 'filmder', format: 1 },
    { app: 'filmder', format: 1, items: { 0: { title: 'X', mediaType: 'movie' } } },
    '[]',
    '',
  ];
  for (const body of bodies) {
    assertError(await api('POST', '/api/import', body), 400, 'invalid');
  }
  assert.deepEqual(listItems(db), before);
});

test('import with one bad row refuses everything and leaves the list untouched', async () => {
  const { api, db } = setup();
  await add(api, { tmdbId: 603, mediaType: 'movie' });
  const before = listItems(db);
  const good = { tmdbId: 10, mediaType: 'movie', title: 'Ten' };

  const badType = await api('POST', '/api/import', envelope([good, { tmdbId: 11, title: 'Eleven', mediaType: 'film' }]));
  assertError(badType, 400, 'invalid');
  assert.match(badType.body.message, /2/, 'the message names the row');

  assertError(await api('POST', '/api/import', envelope([good, { mediaType: 'movie' }])), 400, 'invalid');
  assertError(await api('POST', '/api/import', envelope([good, null])), 400, 'invalid');
  assertError(await api('POST', '/api/import', envelope([good, { ...good, title: 'Ten again' }])), 400, 'invalid');

  assert.deepEqual(listItems(db), before);
});

// --- TMDB failures: wrong key, logging, long lines, retries ---

test('a key TMDB rejects is 503 tmdb_key_rejected, distinct from a missing key, and logged once', async () => {
  const { api, tmdb, logs } = setup();
  const rejected = new TmdbError('key_rejected', 'TMDB rejected the API key (check TMDB_API_KEY)');
  tmdb.fail(rejected);

  for (const [method, path, body] of [
    ['GET', '/api/tmdb/search?q=matrix'],
    ['POST', '/api/tmdb/resolve', { text: 'Dune' }],
    ['POST', '/api/items', { tmdbId: 603, mediaType: 'movie' }],
  ]) {
    logs.length = 0;
    const res = await api(method, path, body);
    assertError(res, 503, 'tmdb_key_rejected');
    assert.equal(res.body.message, 'TMDB rejected the API key (check TMDB_API_KEY)');
    assert.equal(logs.length, 1, `${method} ${path} logs one line`);
    assert.match(logs[0], /TMDB rejected the API key/);
    assert.ok(logs[0].includes(path.split('?')[0]), logs[0]);
  }
  assert.equal(tmdb.calls.filter((c) => c[0] === 'search').length, 2, 'a rejected key is not retried');

  tmdb.fail(new TmdbError('not_configured', 'TMDB is not configured'));
  logs.length = 0;
  assertError(await api('GET', '/api/tmdb/search?q=matrix'), 503, 'tmdb_not_configured');
  assert.deepEqual(logs, [], 'a missing key is reported by /api/config, not logged');
});

test('every TMDB unavailable failure that reaches the client logs one line', async () => {
  const { api, tmdb, logs } = setup();
  const item = await add(api, { tmdbId: 603, mediaType: 'movie' });
  tmdb.fail(new TmdbError('unavailable', 'TMDB answered with HTTP 500'));

  assertError(await api('GET', `/api/items/${item.id}/providers`), 502, 'tmdb_unavailable');
  assertError(await api('GET', '/api/tmdb/search?q=matrix'), 502, 'tmdb_unavailable');
  assert.equal(logs.length, 2);
  assert.match(logs[0], new RegExp(`GET /api/items/${item.id}/providers.*TMDB answered with HTTP 500`));
});

test('log lines from real TMDB failures never contain the key', async () => {
  const { createApp } = await import('../app.js');
  const { createTmdb } = await import('../tmdb.js');
  const { openDb } = await import('../db.js');
  const { loadConfig } = await import('../config.js');
  const KEY = 'test-key-logs-91ab2c';
  for (const fetch of [
    async (url) => { throw new Error(`connect ECONNREFUSED ${url}`); },
    async (url) => new Response(`bad gateway for ${url}`, { status: 502 }),
    async (url) => new Response(`Invalid API key: ${url}`, { status: 401 }),
  ]) {
    const logs = [];
    const app = createApp({
      db: openDb(':memory:'), tmdb: createTmdb({ apiKey: KEY, fetch }), config: loadConfig({ TMDB_API_KEY: KEY }),
      log: (line) => logs.push(line), retryDelayMs: 0,
    });
    const res = await app.request('/api/tmdb/search?q=matrix');
    const text = await res.text();
    assert.ok(res.status >= 500, text);
    assert.equal(logs.length, 1);
    assert.ok(!logs[0].includes(KEY), `key leaked into the log: ${logs[0]}`);
    assert.ok(!text.includes(KEY), 'key leaked into the response');
  }
});

test('a pasted line longer than 200 characters finds nothing and is not sent to TMDB', async () => {
  const long = 'x'.repeat(201);
  const longest = 'y'.repeat(200);
  const { api, tmdb } = setup({ search: { Dune: [candidate(438631, 'movie', 'Dune', { year: 2021 })] } });

  const res = await api('POST', '/api/tmdb/resolve', { text: `${long}\nDune\n${longest}` });

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.results.map((r) => [r.query.length, r.candidates.length, r.confident]), [
    [201, 0, false], [4, 1, true], [200, 0, false],
  ]);
  assert.deepEqual(tmdb.calls.map((c) => c[1]), ['Dune', longest]);

  tmdb.calls.length = 0;
  const search = await api('GET', `/api/tmdb/search?q=${long}`);
  assert.deepEqual(search.body, { results: [] });
  assert.deepEqual(tmdb.calls, []);
});

test('resolve retries a line once after a transient TMDB failure', async () => {
  let duneCalls = 0;
  const { api, tmdb, logs } = setup({
    search: {
      Dune: () => (++duneCalls === 1
        ? new TmdbError('unavailable', 'TMDB answered with HTTP 429')
        : [candidate(438631, 'movie', 'Dune', { year: 2021 })]),
      Alien: [candidate(348, 'movie', 'Alien', { year: 1979 })],
    },
  });

  const res = await api('POST', '/api/tmdb/resolve', { text: 'Dune\nAlien' });

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.results.map((r) => r.candidates.map((c) => c.tmdbId)), [[438631], [348]]);
  assert.equal(duneCalls, 2);
  assert.deepEqual(logs, [], 'a failure the retry recovered from is not logged');

  // A line that fails twice fails the request; only once is it retried.
  tmdb.calls.length = 0;
  const broken = setup({ search: { Broken: new TmdbError('unavailable', 'TMDB answered with HTTP 500') } });
  assertError(await broken.api('POST', '/api/tmdb/resolve', { text: 'Broken' }), 502, 'tmdb_unavailable');
  assert.equal(broken.tmdb.calls.length, 2);
  assert.equal(broken.logs.length, 1);
});

// --- Cast with roles and photos (castInfo) in backups ---

test('export carries castInfo; import keeps it per row, cleaned, and a row without it gets null', async () => {
  const source = setup();
  const matched = await add(source.api, { tmdbId: 603, mediaType: 'movie' });
  const exported = (await source.api('GET', '/api/export')).body;
  assert.deepEqual(exported.items[0].castInfo, matched.castInfo);
  assert.ok(matched.castInfo.length > 0);

  const target = setup();
  const rows = [
    { tmdbId: 10, mediaType: 'movie', title: 'Old backup', cast: ['Name Only'] },
    { tmdbId: 11, mediaType: 'movie', title: 'Fetched, empty', cast: ['Kept'], castInfo: [] },
    {
      tmdbId: 12,
      mediaType: 'tv',
      title: 'Full',
      cast: ['Stale'],
      castInfo: [{ name: 'A', character: 'B', photoPath: '/a.jpg' }, { name: 'C', photoPath: '../c.jpg' }],
    },
    { tmdbId: 13, mediaType: 'movie', title: 'Junk', castInfo: 'not a list' },
  ];
  const res = await target.api('POST', '/api/import', envelope(rows));

  assert.equal(res.status, 200, res.text);
  const items = listItems(target.db);
  assert.deepEqual(items.map((i) => i.castInfo), [
    null,
    [],
    [{ name: 'A', character: 'B', photoPath: '/a.jpg' }, { name: 'C', character: null, photoPath: null }],
    null,
  ]);
  assert.deepEqual(items.map((i) => i.cast), [['Name Only'], ['Kept'], ['A', 'C'], []]);
  assert.deepEqual(target.tmdb.calls, [], 'the import itself does not ask TMDB');
});

test('a successful import asks for a cast fill-in once; a refused one does not', async () => {
  const { api, imported } = setup();
  assertError(await api('POST', '/api/import', { app: 'filmder', format: 2, items: [] }), 400, 'invalid');
  assertError(await api('POST', '/api/import', envelope([{ title: 'X', mediaType: 'film' }])), 400, 'invalid');
  assert.equal(imported.count, 0);

  const res = await api('POST', '/api/import', envelope([{ tmdbId: 1, mediaType: 'movie', title: 'One' }]));
  assert.equal(res.status, 200, res.text);
  assert.equal(imported.count, 1);
});

test('a failing fill-in request never spoils the import\'s answer', async (t) => {
  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args.join(' ')));
  const { api, db } = setup({ onImported: () => { throw new Error('fill-in broke'); } });

  const res = await api('POST', '/api/import', envelope([{ tmdbId: 1, mediaType: 'movie', title: 'One' }]));

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body, { removed: 0, loaded: 1 });
  assert.equal(listItems(db).length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /fill-in broke/);
});

// --- IMDb and Rotten Tomatoes ratings in backups ---

test('export carries the ratings; import keeps them per row, cleaned, and a row without them gets nulls', async () => {
  // A row with ratings but no rtUrl key comes from before 0.4.0: its scores stay, ratingsAt is
  // cleared so the ratings pass asks OMDb again (for the address). rtUrl null means "asked, none".
  const source = setup({ env: { TMDB_API_KEY: KEY, OMDB_API_KEY: OMDB_KEY }, omdb: fakeOmdb() });
  const rated = await add(source.api, { tmdbId: 603, mediaType: 'movie' });
  const exported = (await source.api('GET', '/api/export')).body;
  assert.deepEqual(
    [exported.items[0].imdbRating, exported.items[0].rtScore, exported.items[0].rtUrl, exported.items[0].ratingsAt],
    [rated.imdbRating, rated.rtScore, rated.rtUrl, rated.ratingsAt],
  );
  assert.equal(rated.imdbRating, 8.7);
  assert.equal(rated.rtUrl, 'https://www.rottentomatoes.com/m/matrix/');

  const omdb = fakeOmdb();
  const target = setup({ env: { TMDB_API_KEY: KEY, OMDB_API_KEY: OMDB_KEY }, omdb });
  const at = '2026-12-01T10:00:00.000Z';
  const RT = 'https://www.rottentomatoes.com/m/rated';
  const rows = [
    { tmdbId: 10, mediaType: 'movie', title: 'Old backup', imdbId: 'tt10' },
    { tmdbId: 11, mediaType: 'movie', title: 'Rated', imdbId: 'tt11', imdbRating: 7.5, rtScore: 91, rtUrl: RT, ratingsAt: at },
    { tmdbId: 12, mediaType: 'tv', title: 'Series', imdbId: 'tt12', imdbRating: '8.04', rtScore: null, rtUrl: null, ratingsAt: at },
    { tmdbId: 13, mediaType: 'movie', title: 'Junk', imdbId: 'tt13', imdbRating: 12, rtScore: '83%', rtUrl: 'https://evil.example/', ratingsAt: 'never' },
    { tmdbId: 14, mediaType: 'movie', title: 'No IMDb id', imdbRating: 7, rtScore: 70, rtUrl: RT, ratingsAt: at },
    { tmdbId: 15, mediaType: 'movie', title: 'From 0.3.0', imdbId: 'tt15', imdbRating: 6.4, rtScore: 55, ratingsAt: at },
  ];
  const res = await target.api('POST', '/api/import', envelope(rows));

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(listItems(target.db).map((i) => [i.imdbRating, i.rtScore, i.rtUrl, i.ratingsAt]), [
    [null, null, null, null],
    [7.5, 91, RT, at],
    [8, null, null, at],
    [null, null, null, null],
    [null, null, null, null],
    [6.4, 55, null, null],
  ]);
  assert.deepEqual(omdb.calls, [], 'the import itself does not ask OMDb');
  assert.equal(target.imported.count, 1, 'the background passes are asked for, once');

  // An export of the imported list gives the same ratings back.
  const again = (await target.api('GET', '/api/export')).body.items;
  assert.deepEqual(again.map((i) => i.imdbRating), [null, 7.5, 8, null, null, 6.4]);
  assert.deepEqual(again.map((i) => i.rtUrl), [null, RT, null, null, null, null]);
});
