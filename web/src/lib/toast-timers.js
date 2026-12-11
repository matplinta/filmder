// How long each notice stays up: a countdown per notice that pauses while the notice is held
// (the pointer is over it, or keyboard focus is inside it) and resumes with the time it had left.

/**
 * @param {{
 *   set?: (fn: () => void, ms: number) => any,
 *   clear?: (handle: any) => void,
 *   now?: () => number,
 *   minResumeMs?: number,
 * }} [options]  set/clear/now default to the real timers and clock; minResumeMs is the least time
 *   a notice gets after being let go, so it does not vanish the moment the pointer leaves it
 */
export function createToastTimers({
  set = (fn, ms) => setTimeout(fn, ms),
  clear = (handle) => clearTimeout(handle),
  now = () => Date.now(),
  minResumeMs = 2000,
} = {}) {
  /** id → { fn, left (ms), due (clock time, while running), handle, holds: Set of reasons } */
  const timers = new Map();

  function run(timer) {
    timer.due = now() + timer.left;
    timer.handle = set(() => {
      timers.delete(timer.id);
      timer.fn();
    }, timer.left);
  }

  return {
    /** Starts the countdown for notice `id`; `fn` runs when it ends. */
    start(id, ms, fn) {
      this.cancel(id);
      const timer = { id, fn, left: ms, due: 0, handle: null, holds: new Set() };
      timers.set(id, timer);
      run(timer);
    },
    /** Pauses notice `id` for a reason ('pointer', 'focus'); repeated holds for one reason count once. */
    hold(id, reason) {
      const timer = timers.get(id);
      if (!timer) return;
      if (timer.holds.size === 0) {
        clear(timer.handle);
        timer.handle = null;
        timer.left = Math.max(0, timer.due - now());
      }
      timer.holds.add(reason);
    },
    /** Lets go of one reason; when none is left, the countdown resumes (at least minResumeMs). */
    release(id, reason) {
      const timer = timers.get(id);
      if (!timer || !timer.holds.delete(reason) || timer.holds.size > 0) return;
      timer.left = Math.max(timer.left, minResumeMs);
      run(timer);
    },
    /** Lets go of every hold of every notice: the browser sends no pointerleave or focusout to
        notices that were moved in the page, so holds taken before a move would never end. */
    releaseAll() {
      for (const timer of [...timers.values()]) {
        if (timer.holds.size === 0) continue;
        timer.holds.clear();
        timer.left = Math.max(timer.left, minResumeMs);
        run(timer);
      }
    },
    /** Stops the countdown of notice `id` without running its function. */
    cancel(id) {
      const timer = timers.get(id);
      if (!timer) return;
      clear(timer.handle);
      timers.delete(id);
    },
  };
}
