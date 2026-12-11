import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateItem } from '../items.js';
import { openDb, insertItem, getItem, deleteItem, updateItem, listItems, replaceAll } from '../db.js';
import { TmdbError, createTmdb } from '../tmdb.js';
import { createCastBackfill } from '../backfill.js';
import { KEY } from './helpers.js';

const OLD = '2020-01-01T00:00:00.000Z';

/** A title as it is before the fill-in: names only, castInfo null. */
const title = (tmdbId, over = {}) => validateItem({
  tmdbId, mediaType: 'movie', title: `Title ${tmdbId}`, cast: [`Old Name ${tmdbId}`], updatedAt: OLD, ...over,
});

const castFor = (tmdbId) => [
  { name: `Star ${tmdbId}`, character: `Hero ${tmdbId}`, photoPath: `/star-${tmdbId}.jpg` },
  { name: `Second ${tmdbId}`, character: null, photoPath: null },
];

/**
 * A stand-in for the TMDB client's details(). `answers[tmdbId]` is an Error to throw, a function
 * (called with the call number; may return or throw), or nothing for the default cast.
 */
function fakeTmdb(answers = {}) {
  const calls = [];
  return {
    calls,
    async details(tmdbId, mediaType) {
      calls.push([tmdbId, mediaType]);
      await new Promise((resolve) => setImmediate(resolve));
      let answer = answers[tmdbId];
      if (typeof answer === 'function') answer = await answer(calls.length);
      if (answer instanceof Error) throw answer;
      if (answer) return answer;
      const castInfo = castFor(tmdbId);
      return { tmdbId, mediaType, title: `Title ${tmdbId}`, cast: castInfo.map((m) => m.name), castInfo };
    },
  };
}

/** A backfill over `db` with an instant, recorded delay and logs kept in a list. */
function setup({ db = openDb(':memory:'), tmdb = fakeTmdb(), ...options } = {}) {
  const logs = [];
  const sleeps = [];
  const backfill = createCastBackfill({
    db,
    tmdb,
    log: (line) => logs.push(line),
    sleep: async (ms) => { sleeps.push(ms); },
    ...options,
  });
  return { db, tmdb, logs, sleeps, backfill };
}

const unavailable = () => new TmdbError('unavailable', 'TMDB answered with HTTP 503');

test('fills in every title with a match and no castInfo, one at a time, 250 ms apart', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const unmatched = insertItem(db, title(null, { title: 'Kingsajz' }));
  const done = insertItem(db, title(2, { castInfo: [{ name: 'Already' }] }));
  const b = insertItem(db, title(3, { mediaType: 'tv' }));
  const { tmdb, logs, sleeps, backfill } = setup({ db });

  const summary = await backfill.request();

  assert.deepEqual(tmdb.calls, [[1, 'movie'], [3, 'tv']]);
  assert.deepEqual(sleeps, [250], 'a pause between two requests, none before the first');
  assert.deepEqual(summary, { total: 2, filled: 2, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(getItem(db, a.id), { ...a, cast: ['Star 1', 'Second 1'], castInfo: castFor(1) });
  assert.deepEqual(getItem(db, b.id), { ...b, cast: ['Star 3', 'Second 3'], castInfo: castFor(3) });
  assert.equal(getItem(db, a.id).updatedAt, OLD, 'updatedAt unchanged');
  assert.deepEqual(getItem(db, unmatched.id), unmatched);
  assert.deepEqual(getItem(db, done.id), done);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^Cast fill-in: 2 of 2 titles filled in$/);

  // Nothing left: the next pass asks nothing and says nothing.
  assert.deepEqual(await backfill.request(), { total: 0, filled: 0, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.equal(tmdb.calls.length, 2);
  assert.equal(logs.length, 1);
});

test('the answer is cleaned like any stored cast before it is written', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const tmdb = fakeTmdb({
    1: {
      title: 'Title 1',
      cast: ['ignored'],
      castInfo: [{ name: ' A ', character: '', photoPath: '/a/../b.jpg' }, { name: 'A' }, { character: 'x' }],
    },
  });
  await setup({ db, tmdb }).backfill.request();
  assert.deepEqual(getItem(db, a.id), { ...a, cast: ['A'], castInfo: [{ name: 'A', character: null, photoPath: null }] });
});

test('a title TMDB no longer has gets castInfo [] and keeps its names; an empty cast clears them', async () => {
  const db = openDb(':memory:');
  const gone = insertItem(db, title(1));
  const noCast = insertItem(db, title(2));
  const tmdb = fakeTmdb({
    1: new TmdbError('not_found', 'TMDB has no such title'),
    2: { title: 'Title 2', cast: [], castInfo: [] },
  });
  const { logs, backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 2, filled: 1, notFound: 1, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(getItem(db, gone.id), { ...gone, castInfo: [] });
  assert.deepEqual(getItem(db, gone.id).cast, ['Old Name 1']);
  assert.deepEqual(getItem(db, noCast.id), { ...noCast, cast: [], castInfo: [] });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /1 of 2 titles filled in, 1 not on TMDB/);
});

for (const [code, message] of [
  ['not_configured', 'TMDB is not configured (TMDB_API_KEY is not set)'],
  ['key_rejected', 'TMDB rejected the API key (check TMDB_API_KEY)'],
]) {
  test(`${code} stops the pass at once with one log line and writes nothing`, async () => {
    const db = openDb(':memory:');
    for (const id of [1, 2, 3]) insertItem(db, title(id));
    const before = listItems(db);
    const tmdb = fakeTmdb({ 1: new TmdbError(code, message) });
    const { logs, backfill } = setup({ db, tmdb });

    const summary = await backfill.request();

    assert.equal(tmdb.calls.length, 1);
    assert.equal(summary.stoppedBy, code);
    assert.equal(summary.filled, 0);
    assert.deepEqual(listItems(db), before);
    assert.equal(logs.length, 1);
    assert.ok(logs[0].includes(message), logs[0]);
  });
}

test('three failures in a row stop the pass; a later request tries again', async () => {
  const db = openDb(':memory:');
  for (const id of [1, 2, 3, 4, 5]) insertItem(db, title(id));
  let down = true;
  const flaky = () => (down ? unavailable() : undefined);
  const tmdb = fakeTmdb({ 1: flaky, 2: flaky, 3: flaky, 4: flaky, 5: flaky });
  const { logs, backfill } = setup({ db, tmdb });

  const first = await backfill.request();
  assert.deepEqual(first, { total: 5, filled: 0, notFound: 0, skipped: 0, failed: 3, stoppedBy: 'failures' });
  assert.deepEqual(tmdb.calls.map(([id]) => id), [1, 2, 3]);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /3 failures in a row/);
  assert.match(logs[0], /HTTP 503/);
  assert.ok(listItems(db).every((i) => i.castInfo === null));

  down = false;
  const second = await backfill.request();
  assert.deepEqual(second, { total: 5, filled: 5, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.equal(logs.length, 2);
});

test('failures that are not in a row do not stop the pass', async () => {
  const db = openDb(':memory:');
  for (const id of [1, 2, 3, 4, 5]) insertItem(db, title(id));
  const tmdb = fakeTmdb({ 1: unavailable(), 2: unavailable(), 4: unavailable(), 5: unavailable() });
  const { logs, backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 5, filled: 1, notFound: 0, skipped: 0, failed: 4, stoppedBy: null });
  assert.equal(tmdb.calls.length, 5);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /1 of 5 titles filled in, 4 failed$/);
});

test('a title deleted, re-matched or filled in during the pass is not written', async () => {
  const db = openDb(':memory:');
  const deleted = insertItem(db, title(1));
  const rematched = insertItem(db, title(2));
  const filled = insertItem(db, title(3));
  const kept = insertItem(db, title(4));
  const tmdb = fakeTmdb({
    1: () => { deleteItem(db, deleted.id); },
    2: () => { updateItem(db, rematched.id, { tmdbId: 20, title: 'Other' }); },
    3: () => { updateItem(db, filled.id, { castInfo: [{ name: 'From a re-match', character: null, photoPath: null }] }); },
  });
  const { backfill } = setup({ db, tmdb });
  const rematchedNow = () => getItem(db, rematched.id);
  const filledNow = () => getItem(db, filled.id);

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 4, filled: 1, notFound: 0, skipped: 3, failed: 0, stoppedBy: null });
  assert.equal(getItem(db, deleted.id), null);
  assert.equal(rematchedNow().tmdbId, 20);
  assert.equal(rematchedNow().castInfo, null, 'the new match is left for its own fill-in');
  assert.deepEqual(filledNow().castInfo, [{ name: 'From a re-match', character: null, photoPath: null }]);
  assert.deepEqual(getItem(db, kept.id).castInfo, castFor(4));
});

test('a request during a pass leads to exactly one more pass', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  insertItem(db, title(2));
  let late;
  const tmdb = fakeTmdb({
    1: () => { late = insertItem(db, title(3)); }, // added while the first pass runs
  });
  const { logs, backfill } = setup({ db, tmdb });

  const first = backfill.request();
  const second = backfill.request();
  const third = backfill.request();
  assert.equal(second, third, 'requests during a pass share the next one');

  const [a, b, c] = await Promise.all([first, second, third]);
  assert.deepEqual(a, { total: 2, filled: 2, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.deepEqual(b, { total: 1, filled: 1, notFound: 0, skipped: 0, failed: 0, stoppedBy: null });
  assert.equal(c, b);
  assert.deepEqual(tmdb.calls.map(([id]) => id), [1, 2, 3], 'each title asked once, no third pass');
  assert.deepEqual(getItem(db, late.id).castInfo, castFor(3));
  assert.equal(logs.length, 2);

  // Once idle, a request starts a new pass.
  insertItem(db, title(4));
  assert.equal((await backfill.request()).filled, 1);
  assert.equal(tmdb.calls.length, 4);
});

test('an unexpected error from details counts as a failure and never escapes', async (t) => {
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  const db = openDb(':memory:');
  for (const id of [1, 2, 3, 4]) insertItem(db, title(id));
  const tmdb = fakeTmdb({ 1: new TypeError('boom'), 2: { castInfo: 'not a list' } });
  const { backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 4, filled: 2, notFound: 0, skipped: 0, failed: 2, stoppedBy: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});

test('a database failure ends the pass with one log line and never escapes', async (t) => {
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));

  // listMissingCast fails: a database without the items table.
  const broken = openDb(':memory:');
  broken.exec('DROP TABLE items');
  const one = setup({ db: broken });
  const summary = await one.backfill.request();
  assert.equal(summary.stoppedBy, 'error');
  assert.equal(one.logs.length, 1);
  assert.match(one.logs[0], /^Cast fill-in: .*stopped: the database failed/);

  // setCastInfo fails: the table is gone while TMDB answers.
  const db = openDb(':memory:');
  insertItem(db, title(1));
  insertItem(db, title(2));
  const tmdb = fakeTmdb({ 1: () => { db.exec('DROP TABLE items'); } });
  const two = setup({ db, tmdb });
  assert.equal((await two.backfill.request()).stoppedBy, 'error');
  assert.equal(tmdb.calls.length, 1);
  assert.equal(two.logs.length, 1);

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
});

test('no log line holds the key or a URL', async () => {
  const db = openDb(':memory:');
  for (const id of [1, 2, 3]) insertItem(db, title(id));
  const url = `https://api.themoviedb.org/3/movie/1?api_key=${KEY}`;
  const leaky = () => Object.assign(new Error(`connect ECONNREFUSED ${url}`), { cause: url });
  const tmdb = fakeTmdb({ 1: leaky, 2: leaky, 3: leaky });
  const { logs, backfill } = setup({ db, tmdb });

  await backfill.request();

  assert.equal(logs.length, 1);
  for (const line of logs) {
    assert.equal(line.includes(KEY), false, line);
    assert.doesNotMatch(line, /:\/\/|api_key/, line);
  }
});

test('stop: a running pass writes nothing more, later requests do nothing', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const b = insertItem(db, title(2));
  let backfill;
  const tmdb = fakeTmdb({ 1: () => { backfill.stop(); } });
  ({ backfill } = setup({ db, tmdb }));

  const queued = (() => { const p = backfill.request(); return [p, backfill.request()]; })();
  const [summary, next] = await Promise.all(queued);

  assert.equal(summary.stoppedBy, 'stop');
  assert.equal(next, null, 'the queued pass does not run');
  assert.deepEqual(getItem(db, a.id), a, 'the answer that came after stop() is not written');
  assert.deepEqual(getItem(db, b.id), b);
  assert.deepEqual(tmdb.calls, [[1, 'movie']]);
  assert.equal(await backfill.request(), null);
});

test('a closed database is never written to, even without stop()', async () => {
  const db = openDb(':memory:');
  insertItem(db, title(1));
  insertItem(db, title(2));
  const tmdb = fakeTmdb({ 1: () => { db.close(); } });
  const { logs, backfill } = setup({ db, tmdb });

  const summary = await backfill.request();
  assert.equal(summary.stoppedBy, 'stop');
  assert.equal(tmdb.calls.length, 1);
  assert.deepEqual(logs, []);
});

test('the pause between titles does not keep the process alive', () => {
  const script = `
    import { openDb, insertItem } from ${JSON.stringify(new URL('../db.js', import.meta.url).href)};
    import { validateItem } from ${JSON.stringify(new URL('../items.js', import.meta.url).href)};
    import { createCastBackfill } from ${JSON.stringify(new URL('../backfill.js', import.meta.url).href)};
    const db = openDb(':memory:');
    for (const tmdbId of [1, 2]) insertItem(db, validateItem({ tmdbId, mediaType: 'movie', title: 'T' }));
    const tmdb = { details: async () => ({ castInfo: [] }) };
    createCastBackfill({ db, tmdb, log: () => {}, delayMs: 60_000 }).request();
  `;
  const started = Date.now();
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('.', import.meta.url)), timeout: 20_000, encoding: 'utf8',
  });
  assert.equal(result.error, undefined, 'the process ended by itself');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(Date.now() - started < 20_000);
});

test('an answer without a title or without a cast list is a failure and leaves the title alone', async () => {
  const db = openDb(':memory:');
  const noCredits = insertItem(db, title(1));
  const noTitle = insertItem(db, title(2));
  const emptyCast = insertItem(db, title(3));
  const answers = {
    1: { id: 1, title: 'No credits' }, // no credits block at all
    2: { id: 2, title: '  ', credits: { cast: [{ name: 'Someone' }] } },
    3: { id: 3, title: 'Really no cast', credits: { cast: [], crew: [] } },
  };
  // The real client over a fake fetch: the pass sees exactly what details() makes of each answer.
  const fetch = async (url) => {
    const id = Number(new URL(url).pathname.split('/').pop());
    return new Response(JSON.stringify(answers[id]), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { logs, backfill } = setup({ db, tmdb: createTmdb({ apiKey: KEY, fetch }) });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 3, filled: 1, notFound: 0, skipped: 0, failed: 2, stoppedBy: null });
  assert.deepEqual(getItem(db, noCredits.id), noCredits, 'names kept, castInfo still null');
  assert.deepEqual(getItem(db, noTitle.id), noTitle);
  assert.deepEqual(getItem(db, emptyCast.id), { ...emptyCast, cast: [], castInfo: [] }, 'a real empty cast is stored');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].includes(KEY), false);
});

test('unusable answers count towards three failures in a row', async () => {
  const db = openDb(':memory:');
  for (const id of [1, 2, 3, 4]) insertItem(db, title(id));
  const tmdb = fakeTmdb({ 1: { title: '', castInfo: [] }, 2: { title: 'T', castInfo: null }, 3: { castInfo: [] } });
  const { backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.equal(summary.stoppedBy, 'failures');
  assert.equal(summary.failed, 3);
  assert.equal(tmdb.calls.length, 3);
  assert.ok(listItems(db).every((i) => i.castInfo === null));
});

test('a title deleted before its turn is skipped without asking TMDB', async () => {
  const db = openDb(':memory:');
  const a = insertItem(db, title(1));
  const b = insertItem(db, title(2));
  const c = insertItem(db, title(3));
  const tmdb = fakeTmdb({ 1: () => { deleteItem(db, b.id); } });
  const { sleeps, backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 3, filled: 2, notFound: 0, skipped: 1, failed: 0, stoppedBy: null });
  assert.deepEqual(tmdb.calls.map(([id]) => id), [1, 3]);
  assert.deepEqual(sleeps, [250], 'one pause, between the two requests');
  assert.deepEqual(getItem(db, a.id).castInfo, castFor(1));
  assert.deepEqual(getItem(db, c.id).castInfo, castFor(3));
});

test('a list replaced during a pass: the stale titles are skipped without asking TMDB', async () => {
  const db = openDb(':memory:');
  for (const id of [1, 2, 3]) insertItem(db, title(id));
  const tmdb = fakeTmdb({ 1: () => { replaceAll(db, [title(2), title(3), title(4)]); } }); // an import
  const { backfill } = setup({ db, tmdb });

  const summary = await backfill.request();

  assert.deepEqual(summary, { total: 3, filled: 0, notFound: 0, skipped: 3, failed: 0, stoppedBy: null });
  assert.deepEqual(tmdb.calls.map(([id]) => id), [1], 'the old ids 2 and 3 are not asked for');
  assert.ok(listItems(db).every((i) => i.castInfo === null), 'the new list waits for its own pass');
});
