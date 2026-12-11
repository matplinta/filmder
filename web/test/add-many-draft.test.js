import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDraft } from '../src/lib/add-many-draft.js';

const later = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('starts empty; keep() holds the text as typed or sent', () => {
  const draft = createDraft();
  assert.equal(draft.text, '');
  assert.equal(draft.pending, false);
  draft.keep('Dune\nHeat');
  assert.equal(draft.text, 'Dune\nHeat');
  draft.keep(undefined);
  assert.equal(draft.text, '');
});

test('keepWhenDone(): pending until the run settles, then the text to retry, with a change call', async () => {
  const draft = createDraft();
  const run = later();
  let calls = 0;
  const stop = draft.onChange(() => calls++);
  draft.keepWhenDone(run.promise, 'Dune\nHeat\nAlien');
  assert.equal(draft.pending, true);
  assert.equal(draft.text, 'Dune\nHeat\nAlien', 'until then, the text that was sent');
  run.resolve('Alien');
  await tick();
  assert.equal(draft.pending, false);
  assert.equal(draft.text, 'Alien');
  assert.equal(calls, 1);
  stop();
  draft.keep('x');
  assert.equal(calls, 1, 'no calls after stopping');
});

test('keepWhenDone(): a failed run or an odd answer keeps the text that was sent', async () => {
  const draft = createDraft();
  const run = later();
  draft.keepWhenDone(run.promise, 'Dune');
  run.reject(new Error('boom'));
  await tick();
  assert.equal(draft.pending, false);
  assert.equal(draft.text, 'Dune');

  draft.keepWhenDone(Promise.resolve(null), 'Heat');
  await tick();
  assert.equal(draft.text, 'Heat');
});

test('a later keep() wins over a run that settles afterwards', async () => {
  const draft = createDraft();
  const run = later();
  draft.keepWhenDone(run.promise, 'Dune\nHeat');
  draft.keep('typed meanwhile');
  assert.equal(draft.pending, false);
  run.resolve('Heat');
  await tick();
  assert.equal(draft.text, 'typed meanwhile');
});

test('of two runs left one after the other, the later one decides', async () => {
  const draft = createDraft();
  const first = later();
  const second = later();
  draft.keepWhenDone(first.promise, 'a');
  draft.keepWhenDone(second.promise, 'b');
  second.resolve('B');
  first.resolve('A');
  await tick();
  assert.equal(draft.text, 'B');
  assert.equal(draft.pending, false);
});
