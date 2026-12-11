import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runQueue, refreshWithRetry, REFRESH_RETRY_MS } from '../src/lib/add-many-run.js';

const rows = (...keys) => keys.map((key) => ({ key, line: `line ${key}` }));
const apiError = (status, code) => Object.assign(new Error(code), { status, code });

test('runQueue adds one title at a time, in order, and reports progress', async () => {
  const calls = [];
  let running = 0;
  const progress = [];
  const outcomes = await runQueue(rows(3, 1, 2), async (row) => {
    running++;
    assert.equal(running, 1, 'never two at once');
    calls.push(row.key);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running--;
  }, { onProgress: (done, total) => progress.push([done, total]) });
  assert.deepEqual(calls, [3, 1, 2]);
  assert.deepEqual([...outcomes], [[3, 'added'], [1, 'added'], [2, 'added']]);
  assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]]);
});

test('runQueue: a 409 duplicate is a duplicate; any other failure is a failure, and the run goes on', async () => {
  const errors = {
    1: apiError(409, 'duplicate'),
    2: apiError(0, 'network'),
    3: apiError(409, 'conflict'), // a 409 that is not "duplicate"
    4: apiError(502, 'tmdb_unavailable'),
    5: new TypeError('boom'),
  };
  const outcomes = await runQueue(rows(1, 2, 3, 4, 5, 6), async (row) => {
    if (errors[row.key]) throw errors[row.key];
  });
  assert.deepEqual(Object.fromEntries(outcomes), {
    1: 'duplicate', 2: 'failed', 3: 'failed', 4: 'failed', 5: 'failed', 6: 'added',
  });
});

test('runQueue stops before the next title once shouldStop() is true', async () => {
  const calls = [];
  let stop = false;
  const outcomes = await runQueue(rows(1, 2, 3, 4), async (row) => {
    calls.push(row.key);
    if (row.key === 2) stop = true; // Stop pressed while title 2 was being added
  }, { shouldStop: () => stop });
  assert.deepEqual(calls, [1, 2]);
  assert.deepEqual([...outcomes], [[1, 'added'], [2, 'added']]);
});

test('runQueue with an empty queue or stopped from the start sends nothing', async () => {
  let called = false;
  const post = async () => { called = true; };
  assert.equal((await runQueue([], post)).size, 0);
  assert.equal((await runQueue(rows(1), post, { shouldStop: () => true })).size, 0);
  assert.equal(called, false);
});

test('refreshWithRetry: one try when it works; one retry after a pause; false when both fail', async () => {
  const pauses = [];
  const sleep = async (ms) => { pauses.push(ms); };
  const answers = (...list) => async () => list.shift();

  assert.equal(await refreshWithRetry(answers(true), { sleep }), true);
  assert.deepEqual(pauses, []);

  assert.equal(await refreshWithRetry(answers(false, true), { sleep }), true);
  assert.deepEqual(pauses, [REFRESH_RETRY_MS]);

  let tries = 0;
  assert.equal(await refreshWithRetry(async () => { tries++; return false; }, { sleep, pauseMs: 5 }), false);
  assert.equal(tries, 2);

  // A refresh that throws counts as failed.
  assert.equal(await refreshWithRetry(async () => { throw new Error('x'); }, { sleep }), false);
});
