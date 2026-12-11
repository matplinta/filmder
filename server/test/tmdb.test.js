import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTmdb, TmdbError } from '../tmdb.js';

const KEY = 'test-key-5f3a9c';
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/** A fake fetch that records every call and answers with `respond(url)` ({ status?, body }). */
function fakeFetch(respond) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const { status = 200, body } = respond(new URL(url));
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls };
}

const emptyResults = () => ({ body: { page: 1, results: [], total_pages: 0, total_results: 0 } });

test('search multi maps films and series and drops people', async () => {
  const { fetch, calls } = fakeFetch(() => ({ body: fixture('search-multi-watchmen') }));
  const tmdb = createTmdb({ apiKey: KEY, fetch });

  const found = await tmdb.search('watchmen');

  assert.equal(new URL(calls[0].url).pathname, '/3/search/multi');
  assert.equal(found.length, 2);
  assert.deepEqual(found.map((c) => [c.tmdbId, c.mediaType, c.year]), [[79788, 'tv', 2019], [13183, 'movie', 2009]]);
  assert.deepEqual(found[0], {
    tmdbId: 79788,
    mediaType: 'tv',
    title: 'Watchmen',
    originalTitle: 'Watchmen',
    year: 2019,
    posterPath: '/m8rWq3j73ZGhDuSCZWMMoE9ePH1.jpg',
    overview: found[0].overview,
    popularity: 20.4744,
  });
  assert.match(found[0].overview, /alternate history/);
  assert.equal(found[1].title, 'Watchmen');
  assert.equal(found[1].originalTitle, 'Watchmen');
  assert.equal(found[1].posterPath, '/aVURelN3pM56lFM7Dgfs5TixcIf.jpg');
});

test('search returns at most 10 candidates and maps single-type results', async () => {
  const results = Array.from({ length: 15 }, (_, i) => ({
    id: i + 1, title: `Film ${i + 1}`, original_title: '', release_date: '', poster_path: null, overview: '', popularity: 1,
  }));
  const { fetch } = fakeFetch(() => ({ body: { page: 1, results } }));
  const found = await createTmdb({ apiKey: KEY, fetch }).search('film', { type: 'movie' });

  assert.equal(found.length, 10);
  assert.deepEqual(found[0], {
    tmdbId: 1, mediaType: 'movie', title: 'Film 1', originalTitle: null, year: null, posterPath: null, overview: null, popularity: 1,
  });
});

test('search drops results without a title, before taking the first 10', async () => {
  const results = [
    { id: 1, media_type: 'movie', title: '   ' },
    { id: 2, media_type: 'tv', name: null },
    { id: 3, media_type: 'movie' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: 10 + i, media_type: 'tv', name: `Series ${i}` })),
  ];
  const { fetch } = fakeFetch(() => ({ body: { page: 1, results } }));
  const found = await createTmdb({ apiKey: KEY, fetch }).search('series');

  assert.equal(found.length, 10);
  assert.ok(found.every((c) => c.title.startsWith('Series ')));
  assert.equal(found[0].tmdbId, 10);
});

test('search passes year as year (movie) and first_air_date_year (tv)', async () => {
  const { fetch, calls } = fakeFetch(emptyResults);
  const tmdb = createTmdb({ apiKey: KEY, fetch });

  await tmdb.search('watchmen', { type: 'movie', year: 2009 });
  await tmdb.search('watchmen', { type: 'tv', year: 2019 });
  await tmdb.search('watchmen', { type: 'movie' });

  const [movie, tv, noYear] = calls.map((c) => new URL(c.url));
  assert.equal(movie.pathname, '/3/search/movie');
  assert.equal(movie.searchParams.get('year'), '2009');
  assert.equal(movie.searchParams.has('first_air_date_year'), false);
  assert.equal(tv.pathname, '/3/search/tv');
  assert.equal(tv.searchParams.get('first_air_date_year'), '2019');
  assert.equal(tv.searchParams.has('year'), false);
  assert.equal(noYear.searchParams.has('year'), false);
});

test('search sends api_key and include_adult=false and encodes the query', async () => {
  const { fetch, calls } = fakeFetch(emptyResults);
  await createTmdb({ apiKey: KEY, fetch }).search('Léon: The Professional');

  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin, 'https://api.themoviedb.org');
  assert.equal(url.searchParams.get('api_key'), KEY);
  assert.equal(url.searchParams.get('include_adult'), 'false');
  assert.equal(url.searchParams.get('query'), 'Léon: The Professional');
  assert.match(calls[0].url, /query=L%C3%A9on%3A\+The\+Professional/);
  assert.ok(calls[0].init.signal instanceof AbortSignal, 'request carries a timeout signal');
});

test('details maps a film', async () => {
  const { fetch, calls } = fakeFetch(() => ({ body: fixture('movie-603') }));
  const m = await createTmdb({ apiKey: KEY, fetch }).details(603, 'movie');

  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/3/movie/603');
  assert.equal(url.searchParams.get('append_to_response'), 'credits,external_ids,translations');

  assert.equal(m.tmdbId, 603);
  assert.equal(m.mediaType, 'movie');
  assert.equal(m.title, 'The Matrix');
  assert.equal(m.originalTitle, 'The Matrix');
  assert.equal(m.year, 1999);
  assert.equal(m.runtimeMin, 136);
  assert.equal(m.rating, 8.3);
  assert.equal(m.imdbId, 'tt0133093');
  assert.deepEqual(m.genres, [28, 878]);
  assert.deepEqual(m.directors, ['Lana Wachowski', 'Lilly Wachowski']);
  assert.ok(m.cast.length <= 6);
  assert.deepEqual(m.cast, ['Keanu Reeves', 'Laurence Fishburne', 'Carrie-Anne Moss', 'Hugo Weaving', 'Gloria Foster', 'Joe Pantoliano']);
  assert.equal(m.seasons, null);
  assert.equal(m.tvdbId, null);
  assert.equal(m.posterPath, '/dXNAPwY7VrqMAo51EKhhCJfaGb5.jpg');
  assert.match(m.overviewEn, /computer hacker/);
  assert.equal(typeof m.overviewPl, 'string');
  assert.ok(m.overviewPl.length > 0);
  assert.match(m.overviewPl, /Thomas Anderson/);
  assert.deepEqual(m.castInfo.map((c) => c.name), m.cast);
  assert.deepEqual(m.castInfo[0], { name: 'Keanu Reeves', character: null, photoPath: null });
  assert.deepEqual(Object.keys(m).sort(), [
    'cast', 'castInfo', 'directors', 'genres', 'imdbId', 'mediaType', 'originalTitle', 'overviewEn', 'overviewPl',
    'posterPath', 'rating', 'runtimeMin', 'seasons', 'title', 'tmdbId', 'tvdbId', 'year',
  ]);
});

test('details maps a series', async () => {
  const { fetch, calls } = fakeFetch(() => ({ body: fixture('tv-95396') }));
  const m = await createTmdb({ apiKey: KEY, fetch }).details(95396, 'tv');

  assert.equal(new URL(calls[0].url).pathname, '/3/tv/95396');
  assert.equal(m.tmdbId, 95396);
  assert.equal(m.mediaType, 'tv');
  assert.equal(m.title, 'Severance');
  assert.equal(m.year, 2022);
  assert.equal(m.seasons, 3);
  assert.deepEqual(m.directors, ['Dan Erickson']);
  assert.equal(m.tvdbId, 371980);
  assert.equal(m.imdbId, 'tt11280740');
  assert.equal(m.runtimeMin, null);
  assert.equal(m.rating, 8.4);
  assert.deepEqual(m.genres, [18, 9648, 10765]);
  assert.equal(m.cast.length, 6);
  assert.match(m.overviewPl, /Mark/);
});

test('details with sparse data yields empty values', async () => {
  const sparse = fixture('movie-sparse');
  const { fetch } = fakeFetch(() => ({ body: sparse }));
  const tmdb = createTmdb({ apiKey: KEY, fetch });
  const m = await tmdb.details(999001, 'movie');

  assert.equal(m.title, 'Untitled Short');
  assert.equal(m.year, null);
  assert.equal(m.posterPath, null);
  assert.equal(m.overviewEn, null);
  assert.equal(m.overviewPl, null);
  assert.deepEqual(m.cast, []);
  assert.equal(m.castInfo, null, 'no credits in the answer: the cast is unknown, not empty');
  assert.deepEqual(m.directors, []);
  assert.deepEqual(m.genres, []);
  assert.equal(m.rating, null);
  assert.equal(m.runtimeMin, null);
  assert.equal(m.imdbId, null);

  // An absent release_date and an absent translations block are treated the same way.
  delete sparse.release_date;
  delete sparse.translations;
  const bare = await tmdb.details(999001, 'movie');
  assert.equal(bare.year, null);
  assert.equal(bare.overviewPl, null);
});

test('details gives the cast with roles and photos, de-duplicated, at most 6, and cast as their names', async () => {
  const { fetch } = fakeFetch(() => ({ body: fixture('movie-27205-cast') }));
  const m = await createTmdb({ apiKey: KEY, fetch }).details(27205, 'movie');

  assert.deepEqual(m.castInfo, [
    { name: 'Leonardo DiCaprio', character: 'Dom Cobb', photoPath: '/wo2hJpn04vbtmh0B9utCFdsQhxM.jpg' },
    { name: 'Joseph Gordon-Levitt', character: 'Arthur', photoPath: '/z2FA8js799xqtfiFjBTicFYdfk.jpg' },
    { name: 'Ken Watanabe', character: 'Saito', photoPath: null }, // no profile_path
    { name: 'Tom Hardy', character: null, photoPath: '/d81K0RH8UX7tZj49tZaQhZ9ewH.jpg' }, // empty character
    // the second "Leonardo DiCaprio" credit is left out
    { name: 'Elliot Page', character: 'Ariadne', photoPath: '/eCeFgzS8dYHnMfWQT0oQitCrsSz.jpg' },
    { name: 'Dileep Rao', character: 'Yusuf', photoPath: '/jRNn8SZqFXuI5wOOlHwYsWh0hXs.jpg' },
  ]);
  assert.deepEqual(m.cast, m.castInfo.map((c) => c.name));
  assert.deepEqual(m.directors, ['Christopher Nolan']);

  const { fetch: odd } = fakeFetch(() => ({
    body: { id: 1, title: 'Odd', credits: { cast: [{ name: 'A', profile_path: 'https://example.com/a.jpg' }, null, { character: 'X' }] } },
  }));
  const oddDetails = await createTmdb({ apiKey: KEY, fetch: odd }).details(1, 'movie');
  assert.deepEqual(oddDetails.castInfo, [{ name: 'A', character: null, photoPath: null }]);
  assert.deepEqual(oddDetails.cast, ['A']);
});

test('details tells an empty cast list ([]) from an answer without one (null)', async () => {
  const answer = (credits) => fakeFetch(() => ({ body: { id: 1, title: 'Short', ...credits } })).fetch;
  const detailsFor = (credits) => createTmdb({ apiKey: KEY, fetch: answer(credits) }).details(1, 'movie');

  const empty = await detailsFor({ credits: { cast: [], crew: [] } });
  assert.deepEqual(empty.castInfo, []);
  assert.deepEqual(empty.cast, []);

  for (const credits of [{}, { credits: null }, { credits: {} }, { credits: { cast: 'x' } }]) {
    const missing = await detailsFor(credits);
    assert.equal(missing.castInfo, null, JSON.stringify(credits));
    assert.deepEqual(missing.cast, []);
  }
});

test('providers maps the region and merges stream groups', async () => {
  const { fetch, calls } = fakeFetch(() => ({ body: fixture('providers-movie-603') }));
  const p = await createTmdb({ apiKey: KEY, fetch }).providers(603, 'movie', 'PL');

  assert.equal(new URL(calls[0].url).pathname, '/3/movie/603/watch/providers');
  assert.equal(p.link, 'https://www.themoviedb.org/movie/603-the-matrix/watch?locale=PL');
  // free (priority 1) + flatrate and ads both listing Amazon Prime Video (priority 2) → two entries.
  assert.deepEqual(p.stream, [
    { name: 'TVP VOD', logoPath: null },
    { name: 'Amazon Prime Video', logoPath: '/gMZdpavHmxFNnLpMHwVxfqeux2g.png' },
  ]);
  assert.equal(p.rent.length, 8);
  assert.deepEqual(p.rent[0], { name: 'Apple TV Store', logoPath: '/qdEGArH3lKfFnAtYXMkSYk5wxuG.png' });
  assert.deepEqual(p.buy.map((x) => x.name), ['Apple TV Store', 'YouTube', 'Amazon Video', 'CHILI', 'Rakuten TV', 'Pilot WP']);
});

test('providers returns null when the region is absent', async () => {
  const { fetch } = fakeFetch(() => ({ body: fixture('providers-movie-603') }));
  const tmdb = createTmdb({ apiKey: KEY, fetch });
  assert.equal(await tmdb.providers(603, 'movie', 'XX'), null);

  const { fetch: emptyFetch } = fakeFetch(() => ({ body: { id: 1, results: {} } }));
  assert.equal(await createTmdb({ apiKey: KEY, fetch: emptyFetch }).providers(1, 'tv', 'PL'), null);
});

test('missing key throws not_configured without calling fetch', async () => {
  for (const apiKey of [undefined, null, '']) {
    const { fetch, calls } = fakeFetch(emptyResults);
    const tmdb = createTmdb({ apiKey, fetch });
    for (const call of [() => tmdb.search('x'), () => tmdb.details(603, 'movie'), () => tmdb.providers(603, 'movie', 'PL')]) {
      await assert.rejects(call, (err) => err instanceof TmdbError && err.code === 'not_configured');
    }
    assert.equal(calls.length, 0);
  }
});

test('HTTP 404 throws not_found; HTTP 500 and a rejected fetch throw unavailable', async () => {
  const notFound = fakeFetch(() => ({ status: 404, body: { success: false, status_code: 34 } }));
  await assert.rejects(createTmdb({ apiKey: KEY, fetch: notFound.fetch }).details(1, 'movie'),
    (err) => err instanceof TmdbError && err.code === 'not_found');

  const broken = fakeFetch(() => ({ status: 500, body: {} }));
  await assert.rejects(createTmdb({ apiKey: KEY, fetch: broken.fetch }).search('x'),
    (err) => err instanceof TmdbError && err.code === 'unavailable');

  const rejecting = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(createTmdb({ apiKey: KEY, fetch: rejecting }).providers(1, 'tv', 'PL'),
    (err) => err instanceof TmdbError && err.code === 'unavailable');

  const timingOut = async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); };
  await assert.rejects(createTmdb({ apiKey: KEY, fetch: timingOut }).details(1, 'tv'),
    (err) => err instanceof TmdbError && err.code === 'unavailable');
});

test('HTTP 401 (a wrong key) throws key_rejected with a message that names the setting', async () => {
  const unauthorized = fakeFetch(() => ({ status: 401, body: { success: false, status_code: 7 } }));
  const tmdb = createTmdb({ apiKey: KEY, fetch: unauthorized.fetch });
  for (const call of [() => tmdb.search('x'), () => tmdb.details(603, 'movie'), () => tmdb.providers(603, 'movie', 'PL')]) {
    await assert.rejects(call, (err) => err instanceof TmdbError && err.code === 'key_rejected'
      && err.message === 'TMDB rejected the API key (check TMDB_API_KEY)');
  }
});

test('the key never appears in a thrown error message', async () => {
  const leakyReject = async (url) => { throw new Error(`connect ECONNREFUSED ${url}`); };
  const leakyStatus = async (url) => new Response(`bad gateway for ${url}`, { status: 502 });
  const leakyNotFound = async (url) => new Response(`no such thing: ${url}`, { status: 404 });
  const leakyBody = async (url) => new Response(`not json ${url}`, { status: 200 });
  const leakyUnauthorized = async (url) => new Response(`Invalid API key: ${url}`, { status: 401 });

  for (const fetch of [leakyReject, leakyStatus, leakyNotFound, leakyBody, leakyUnauthorized]) {
    const err = await createTmdb({ apiKey: KEY, fetch }).details(603, 'movie').then(() => null, (e) => e);
    assert.ok(err instanceof TmdbError, 'rejects with a TmdbError');
    for (const text of [err.message, err.stack, String(err), JSON.stringify(err), String(err.cause ?? '')]) {
      assert.equal(text.includes(KEY), false, `key leaked: ${err.code}`);
    }
  }
});
