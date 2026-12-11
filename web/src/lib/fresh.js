// Coalescing for "fetch the latest" calls (e.g. re-reading the list).

/**
 * Wraps an async task so that every caller gets a result from a run that started after its call,
 * without piling up requests: a call while a run is in flight waits for it to finish and then
 * shares one follow-up run with every other caller that arrived meanwhile.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {() => Promise<T>}
 */
export function fresh(task) {
  let running = null;
  let next = null;

  function run() {
    if (!running) {
      running = task().finally(() => {
        running = null;
      });
      return running;
    }
    next ??= running.catch(() => {}).then(() => {
      next = null;
      return run();
    });
    return next;
  }

  return run;
}
