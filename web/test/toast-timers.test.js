import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createToastTimers } from '../src/lib/toast-timers.js';

/** A hand-driven clock: advance(ms) runs the timeouts that fall due. */
function fakeClock() {
  let time = 0;
  let nextHandle = 1;
  const pending = new Map();
  return {
    now: () => time,
    set: (fn, ms) => {
      const handle = nextHandle++;
      pending.set(handle, { fn, at: time + ms });
      return handle;
    },
    clear: (handle) => pending.delete(handle),
    advance(ms) {
      time += ms;
      for (const [handle, t] of [...pending].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= time && pending.has(handle)) {
          pending.delete(handle);
          t.fn();
        }
      }
    },
  };
}

function setup() {
  const clock = fakeClock();
  const done = [];
  const timers = createToastTimers({ set: clock.set, clear: clock.clear, now: clock.now, minResumeMs: 2000 });
  return { clock, done, timers };
}

test('a notice ends when its time is up', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  clock.advance(5999);
  assert.deepEqual(done, []);
  clock.advance(1);
  assert.deepEqual(done, [1]);
});

test('a held notice does not end; released, it gets the time it had left', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  clock.advance(1000);
  timers.hold(1, 'pointer');
  clock.advance(60000);
  assert.deepEqual(done, [], 'paused while the pointer is over it');
  timers.release(1, 'pointer');
  clock.advance(4999);
  assert.deepEqual(done, []);
  clock.advance(1);
  assert.deepEqual(done, [1]);
});

test('released with almost no time left, a notice still stays a moment', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  clock.advance(5900);
  timers.hold(1, 'focus');
  timers.release(1, 'focus');
  clock.advance(1999);
  assert.deepEqual(done, []);
  clock.advance(1);
  assert.deepEqual(done, [1]);
});

test('pointer and focus hold independently: it resumes only when both let go', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  timers.hold(1, 'pointer');
  timers.hold(1, 'focus');
  timers.release(1, 'pointer');
  clock.advance(60000);
  assert.deepEqual(done, [], 'focus is still inside');
  timers.release(1, 'focus');
  clock.advance(6000);
  assert.deepEqual(done, [1]);
});

test('holding twice for the same reason needs one release', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  timers.hold(1, 'pointer');
  timers.hold(1, 'pointer');
  timers.release(1, 'pointer');
  clock.advance(6000);
  assert.deepEqual(done, [1]);
});

test('cancel stops a notice for good; unknown ids are ignored', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  timers.hold(1, 'pointer');
  timers.cancel(1);
  timers.release(1, 'pointer');
  clock.advance(60000);
  assert.deepEqual(done, []);
  assert.doesNotThrow(() => {
    timers.hold(99, 'pointer');
    timers.release(99, 'pointer');
    timers.cancel(99);
  });
});

test('several notices keep their own times', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 4000, () => done.push(1));
  timers.start(2, 6000, () => done.push(2));
  timers.hold(2, 'pointer');
  clock.advance(4000);
  assert.deepEqual(done, [1]);
  timers.release(2, 'pointer');
  clock.advance(6000);
  assert.deepEqual(done, [1, 2]);
});

test('releaseAll lets go of every hold of every notice (e.g. after the notices moved)', () => {
  const { clock, done, timers } = setup();
  timers.start(1, 6000, () => done.push(1));
  timers.start(2, 6000, () => done.push(2));
  timers.start(3, 6000, () => done.push(3));
  clock.advance(1000);
  timers.hold(1, 'pointer');
  timers.hold(2, 'pointer');
  timers.hold(2, 'focus');
  timers.releaseAll();
  clock.advance(4999);
  assert.deepEqual(done, [], 'the held ones resumed with the 5 s they had left');
  clock.advance(1);
  assert.deepEqual(done.sort(), [1, 2, 3], 'all end together: none is held any more');
  timers.releaseAll(); // nothing left: harmless
});
