// Per-device preferences, kept as one JSON value in localStorage (or any object with
// getItem/setItem). Missing, corrupt or unavailable storage falls back to the defaults, so the
// app always works, it just forgets between visits.

import { ACCENTS, DEFAULT_ACCENT } from './accents.js';

const STORAGE_KEY = 'filmder.prefs';

const ORDERS = ['shuffle', 'az', 'recent'];
const TYPES = ['all', 'movie', 'tv'];
const LIST_STATUSES = ['towatch', 'watched', 'all'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => Number.isSafeInteger(v) && v > 0;

function randomSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

/**
 * The defaults. `seed` is random; when storage has no valid seed, a new one is drawn and saved
 * at once.
 * @returns {{ lang: 'pl'|'en'|null, order: 'shuffle'|'az'|'recent', seed: number,
 *   filters: { type: 'all'|'movie'|'tv', genres: number[], tags: string[] },
 *   currentId: number|null, currentIndex: number, listStatus: 'towatch'|'watched'|'all', accent: string }}
 */
function defaults() {
  return {
    lang: null,
    order: 'shuffle',
    seed: randomSeed(),
    filters: { type: 'all', genres: [], tags: [] },
    currentId: null,
    currentIndex: 0,
    listStatus: 'towatch',
    accent: DEFAULT_ACCENT,
  };
}

/** Checks for the known keys; a stored value that fails its check is replaced by the default. */
const VALID = {
  lang: (v) => v === null || v === 'pl' || v === 'en',
  order: (v) => ORDERS.includes(v),
  seed: (v) => Number.isSafeInteger(v),
  currentId: (v) => v === null || isId(v),
  /** Browse's place in the pile, so it can stay there when the remembered title has gone. */
  currentIndex: (v) => Number.isSafeInteger(v) && v >= 0,
  listStatus: (v) => LIST_STATUSES.includes(v),
  accent: (v) => ACCENTS.includes(v),
};

/** Stored filters merged field by field over the defaults; bad fields are dropped. */
function cleanFilters(stored, fallback) {
  if (!isObject(stored)) return fallback;
  return {
    type: TYPES.includes(stored.type) ? stored.type : fallback.type,
    genres: Array.isArray(stored.genres) ? stored.genres.filter(isId) : fallback.genres,
    tags: Array.isArray(stored.tags) ? stored.tags.filter((t) => typeof t === 'string') : fallback.tags,
  };
}

/** A deep copy that also works on Svelte state proxies (structuredClone does not). */
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/**
 * @param {Pick<Storage, 'getItem'|'setItem'>|null|undefined} storage
 * @returns {{ get(key: string): any, set(key: string, value: any): void }}
 */
export function createPrefs(storage) {
  const values = defaults();

  let stored = null;
  try {
    stored = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    stored = null; // unreadable or corrupt: defaults
  }
  if (isObject(stored)) {
    // Only the known keys, each checked: an odd stored key (even "__proto__") is ignored.
    for (const key of Object.keys(values)) {
      if (!Object.hasOwn(stored, key)) continue;
      const value = stored[key];
      if (key === 'filters') values.filters = cleanFilters(value, values.filters);
      else if (!Object.hasOwn(VALID, key) || VALID[key](value)) values[key] = value;
    }
  }

  function save() {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch {
      // Storage full or blocked: the values still hold until the page is closed.
    }
  }

  // Keep a new random seed, so the shuffle stays the same across reloads on this device.
  if (!isObject(stored) || !VALID.seed(stored.seed)) save();

  return {
    /** A copy of the value; changing it does not change the prefs. */
    get(key) {
      return copy(values[key]);
    },
    /** Sets one value and saves all of them; a storage failure keeps the value for this visit. */
    set(key, value) {
      values[key] = copy(value);
      save();
    },
  };
}
