// Add many's text while the screen is away (in memory only: a reload may clear it). Leaving the
// screen keeps the text as typed or as sent for a lookup; leaving during a run keeps, once the
// title being added and the list refresh have finished, the lines that were not added. Coming
// back fills the box from it (the table is not restored: the lookup is done again).
// Plain JS, so node --test can load it.

/**
 * @returns {{ readonly text: string, readonly pending: boolean, keep(text: string): void,
 *   keepWhenDone(result: Promise<string|null|undefined>, sent: string): void,
 *   onChange(fn: () => void): () => void }}
 */
export function createDraft() {
  let text = '';
  let pending = false;
  /** Bumped by every keep, so a run settling late cannot overwrite a newer draft. */
  let generation = 0;
  const listeners = new Set();
  const notify = () => {
    for (const fn of listeners) fn();
  };

  return {
    /** The draft, or (while pending) the text that was sent. */
    get text() {
      return text;
    },
    /** A run left behind is still finishing; `text` becomes its retry text when it settles. */
    get pending() {
      return pending;
    },
    /** Keeps the text as it is now. */
    keep(value) {
      generation++;
      pending = false;
      text = String(value ?? '');
      notify();
    },
    /**
     * Keeps what a run that is still finishing leaves to retry. Until it settles the draft is
     * `sent` (what was looked up); if the run fails or gives no text, it stays that.
     */
    keepWhenDone(result, sent) {
      const mine = ++generation;
      pending = true;
      text = String(sent ?? '');
      Promise.resolve(result)
        .then((value) => (typeof value === 'string' ? value : text), () => text)
        .then((value) => {
          if (mine !== generation) return;
          pending = false;
          text = value;
          notify();
        });
    },
    /** Calls `fn` whenever the draft changes. Returns the function that stops it. */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** The app's one draft (Add many). */
export const addManyDraft = createDraft();
