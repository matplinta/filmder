// Decides whether a freshly fetched copy of the whole list may replace the one on screen, and
// reads the list through that decision (reading again when a change overtook the read).

/**
 * A read of the list is applied only when nothing has changed the list since it was sent
 * (a mutation or a reload calls `invalidate`) and no read sent after it has been applied already.
 */
export function createListGuard() {
  let version = 0; // bumped by every change that an earlier read must not undo
  let sent = 0; // numbers the reads in the order they were sent
  let applied = 0; // the number of the last read applied

  /**
   * 'apply' (and remembered as applied), 'changed' (the list changed since the read was sent)
   * or 'superseded' (a read sent later has been applied already).
   */
  function judge(token) {
    if (token.version !== version) return 'changed';
    if (token.seq < applied) return 'superseded';
    applied = token.seq;
    return 'apply';
  }

  return {
    /** Every read already in flight is now out of date. */
    invalidate() {
      version += 1;
    },
    /** Call when sending a read; pass the token to `judge` when its answer arrives. */
    begin() {
      sent += 1;
      return { seq: sent, version };
    },
    judge,
  };
}

/**
 * Reads the whole list through `guard` and hands it to `apply` when it may be applied. A read
 * overtaken by a change to the list is thrown away and the list is read again, at most
 * `attempts` reads in all; a read overtaken by a newer read that was applied needs no other.
 * An answer older than the list on screen is never applied. A failed read rejects.
 * @template T
 * @param {ReturnType<typeof createListGuard>} guard
 * @param {() => Promise<T>} read  fetches the list
 * @param {(list: T) => void} apply  puts it on screen
 * @param {{ attempts?: number }} [options]
 * @returns {Promise<boolean>} true when the list on screen was read after this call;
 *   false when changes kept overtaking every read
 */
export async function readList(guard, read, apply, { attempts = 3 } = {}) {
  for (let i = 0; i < attempts; i++) {
    const token = guard.begin();
    const list = await read();
    const verdict = guard.judge(token);
    if (verdict === 'apply') {
      apply(list);
      return true;
    }
    if (verdict === 'superseded') return true;
  }
  return false;
}
