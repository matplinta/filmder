import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateItem } from '../items.js';
import { openDb, insertItem, getItem, deleteItem, updateItem, listItems, setRatings } from '../db.js';
import { OmdbError, createOmdb } from '../omdb.js';
import { createRatingsPass } from '../ratings.js';

const KEY = 'test-omdb-key-pass-93be0d';
const OLD = '2020-01-01T00:00:00.000Z';
// In the past, so no stored timestamp is ever later than the real clock.
const NOW = Date.parse('2026-06-01T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

/** A title with an IMDb id (tt<n>) and no ratings yet (rtUrl null: as stored since 0.4.0). */
const title = (n, over = {}) => validateItem({
  tmdbId: n, mediaType: 'movie', imdbId: `tt${n}`, title: `Title ${n}`, updatedAt: OLD, rtUrl: null, ...over,
});

const rtUrlFor = (imdbId) => `https://www.rottentomatoes.com/m/title_${imdbId.slice(2)}`;
const ratingsFor = (imdbId) => ({ imdbRating: Number(imdbId.slice(2)) % 10, rtScore: 50, rtUrl: rtUrlFor(imdbId) });

/**
 * A stand-in for the OMDb client's ratings(). `answers[imdbId]` is an Error to throw, a function
 * (called with the call number; may return or throw), or nothing for the default ratings.
 */
function fakeOmdb(answers = {}) {
  const calls = [];
  return {
    calls,
    async ratings(imdbId) {
      calls.push(imdbId);
      await new Promise((resolve) => setImmediate(resolve));
      let answer = answers[imdbId];
      if (typeof answer === 'function') answer = await answer(calls.length);
      if (answer instanceof Error) throw answer;
      return answer ?? ratingsFor(imdbId);
    },
  };
}

/** A pass over `db` with an instant, recorded delay, a settable clock and logs kept in a list. */
function setup({ db = openDb(':memory:'), omdb = fakeOmdb(), ...options } = {}) {
  const logs = [];
  const sleeps = [];
  const clock = { now: NOW };
  const pass = createRatingsPass({
    db,
    omdb,
    log: (line) => logs.push(line),
    sleep: async (ms) => { sleeps.push(ms); },
    now: () => clock.now,
    ...options,
  });
  return { db, omdb, logs, sleeps, clock, pass };
}

const unavailable = () => new OmdbError('unavailable', 'OMDb answered with HTTP 503');
const ratingsOf = (item) => [item.imdbRating, item.rtScore, item.ratingsAt];

test('asks for every title with an IMDb id that was never asked, one at a time, 250 ms apart', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const custom = insertItem(db, validateItem({ title: 'Kingsajz', mediaType: 'movie' }));
  const noImdb = insertItem(db, title(2, { imdbId: null }));
  const fresh = insertItem(db, title(3, { imdbRating: 6, ratingsAt: iso(NOW - DAY) }));
  const b = insertItem(db, title(4, { mediaType: 'tv' }));
  const { omdb, logs, sleeps, pass } = setup({ db });

  const summary = await pass.request();

  assert.deepEqual(omdb.calls, ['tt1', 'tt4']);
  assert.deepEqual(sleeps, [250], 'a pause between two requests, none before the first');
  assert.deepEqual(summary, { total: 2, filled: 2, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(getItem(db, a.id), { ...a, imdbRating: 1, rtScore: 50, rtUrl: rtUrlFor('tt1'), ratingsAt: iso(NOW) });
  assert.deepEqual(getItem(db, b.id), { ...b, imdbRating: 4, rtScore: 50, rtUrl: rtUrlFor('tt4'), ratingsAt: iso(NOW) });
  assert.equal(getItem(db, a.id).updatedAt, OLD, 'updatedAt unchanged');
  for (const item of [custom, noImdb, fresh]) assert.deepEqual(getItem(db, item.id), item);
  assert.deepEqual(logs, ['Ratings from OMDb: 2 of 2 titles updated']);

  // Nothing due: the next pass asks nothing and says nothing.
  assert.deepEqual(await pass.request(), { total: 0, filled: 0, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.equal(omdb.calls.length, 2);
  assert.equal(logs.length, 1);
});

test('never-asked titles come first, then those asked more than 30 days ago, oldest first', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1, { imdbRating: 7, ratingsAt: iso(NOW - 40 * DAY) }));
  insertItem(db, title(2, { imdbRating: 7, ratingsAt: iso(NOW - 29 * DAY) }));
  insertItem(db, title(3));
  insertItem(db, title(4, { imdbRating: 7, ratingsAt: iso(NOW - 90 * DAY) }));
  insertItem(db, title(5));
  const { omdb, pass } = setup({ db });

  assert.equal((await pass.request()).filled, 4);
  assert.deepEqual(omdb.calls, ['tt3', 'tt5', 'tt4', 'tt1']);
});

test('a title becomes due again 30 days after it was asked', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const { omdb, clock, pass } = setup({ db });
  await pass.request();
  assert.equal(getItem(db, a.id).ratingsAt, iso(NOW));

  clock.now = NOW + 30 * DAY - 1;
  assert.equal((await pass.request()).total, 0);
  assert.equal(omdb.calls.length, 1);

  clock.now = NOW + 30 * DAY + 1;
  assert.equal((await pass.request()).filled, 1);
  assert.deepEqual(omdb.calls, ['tt1', 'tt1']);
  assert.equal(getItem(db, a.id).ratingsAt, iso(clock.now));
});

test('an answer is stored as found: either value may be null, and a refresh replaces old values', async () => {
  const db = openDb(':memory:');
  const series = insertItem(db, title(1, { mediaType: 'tv' }));
  const unrated = insertItem(db, title(2));
  const stale = insertItem(db, title(3, { imdbRating: 5, rtScore: 40, ratingsAt: iso(NOW - 60 * DAY) }));
  const omdb = fakeOmdb({
    tt1: { imdbRating: 9.2, rtScore: null },
    tt2: { imdbRating: null, rtScore: null },
    tt3: { imdbRating: null, rtScore: 99 },
  });
  const { pass } = setup({ db, omdb });

  assert.equal((await pass.request()).filled, 3);
  assert.deepEqual(ratingsOf(getItem(db, series.id)), [9.2, null, iso(NOW)]);
  assert.deepEqual(ratingsOf(getItem(db, unrated.id)), [null, null, iso(NOW)]);
  assert.deepEqual(ratingsOf(getItem(db, stale.id)), [null, 99, iso(NOW)]);
});

test('the Rotten Tomatoes address is stored with the scores; an answer without one, or "no such title", clears an old one', async () => {
  const db = openDb(':memory:');
  const OLD_URL = 'https://www.rottentomatoes.com/m/old_address';
  const stale = { imdbRating: 5, rtScore: 40, rtUrl: OLD_URL, ratingsAt: iso(NOW - 60 * DAY) };
  const found = insertItem(db, title(1, stale));
  const gone = insertItem(db, title(2, stale));
  const unknown = insertItem(db, title(3, stale));
  const junk = insertItem(db, title(4));
  // Ratings from before the address existed (a 0.3.0 backup: no rtUrl key): kept, but due again.
  const migrated = insertItem(db, title(5, { imdbRating: 7.1, rtScore: 66, rtUrl: undefined, ratingsAt: iso(NOW - DAY) }));
  assert.deepEqual(ratingsOf(migrated), [7.1, 66, null]);
  const omdb = fakeOmdb({
    tt1: { imdbRating: 8.7, rtScore: 83, rtUrl: 'https://www.rottentomatoes.com/m/matrix/' },
    tt2: { imdbRating: 9.2, rtScore: null, rtUrl: null },
    tt3: new OmdbError('not_found', 'OMDb has no such title'),
    tt4: { imdbRating: 6, rtScore: 60, rtUrl: 'https://evil.example/m/x' },
  });
  await setup({ db, omdb }).pass.request();

  const rt = (item) => getItem(db, item.id).rtUrl;
  assert.equal(rt(found), 'https://www.rottentomatoes.com/m/matrix/');
  assert.equal(rt(gone), null);
  assert.equal(rt(unknown), null);
  assert.equal(rt(junk), null, 'cleaned: only an https address on rottentomatoes.com');
  assert.deepEqual(ratingsOf(getItem(db, junk.id)), [6, 60, iso(NOW)]);
  assert.equal(rt(migrated), rtUrlFor('tt5'));
  assert.equal(getItem(db, migrated.id).ratingsAt, iso(NOW));
});

test('an answer is cleaned like any stored rating before it is written', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const b = insertItem(db, title(2));
  const omdb = fakeOmdb({ tt1: { imdbRating: 8.66, rtScore: 83.5 }, tt2: { imdbRating: 11, rtScore: '91' } });
  await setup({ db, omdb }).pass.request();
  assert.deepEqual(ratingsOf(getItem(db, a.id)), [8.7, null, iso(NOW)]);
  assert.deepEqual(ratingsOf(getItem(db, b.id)), [null, 91, iso(NOW)]);
});

test('"Incorrect IMDb ID" stores nulls and ratingsAt, so the title is not asked again for 30 days', async () => {
  const db = openDb(':memory:');
  const wrong = insertItem(db, title(1, { imdbRating: 7, rtScore: 70, ratingsAt: iso(NOW - 31 * DAY) }));
  const ok = insertItem(db, title(2));
  const omdb = fakeOmdb({ tt1: new OmdbError('not_found', 'OMDb does not know this IMDb id') });
  const { logs, pass } = setup({ db, omdb });

  const summary = await pass.request();

  assert.deepEqual(summary, { total: 2, filled: 1, notFound: 1, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(ratingsOf(getItem(db, wrong.id)), [null, null, iso(NOW)]);
  assert.equal(getItem(db, ok.id).ratingsAt, iso(NOW));
  assert.deepEqual(logs, ['Ratings from OMDb: 1 of 2 titles updated, 1 unknown to OMDb']);
  assert.equal((await pass.request()).total, 0, 'not due again');
});

test('titles OMDb does not have ("Error getting data.") count as asked; the pass goes on past them', async () => {
  const db = openDb(':memory:');
  const missing = [1, 2, 3].map((n) => insertItem(db, title(9999990 + n)));
  const known = insertItem(db, title(4));
  const calls = [];
  const fetch = async (url) => {
    const id = new URL(url).searchParams.get('i');
    calls.push(id);
    const body = id === 'tt4'
      ? { Response: 'True', imdbRating: '7.9', Ratings: [{ Source: 'Rotten Tomatoes', Value: '88%' }], tomatoURL: 'https://www.rottentomatoes.com/m/known' }
      : { Response: 'False', Error: 'Error getting data.' };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { logs, clock, pass } = setup({ db, omdb: createOmdb({ apiKey: KEY, fetch }) });

  const summary = await pass.request();

  assert.deepEqual(summary, { total: 4, filled: 1, notFound: 3, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(calls, ['tt9999991', 'tt9999992', 'tt9999993', 'tt4']);
  for (const item of missing) assert.deepEqual(ratingsOf(getItem(db, item.id)), [null, null, iso(NOW)]);
  assert.deepEqual(ratingsOf(getItem(db, known.id)), [7.9, 88, iso(NOW)]);
  assert.equal(getItem(db, known.id).rtUrl, 'https://www.rottentomatoes.com/m/known');
  assert.deepEqual(logs, ['Ratings from OMDb: 1 of 4 titles updated, 3 unknown to OMDb']);

  clock.now = NOW + DAY;
  assert.equal((await pass.request()).total, 0, 'not asked again the next day');
  assert.equal(calls.length, 4);
  clock.now = NOW + 31 * DAY;
  assert.equal((await pass.request()).notFound, 3, 'asked again after 30 days');
});

test('a stored IMDb id that is not tt and digits is treated as unknown, without a request', async () => {
  const db = openDb(':memory:');
  const odd = insertItem(db, title(1, { imdbId: 'nm0000206' }));
  const calls = [];
  const fetch = async (url) => {
    calls.push(String(url));
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { pass } = setup({ db, omdb: createOmdb({ apiKey: KEY, fetch }) });

  assert.equal((await pass.request()).notFound, 1);
  assert.deepEqual(calls, []);
  assert.deepEqual(ratingsOf(getItem(db, odd.id)), [null, null, iso(NOW)]);
});

for (const [code, message] of [
  ['not_configured', 'OMDb is not configured (OMDB_API_KEY is not set)'],
  ['key_rejected', 'OMDb rejected the API key (check OMDB_API_KEY)'],
  ['limit', "OMDb's daily request limit is reached"],
]) {
  test(`${code} stops the pass at once with one log line and writes nothing; the next pass carries on`, async () => {
    const db = openDb(':memory:');
    for (const n of [1, 2, 3]) insertItem(db, title(n));
    const before = listItems(db);
    let refusing = true;
    const omdb = fakeOmdb({ tt1: () => (refusing ? new OmdbError(code, message) : undefined) });
    const { logs, pass } = setup({ db, omdb });

    const summary = await pass.request();

    assert.deepEqual(omdb.calls, ['tt1']);
    assert.equal(summary.stoppedBy, code);
    assert.equal(summary.filled, 0);
    assert.deepEqual(listItems(db), before);
    assert.equal(logs.length, 1);
    assert.ok(logs[0].startsWith('Ratings from OMDb: 0 of 3 titles updated; stopped: '), logs[0]);
    assert.ok(logs[0].includes(message), logs[0]);

    refusing = false;
    assert.equal((await pass.request()).filled, 3);
    assert.deepEqual(omdb.calls, ['tt1', 'tt1', 'tt2', 'tt3']);
  });
}

test('the daily limit says that the next pass carries on', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  const omdb = fakeOmdb({ tt1: new OmdbError('limit', "OMDb's daily request limit is reached") });
  const { logs, pass } = setup({ db, omdb });
  await pass.request();
  assert.deepEqual(logs, [
    "Ratings from OMDb: 0 of 1 title updated; stopped: OMDb's daily request limit is reached; the next pass carries on",
  ]);
});

test('three failures in a row stop the pass; each title is asked at most once per pass', async () => {
  const db = openDb(':memory:');
  for (const n of [1, 2, 3, 4, 5]) insertItem(db, title(n));
  let down = true;
  const flaky = () => (down ? unavailable() : undefined);
  const omdb = fakeOmdb({ tt1: flaky, tt2: flaky, tt3: flaky, tt4: flaky, tt5: flaky });
  const { logs, pass } = setup({ db, omdb });

  const first = await pass.request();
  assert.deepEqual(first, { total: 5, filled: 0, notFound: 0, skipped: 0, failed: 3, stoppedBy: 'failures' });
  assert.deepEqual(omdb.calls, ['tt1', 'tt2', 'tt3']);
  assert.deepEqual(logs, [
    'Ratings from OMDb: 0 of 5 titles updated, 3 failed; stopped: 3 failures in a row, the last: '
    + 'OMDb answered with HTTP 503; the next pass tries again',
  ]);
  assert.ok(listItems(db).every((i) => i.ratingsAt === null), 'a failure writes nothing');

  down = false;
  assert.deepEqual(await pass.request(), { total: 5, filled: 5, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
});

test('a title that keeps failing is asked once per pass, also when passes are requested meanwhile', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  insertItem(db, title(2));
  const omdb = fakeOmdb({ tt1: unavailable() });
  const { pass } = setup({ db, omdb });

  const requests = [pass.request(), pass.request(), pass.request(), pass.request()];
  const [a, b] = await Promise.all(requests);

  assert.deepEqual(a, { total: 2, filled: 1, notFound: 0, skipped: 0, failed: 1, stoppedBy: null });
  assert.deepEqual(b, { total: 1, filled: 0, notFound: 0, skipped: 0, failed: 1, stoppedBy: null });
  assert.deepEqual(omdb.calls, ['tt1', 'tt2', 'tt1'], 'two passes in all, the failing title once in each');
});

test('a title deleted, re-matched or refreshed during the pass is not written', async () => {
  const db = openDb(':memory:');
  const deleted = insertItem(db, title(1));
  const rematched = insertItem(db, title(2));
  const refreshed = insertItem(db, title(3));
  const kept = insertItem(db, title(4));
  const omdb = fakeOmdb({
    tt1: () => { deleteItem(db, deleted.id); },
    tt2: () => { updateItem(db, rematched.id, { tmdbId: 20, imdbId: 'tt20', imdbRating: null, rtScore: null, ratingsAt: null }); },
    // An add or re-match stored its own fresh lookup meanwhile: the pass leaves the row as it is.
    tt3: () => { setRatings(db, refreshed.id, { imdbId: 'tt3', imdbRating: 1.5, rtScore: 15, ratingsAt: iso(NOW + 1) }); },
  });
  const { pass } = setup({ db, omdb });

  const summary = await pass.request();

  assert.equal(getItem(db, deleted.id), null);
  assert.deepEqual(ratingsOf(getItem(db, rematched.id)), [null, null, null], 'the new IMDb id waits for its own lookup');
  assert.equal(summary.skipped, 2);
  assert.equal(summary.filled, 2);
  assert.deepEqual(ratingsOf(getItem(db, kept.id)), [4, 50, iso(NOW)]);
  assert.equal(getItem(db, refreshed.id).imdbRating, 3, 'both answers came from OMDb; the later one is stored');
});

test('a title refreshed or deleted before its turn is skipped without asking OMDb', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  const b = insertItem(db, title(2));
  const c = insertItem(db, title(3));
  const omdb = fakeOmdb({
    tt1: () => {
      setRatings(db, b.id, { imdbId: 'tt2', imdbRating: 2, rtScore: null, ratingsAt: iso(NOW) });
      deleteItem(db, c.id);
    },
  });
  const { sleeps, pass } = setup({ db, omdb });

  const summary = await pass.request();

  assert.deepEqual(summary, { total: 3, filled: 1, notFound: 0, skipped: 2, failed: 0, stoppedBy: null });
  assert.deepEqual(omdb.calls, ['tt1']);
  assert.deepEqual(sleeps, [250], 'one pause after the request, none between skipped titles');
});

test('a request during a pass leads to exactly one more pass', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  insertItem(db, title(2));
  let late;
  const omdb = fakeOmdb({ tt1: () => { late = insertItem(db, title(3)); } });
  const { logs, pass } = setup({ db, omdb });

  const first = pass.request();
  const second = pass.request();
  const third = pass.request();
  assert.equal(second, third, 'requests during a pass share the next one');

  const [a, b] = await Promise.all([first, second, third]);
  assert.equal(a.filled, 2);
  assert.equal(b.filled, 1);
  assert.deepEqual(omdb.calls, ['tt1', 'tt2', 'tt3']);
  assert.equal(getItem(db, late.id).ratingsAt, iso(NOW));
  assert.equal(logs.length, 2);
});

test('no log line holds the key or a URL', async () => {
  const db = openDb(':memory:');
  for (const n of [1, 2, 3]) insertItem(db, title(n));
  const url = `https://www.omdbapi.com/?i=tt1&apikey=${KEY}`;
  const leaky = () => Object.assign(new Error(`connect ECONNREFUSED ${url}`), { cause: url });
  const omdb = fakeOmdb({ tt1: leaky, tt2: leaky, tt3: leaky });
  const { logs, pass } = setup({ db, omdb });

  await pass.request();

  assert.equal(logs.length, 1);
  for (const line of logs) {
    assert.equal(line.includes(KEY), false, line);
    assert.doesNotMatch(line, /:\/\/|apikey/i, line);
  }
});

test('the real client over a failing network: no key in the log either', async () => {
  const db = openDb(':memory:');
  for (const n of [1, 2, 3]) insertItem(db, title(n));
  const fetch = async (url) => { throw new TypeError(`fetch failed for ${url}`); };
  const { logs, pass } = setup({ db, omdb: createOmdb({ apiKey: KEY, fetch }) });

  assert.equal((await pass.request()).stoppedBy, 'failures');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].includes(KEY), false, logs[0]);
  assert.match(logs[0], /OMDb could not be reached \(TypeError\)/);
});

test('stop: a running pass writes nothing more, later requests do nothing', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const b = insertItem(db, title(2));
  let pass;
  const omdb = fakeOmdb({ tt1: () => { pass.stop(); } });
  ({ pass } = setup({ db, omdb }));

  const [summary, next] = await Promise.all([pass.request(), pass.request()]);

  assert.equal(summary.stoppedBy, 'stop');
  assert.equal(next, null, 'the queued pass does not run');
  assert.deepEqual(getItem(db, a.id), a, 'the answer that came after stop() is not written');
  assert.deepEqual(getItem(db, b.id), b);
  assert.deepEqual(omdb.calls, ['tt1']);
  assert.equal(await pass.request(), null);
});

test('a closed database is never written to, and a database failure never escapes', async (t) => {
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const closing = openDb(':memory:');
  insertItem(closing, title(1));
  insertItem(closing, title(2));
  const one = setup({ db: closing, omdb: fakeOmdb({ tt1: () => { closing.close(); } }) });
  assert.equal((await one.pass.request()).stoppedBy, 'stop');
  assert.deepEqual(one.logs, []);

  const broken = openDb(':memory:');
  broken.exec('DROP TABLE items');
  const two = setup({ db: broken });
  assert.equal((await two.pass.request()).stoppedBy, 'error');
  assert.equal(two.logs.length, 1);
  assert.match(two.logs[0], /^Ratings from OMDb: .*stopped: the database failed/);

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});
