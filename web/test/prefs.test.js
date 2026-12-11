import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrefs } from '../src/lib/prefs.js';

const KEY = 'filmder.prefs';

/** An in-memory stand-in for localStorage. */
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
  };
}

/** Storage that throws on every call (blocked storage, private modes). */
const throwingStorage = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};

function assertDefaults(prefs) {
  assert.equal(prefs.get('lang'), null);
  assert.equal(prefs.get('order'), 'shuffle');
  assert.ok(Number.isSafeInteger(prefs.get('seed')));
  assert.equal(prefs.get('seed'), prefs.get('seed'), 'the default seed is fixed for the session');
  assert.deepEqual(prefs.get('filters'), { type: 'all', genres: [], tags: [] });
  assert.equal(prefs.get('currentId'), null);
  assert.equal(prefs.get('listStatus'), 'towatch');
  assert.equal(prefs.get('accent'), 'azure');
}

test('defaults when storage is empty, corrupt, or throws', () => {
  assertDefaults(createPrefs(memoryStorage()));
  assertDefaults(createPrefs(memoryStorage({ [KEY]: '{not json' })));
  assertDefaults(createPrefs(memoryStorage({ [KEY]: '[1,2,3]' })));
  assertDefaults(createPrefs(memoryStorage({ [KEY]: 'null' })));
  assertDefaults(createPrefs(throwingStorage));
  assertDefaults(createPrefs(null));
  assertDefaults(createPrefs(undefined));

  // Wrongly typed stored values are replaced by defaults; good ones are kept.
  const odd = createPrefs(memoryStorage({
    [KEY]: JSON.stringify({
      lang: 'de', order: 'sideways', seed: 'abc', currentId: 'x', listStatus: 7, accent: 'purple',
      filters: { type: 'documentary', genres: ['18', 35], tags: 'satyra' },
    }),
  }));
  assert.equal(odd.get('accent'), 'azure');
  assert.equal(odd.get('lang'), null);
  assert.equal(odd.get('order'), 'shuffle');
  assert.ok(Number.isSafeInteger(odd.get('seed')));
  assert.equal(odd.get('currentId'), null);
  assert.equal(odd.get('listStatus'), 'towatch');
  assert.deepEqual(odd.get('filters'), { type: 'all', genres: [35], tags: [] });

  // Setting a value on throwing storage still works for this session.
  const blocked = createPrefs(throwingStorage);
  blocked.set('order', 'az');
  assert.equal(blocked.get('order'), 'az');
});

test('the shuffle seed is saved at once, so a device that changed nothing keeps its order', () => {
  const storage = memoryStorage();
  const first = createPrefs(storage);
  assert.ok(storage.data.has(KEY), 'saved without any set()');
  assert.equal(JSON.parse(storage.data.get(KEY)).seed, first.get('seed'));
  // A reload sees the same seed.
  assert.equal(createPrefs(storage).get('seed'), first.get('seed'));

  // A stored value without a valid seed gets one saved, and keeps its other values.
  const old = memoryStorage({ [KEY]: JSON.stringify({ order: 'az', seed: 'x' }) });
  const fixed = createPrefs(old);
  const saved = JSON.parse(old.data.get(KEY));
  assert.ok(Number.isSafeInteger(saved.seed));
  assert.equal(saved.seed, fixed.get('seed'));
  assert.equal(saved.order, 'az');

  // A valid stored seed is not rewritten.
  let writes = 0;
  const kept = memoryStorage({ [KEY]: JSON.stringify({ seed: 42 }) });
  const setItem = kept.setItem;
  kept.setItem = (k, v) => { writes++; setItem(k, v); };
  assert.equal(createPrefs(kept).get('seed'), 42);
  assert.equal(writes, 0);
});

test('set then get round-trips and merges with defaults', () => {
  const storage = memoryStorage();
  const prefs = createPrefs(storage);
  prefs.set('order', 'recent');
  prefs.set('filters', { type: 'tv', genres: [18], tags: ['satyra'] });
  prefs.set('currentId', 42);
  prefs.set('accent', 'teal');
  assert.equal(prefs.get('order'), 'recent');
  assert.deepEqual(prefs.get('filters'), { type: 'tv', genres: [18], tags: ['satyra'] });

  // Everything is stored as one JSON value under filmder.prefs.
  assert.deepEqual([...storage.data.keys()], [KEY]);
  const stored = JSON.parse(storage.data.get(KEY));
  assert.equal(stored.order, 'recent');
  assert.equal(stored.currentId, 42);

  // A new instance over the same storage (a reload) sees the saved values and defaults for the rest.
  const again = createPrefs(storage);
  assert.equal(again.get('order'), 'recent');
  assert.equal(again.get('currentId'), 42);
  assert.equal(again.get('accent'), 'teal');
  assert.deepEqual(again.get('filters'), { type: 'tv', genres: [18], tags: ['satyra'] });
  assert.equal(again.get('lang'), null);
  assert.equal(again.get('listStatus'), 'towatch');
  assert.equal(again.get('seed'), prefs.get('seed'), 'the seed is saved with the first change');

  // An older stored value lacking some keys (or some filter fields) is filled in from the defaults.
  const partial = createPrefs(memoryStorage({ [KEY]: JSON.stringify({ lang: 'pl', filters: { type: 'movie' } }) }));
  assert.equal(partial.get('lang'), 'pl');
  assert.equal(partial.get('order'), 'shuffle');
  assert.deepEqual(partial.get('filters'), { type: 'movie', genres: [], tags: [] });

  // Values handed out are copies: changing them does not change the stored prefs.
  const filters = again.get('filters');
  filters.genres.push(99);
  assert.deepEqual(again.get('filters').genres, [18]);
  const input = { type: 'all', genres: [], tags: [] };
  again.set('filters', input);
  input.tags.push('changed later');
  assert.deepEqual(again.get('filters').tags, []);
});

test('currentIndex: the place in the pile, kept beside currentId (0 by default, a whole number ≥ 0)', () => {
  assert.equal(createPrefs(memoryStorage()).get('currentIndex'), 0);
  for (const bad of ['x', -1, 1.5, null, 2 ** 60, true]) {
    const prefs = createPrefs(memoryStorage({ [KEY]: JSON.stringify({ currentIndex: bad }) }));
    assert.equal(prefs.get('currentIndex'), 0, `stored ${JSON.stringify(bad)}`);
  }
  const storage = memoryStorage({ [KEY]: JSON.stringify({ currentId: 7, currentIndex: 39 }) });
  const prefs = createPrefs(storage);
  assert.equal(prefs.get('currentIndex'), 39);
  prefs.set('currentIndex', 40);
  assert.equal(createPrefs(storage).get('currentIndex'), 40);
});

test('only known keys are read from storage; __proto__ and other odd keys are ignored', () => {
  const raw = '{"__proto__":{"order":"az","polluted":1},"constructor":"x","unknown":5,"order":"recent"}';
  const prefs = createPrefs(memoryStorage({ [KEY]: raw }));
  assert.equal(prefs.get('order'), 'recent');
  assert.equal(prefs.get('unknown'), undefined);
  assert.equal(prefs.get('polluted'), undefined);
  assert.equal({}.polluted, undefined);
  // Saving writes only the known keys.
  const storage = memoryStorage({ [KEY]: raw });
  createPrefs(storage).set('order', 'az');
  const saved = JSON.parse(storage.data.get(KEY));
  assert.equal(Object.hasOwn(saved, 'unknown'), false);
  assert.equal(Object.hasOwn(saved, '__proto__'), false);
  assert.equal(saved.order, 'az');
});
