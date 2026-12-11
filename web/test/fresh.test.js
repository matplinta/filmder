import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh } from '../src/lib/fresh.js';

/** A task whose runs are started and finished by hand. */
function manualTask() {
  const runs = [];
  const task = () => new Promise((resolve, reject) => {
    runs.push({ resolve, reject });
  });
  return { task, runs };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a call with nothing in flight starts a run and gets its result', async () => {
  const { task, runs } = manualTask();
  const run = fresh(task);
  const p = run();
  assert.equal(runs.length, 1);
  runs[0].resolve('first');
  assert.equal(await p, 'first');
});

test('a call made while a run is in flight gets a run started after the call', async () => {
  const { task, runs } = manualTask();
  const run = fresh(task);
  const p1 = run();
  const p2 = run(); // the in-flight run began before this call: it must not be reused
  assert.equal(runs.length, 1, 'the second run waits for the first to finish');
  runs[0].resolve('old');
  assert.equal(await p1, 'old');
  await settle();
  assert.equal(runs.length, 2, 'a new run starts once the first is done');
  runs[1].resolve('new');
  assert.equal(await p2, 'new');
});

test('callers during the same in-flight run share one follow-up run', async () => {
  const { task, runs } = manualTask();
  const run = fresh(task);
  run();
  const p2 = run();
  const p3 = run();
  runs[0].resolve('old');
  await settle();
  assert.equal(runs.length, 2);
  runs[1].resolve('new');
  assert.deepEqual(await Promise.all([p2, p3]), ['new', 'new']);
  // Once everything has settled, the next call starts its own run.
  const p4 = run();
  assert.equal(runs.length, 3);
  runs[2].resolve('later');
  assert.equal(await p4, 'later');
});

test('a failed run does not block the follow-up, and failures reach their own callers', async () => {
  const { task, runs } = manualTask();
  const run = fresh(task);
  const p1 = run();
  const p2 = run();
  runs[0].reject(new Error('offline'));
  await assert.rejects(p1, /offline/);
  await settle();
  assert.equal(runs.length, 2);
  runs[1].resolve('back online');
  assert.equal(await p2, 'back online');
});
