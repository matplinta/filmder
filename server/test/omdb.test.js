import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOmdb, OmdbError } from '../omdb.js';

const KEY = 'test-omdb-key-41c7b2';
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/** A fake fetch that records every call and answers with `respond(url)` ({ status?, body?, text? }). */
function fakeFetch(respond) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const { status = 200, body, text } = respond(new URL(url));
    return new Response(text ?? JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, calls };
}

const answer = (body, status = 200) => fakeFetch(() => ({ status, body }));

/** Asserts that `promise` rejects with an OmdbError of `code` whose message holds neither key nor URL. */
async function rejectsWith(promise, code) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof OmdbError, `${err?.name}: ${err?.message}`);
    assert.equal(err.code, code);
    assert.equal(typeof err.message, 'string');
    assert.ok(err.message.length > 0);
    assert.equal(err.message.includes(KEY), false, err.message);
    assert.doesNotMatch(err.message, /:\/\/|apikey/i, err.message);
    assert.equal(err.cause, undefined, 'no cause that could carry the URL');
    return true;
  });
}

test('a film: IMDb rating, the Rotten Tomatoes score and its page address', async () => {
  const { fetch, calls } = answer(fixture('omdb-movie-tt0133093'));
  const omdb = createOmdb({ apiKey: KEY, fetch });

  assert.deepEqual(await omdb.ratings('tt0133093'), {
    imdbRating: 8.7, rtScore: 83, rtUrl: 'https://www.rottentomatoes.com/m/matrix/',
  });

  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin, 'https://www.omdbapi.com');
  assert.equal(url.pathname, '/');
  assert.equal(url.searchParams.get('i'), 'tt0133093');
  assert.equal(url.searchParams.get('apikey'), KEY);
  assert.equal(url.searchParams.get('tomatoes'), 'true', 'asks for the Rotten Tomatoes address too');
  assert.ok(calls[0].init.signal instanceof AbortSignal, 'the request carries a timeout signal');
});

test('a series with only an IMDb rating (tomatoURL "N/A")', async () => {
  const { fetch } = answer(fixture('omdb-series-tt0944947'));
  assert.deepEqual(await createOmdb({ apiKey: KEY, fetch }).ratings('tt0944947'), { imdbRating: 9.2, rtScore: null, rtUrl: null });
});

test('imdbRating "N/A" and an empty Ratings list give nulls', async () => {
  const { fetch } = answer(fixture('omdb-no-rating'));
  assert.deepEqual(await createOmdb({ apiKey: KEY, fetch }).ratings('tt0000001'), { imdbRating: null, rtScore: null, rtUrl: null });
});

test('tomatoURL is kept only as an http or https address on rottentomatoes.com, and always as https', async () => {
  const cases = [
    ['https://www.rottentomatoes.com/m/dune_part_two', 'https://www.rottentomatoes.com/m/dune_part_two'],
    ['https://rottentomatoes.com/m/matrix', 'https://rottentomatoes.com/m/matrix'],
    ['N/A', null],
    ['', null],
    [undefined, null],
    [null, null],
    [42, null],
    ['http://www.rottentomatoes.com/m/matrix', 'https://www.rottentomatoes.com/m/matrix'],
    ['http://evil.example/m/matrix', null],
    ['ftp://www.rottentomatoes.com/m/matrix', null],
    ['https://evil.example/m/matrix', null],
    ['https://www.rottentomatoes.com.evil.example/m/matrix', null],
    ['javascript:alert(1)', null],
    [`https://www.rottentomatoes.com/m/${'x'.repeat(400)}`, null],
  ];
  for (const [tomatoURL, expected] of cases) {
    const { fetch } = answer({ Response: 'True', imdbRating: '8.0', tomatoURL });
    const result = await createOmdb({ apiKey: KEY, fetch }).ratings('tt1');
    assert.deepEqual(result, { imdbRating: 8, rtScore: null, rtUrl: expected }, JSON.stringify(tomatoURL));
  }
});

test('odd answers are read defensively: anything unusable is null', async () => {
  const rt = (Value) => ({ Response: 'True', Ratings: [{ Source: 'Rotten Tomatoes', Value }] });
  const cases = [
    [{ Response: 'True' }, { imdbRating: null, rtScore: null }],
    [{ Response: 'True', imdbRating: '8.66', Ratings: 'Rotten Tomatoes: 83%' }, { imdbRating: 8.7, rtScore: null }],
    [{ Response: 'True', imdbRating: 8.1, Ratings: null }, { imdbRating: 8.1, rtScore: null }],
    [{ Response: 'True', imdbRating: '10.5' }, { imdbRating: null, rtScore: null }],
    [{ Response: 'True', imdbRating: '-1' }, { imdbRating: null, rtScore: null }],
    [{ Response: 'True', imdbRating: '' }, { imdbRating: null, rtScore: null }],
    [{ Response: 'True', imdbRating: 'eight' }, { imdbRating: null, rtScore: null }],
    [{ Response: 'True', imdbRating: '0' }, { imdbRating: 0, rtScore: null }],
    [rt('100%'), { imdbRating: null, rtScore: 100 }],
    [rt('0%'), { imdbRating: null, rtScore: 0 }],
    [rt(' 83 % '), { imdbRating: null, rtScore: 83 }],
    [rt('101%'), { imdbRating: null, rtScore: null }],
    [rt('83'), { imdbRating: null, rtScore: null }],
    [rt('83.5%'), { imdbRating: null, rtScore: null }],
    [rt('N/A'), { imdbRating: null, rtScore: null }],
    [rt(83), { imdbRating: null, rtScore: null }],
    [{ Response: 'True', Ratings: [null, 'x', { Source: 'Metacritic', Value: '73/100' }, { Source: 'Rotten Tomatoes', Value: '91%' }] },
      { imdbRating: null, rtScore: 91 }],
  ];
  for (const [body, expected] of cases) {
    const { fetch } = answer(body);
    assert.deepEqual(await createOmdb({ apiKey: KEY, fetch }).ratings('tt1'), { ...expected, rtUrl: null }, JSON.stringify(body));
  }
});

test('"Incorrect IMDb ID." is not_found', async () => {
  const { fetch } = answer(fixture('omdb-error-incorrect-id'));
  await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt9999999999'), 'not_found');
});

test('a well-formed id OMDb does not have ("Error getting data.") is not_found', async () => {
  const { fetch } = answer(fixture('omdb-error-getting-data'));
  await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt9999998'), 'not_found');
});

test('any other HTTP 200 with Response "False" is not_found, unless it names the key or the limit', async () => {
  for (const body of [
    { Response: 'False', Error: 'Movie not found!' },
    { Response: 'False', Error: 'Something new' },
    { Response: 'False' },
  ]) {
    const { fetch } = answer(body);
    await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt0133093'), 'not_found');
  }
});

test('an id that is not tt and digits is not_found without a request', async () => {
  const { fetch, calls } = answer(fixture('omdb-movie-tt0133093'));
  const omdb = createOmdb({ apiKey: KEY, fetch });
  for (const id of ['', 'tt', '0133093', 'nm0000206', 'tt0133093x', 'tt01&apikey=x', ' tt0133093', null, undefined, 133093]) {
    await rejectsWith(omdb.ratings(id), 'not_found');
  }
  assert.equal(calls.length, 0);
});

test('a wrong key (HTTP 401) is key_rejected', async () => {
  const { fetch } = answer(fixture('omdb-error-invalid-key'), 401);
  await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt0133093'), 'key_rejected');
});

test('the daily limit (HTTP 401, other text) is limit', async () => {
  const { fetch } = answer(fixture('omdb-error-limit'), 401);
  const omdb = createOmdb({ apiKey: KEY, fetch });
  await rejectsWith(omdb.ratings('tt0133093'), 'limit');
  await omdb.ratings('tt0133093').catch((err) => assert.match(err.message, /limit/i));
});

test('an unrecognised 401 is key_rejected, also without a readable body', async () => {
  for (const respond of [
    () => ({ status: 401, body: { Response: 'False', Error: 'Something new' } }),
    () => ({ status: 401, text: '<html>Unauthorized</html>' }),
    () => ({ status: 401, text: '' }),
  ]) {
    const { fetch } = fakeFetch(respond);
    await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt0133093'), 'key_rejected');
  }
});

test('the same error texts are recognised when they come with HTTP 200', async () => {
  for (const [name, code] of [['omdb-error-invalid-key', 'key_rejected'], ['omdb-error-limit', 'limit']]) {
    const { fetch } = answer(fixture(name));
    await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt0133093'), code);
  }
});

test('other failures are unavailable: server errors, unreadable or unexpected answers, network errors', async () => {
  const responders = [
    () => ({ status: 500, body: { Response: 'False', Error: 'Oops' } }),
    () => ({ status: 503, text: 'busy' }),
    () => ({ status: 404, text: 'Not found' }),
    () => ({ text: 'not json' }),
    () => ({ body: null }),
    () => ({ body: [1, 2] }),
    () => ({ status: 502, body: { Response: 'False', Error: 'Error getting data.' } }),
  ];
  for (const respond of responders) {
    const { fetch } = fakeFetch(respond);
    await rejectsWith(createOmdb({ apiKey: KEY, fetch }).ratings('tt0133093'), 'unavailable');
  }

  // A network failure whose message and cause hold the whole address, key included.
  const url = `https://www.omdbapi.com/?i=tt0133093&apikey=${KEY}`;
  const leaky = async () => { throw Object.assign(new TypeError(`fetch failed: ${url}`), { cause: new Error(url) }); };
  const omdb = createOmdb({ apiKey: KEY, fetch: leaky });
  await rejectsWith(omdb.ratings('tt0133093'), 'unavailable');
  await omdb.ratings('tt0133093').catch((err) => assert.match(err.message, /TypeError/));
});

test('a slow answer times out as unavailable after timeoutMs', async () => {
  // Waits for the abort signal, like a real fetch whose server never answers.
  const slow = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
  const started = Date.now();
  const omdb = createOmdb({ apiKey: KEY, fetch: slow, timeoutMs: 50 });
  await rejectsWith(omdb.ratings('tt0133093'), 'unavailable');
  assert.ok(Date.now() - started < 2000);
  await omdb.ratings('tt0133093').catch((err) => assert.match(err.message, /TimeoutError/));

  // A per-call limit overrides the client's.
  const patient = createOmdb({ apiKey: KEY, fetch: slow, timeoutMs: 60_000 });
  await rejectsWith(patient.ratings('tt0133093', { timeoutMs: 30 }), 'unavailable');
});

test('without a key: not_configured, and no request', async () => {
  const { fetch, calls } = answer(fixture('omdb-movie-tt0133093'));
  for (const apiKey of [undefined, null, '']) {
    await rejectsWith(createOmdb({ apiKey, fetch }).ratings('tt0133093'), 'not_configured');
  }
  assert.equal(calls.length, 0);
});

test('a custom base address is used as given', async () => {
  const { fetch, calls } = answer(fixture('omdb-series-tt0944947'));
  await createOmdb({ apiKey: KEY, fetch, baseUrl: 'http://omdb.test/api/' }).ratings('tt0944947');
  const url = new URL(calls[0].url);
  assert.equal(`${url.origin}${url.pathname}`, 'http://omdb.test/api/');
  assert.equal(url.searchParams.get('i'), 'tt0944947');
});

test('no fixture holds a key', () => {
  for (const name of ['omdb-movie-tt0133093', 'omdb-series-tt0944947', 'omdb-no-rating',
    'omdb-error-incorrect-id', 'omdb-error-getting-data', 'omdb-error-invalid-key', 'omdb-error-limit']) {
    const text = readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /apikey/i, name);
  }
});
