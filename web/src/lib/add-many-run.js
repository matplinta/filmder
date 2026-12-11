// Add many: adding the chosen titles one after another, and the list refresh afterwards.
// The request and the refresh are passed in, so node --test can run these without a server.

/** @typedef {import('./add-many-plan.js').Outcome} Outcome */

/** How long to wait before the one retry of a failed list refresh. */
export const REFRESH_RETRY_MS = 1500;

/** The server's answer when the title is already on the list. */
const isDuplicate = (err) => err?.status === 409 && err?.code === 'duplicate';

/**
 * Adds the rows one after another (never two at once). Before each title it asks `shouldStop`,
 * so Stop takes effect between titles. A 409 duplicate counts as 'duplicate', any other failure
 * as 'failed'; neither ends the run.
 * @template {{ key: number }} R
 * @param {R[]} queue
 * @param {(row: R) => Promise<unknown>} post  sends one title
 * @param {{ shouldStop?: () => boolean, onProgress?: (done: number, total: number) => void }} [options]
 * @returns {Promise<Map<number, Outcome>>}  by row key; rows not reached are absent
 */
export async function runQueue(queue, post, { shouldStop = () => false, onProgress } = {}) {
  const outcomes = new Map();
  for (const row of queue) {
    if (shouldStop()) break;
    try {
      await post(row);
      outcomes.set(row.key, 'added');
    } catch (err) {
      outcomes.set(row.key, isDuplicate(err) ? 'duplicate' : 'failed');
    }
    onProgress?.(outcomes.size, queue.length);
  }
  return outcomes;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Refreshes the list, retrying once after a short pause if that fails.
 * @param {() => Promise<boolean>} refresh  resolves false on failure (refreshItems)
 * @param {{ pauseMs?: number, sleep?: (ms: number) => Promise<void> }} [options]
 * @returns {Promise<boolean>} whether the list was refreshed
 */
export async function refreshWithRetry(refresh, { pauseMs = REFRESH_RETRY_MS, sleep = pause } = {}) {
  const attempt = async () => {
    try {
      return (await refresh()) === true;
    } catch {
      return false;
    }
  };
  if (await attempt()) return true;
  await sleep(pauseMs);
  return attempt();
}
