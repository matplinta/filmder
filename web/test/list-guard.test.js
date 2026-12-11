import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createListGuard, readList } from '../src/lib/list-guard.js';

/** The answer to this read may be applied (and is remembered as applied). */
const accept = (guard, token) => guard.judge(token) === 'apply';

test('a read with nothing else going on is applied', () => {
  const guard = createListGuard();
  assert.equal(accept(guard, guard.begin()), true);
});

test('a change to the list while a read is in flight discards that read', () => {
  const guard = createListGuard();
  const read = guard.begin();
  guard.invalidate();
  assert.equal(accept(guard, read), false);
  assert.equal(accept(guard, guard.begin()), true, 'a read sent after the change is applied');
});

test('a reload (invalidate, then begin) discards a refresh sent before it, whichever answers first', () => {
  // refresh sent, then the backup is imported and the list reloaded
  const guard = createListGuard();
  const refresh = guard.begin();
  guard.invalidate();
  const reload = guard.begin();
  assert.equal(accept(guard, refresh), false, 'the old list is not put back while the reload runs');
  assert.equal(accept(guard, reload), true);

  const guard2 = createListGuard();
  const refresh2 = guard2.begin();
  guard2.invalidate();
  const reload2 = guard2.begin();
  assert.equal(accept(guard2, reload2), true);
  assert.equal(accept(guard2, refresh2), false, 'the old list is not put back after the reload');
});

test('an older read is never applied after a newer one', () => {
  const guard = createListGuard();
  const first = guard.begin();
  const second = guard.begin();
  assert.equal(accept(guard, second), true);
  assert.equal(accept(guard, first), false);
});

test('reads that answer in the order they were sent are all applied', () => {
  const guard = createListGuard();
  const first = guard.begin();
  const second = guard.begin();
  assert.equal(accept(guard, first), true);
  assert.equal(accept(guard, second), true);
});

test('judge tells a read overtaken by a change from one overtaken by a newer read', () => {
  const guard = createListGuard();
  const changed = guard.begin();
  guard.invalidate();
  assert.equal(guard.judge(changed), 'changed');

  const older = guard.begin();
  const newer = guard.begin();
  assert.equal(guard.judge(newer), 'apply');
  assert.equal(guard.judge(older), 'superseded');
});

// --- readList: one guarded read of the whole list, read again when a change overtook it ---

/** A fake list read whose answers are released by hand, with a hook run while it is in flight. */
function fakeReads(guard, duringRead = () => {}) {
  let calls = 0;
  const read = async () => {
    calls += 1;
    const n = calls;
    duringRead(n, guard);
    return [`list ${n}`];
  };
  return { read, calls: () => calls };
}

test('readList applies the list when nothing changed meanwhile', async () => {
  const guard = createListGuard();
  const applied = [];
  const reads = fakeReads(guard);
  assert.equal(await readList(guard, reads.read, (items) => applied.push(items)), true);
  assert.deepEqual(applied, [['list 1']]);
  assert.equal(reads.calls(), 1);
});

test('readList reads again when a change lands while its read is in flight', async () => {
  const guard = createListGuard();
  const applied = [];
  const reads = fakeReads(guard, (n, g) => {
    if (n === 1) g.invalidate(); // e.g. a title marked watched while the refresh runs
  });
  assert.equal(await readList(guard, reads.read, (items) => applied.push(items)), true);
  assert.deepEqual(applied, [['list 2']], 'the overtaken answer is never applied; the fresh one is');
  assert.equal(reads.calls(), 2);
});

test('readList gives up after a bounded number of reads when changes keep landing', async () => {
  const guard = createListGuard();
  const applied = [];
  const reads = fakeReads(guard, (n, g) => g.invalidate());
  assert.equal(await readList(guard, reads.read, (items) => applied.push(items), { attempts: 3 }), false);
  assert.deepEqual(applied, [], 'nothing older than the local changes is applied');
  assert.equal(reads.calls(), 3);
});

test('readList does not read again when a newer read was applied meanwhile', async () => {
  const guard = createListGuard();
  const applied = [];
  const reads = fakeReads(guard, (n, g) => {
    if (n === 1) accept(g, g.begin()); // e.g. the reload after an import answered first
  });
  assert.equal(await readList(guard, reads.read, (items) => applied.push(items)), true);
  assert.deepEqual(applied, [], 'the older answer is not put over the newer list');
  assert.equal(reads.calls(), 1);
});

test('readList passes a failed read on to the caller', async () => {
  const guard = createListGuard();
  await assert.rejects(
    readList(guard, async () => { throw new Error('offline'); }, () => {}),
    /offline/,
  );
});
