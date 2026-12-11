import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../src/lib/api.js';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

/** A fetch that never answers until its signal aborts (a hung server or Wi-Fi). */
function hangingFetch(calls = []) {
  return (url, init) => {
    calls.push({ url, init });
    return new Promise((resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal.reason));
    });
  };
}

test('a GET that hangs fails with the network error after the timeout', async () => {
  const calls = [];
  const api = createApi({ fetch: hangingFetch(calls), getTimeoutMs: 30 });
  const started = Date.now();
  const err = await api.get('/api/items').catch((e) => e);
  assert.ok(err instanceof ApiError);
  assert.equal(err.code, 'network');
  assert.equal(err.status, 0);
  assert.ok(Date.now() - started < 2000);
  assert.equal(calls[0].init.method, 'GET');
});

test('a body that hangs after the headers also times out as a network error', async () => {
  const fetch = (url, init) => Promise.resolve({
    ok: true,
    status: 200,
    json: () => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    }),
  });
  const err = await createApi({ fetch, getTimeoutMs: 30 }).get('/api/items').catch((e) => e);
  assert.equal(err.code, 'network');
  assert.equal(err.status, 0);
});

test('writes are not cut off by the GET timeout', async () => {
  let release;
  const fetch = (url, init) => new Promise((resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal.reason));
    release = () => resolve(json(201, { item: { id: 1 } }));
  });
  const api = createApi({ fetch, getTimeoutMs: 20 });
  const pending = api.post('/api/tmdb/resolve', { text: 'x' });
  await new Promise((resolve) => setTimeout(resolve, 80));
  release();
  assert.deepEqual(await pending, { item: { id: 1 } });
});

test('answers, 204, error bodies and refused connections', async () => {
  const replies = {
    '/ok': () => json(200, { items: [] }),
    '/gone': () => new Response(null, { status: 204 }),
    '/dup': () => json(409, { error: 'duplicate', message: 'Already listed', item: { id: 7 } }),
    '/proxy': () => new Response('Bad Gateway', { status: 502 }),
    '/down': () => { throw new TypeError('fetch failed'); },
  };
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    return replies[url]();
  };
  const api = createApi({ fetch });
  assert.deepEqual(await api.get('/ok'), { items: [] });
  assert.equal(await api.del('/gone'), null);
  assert.equal(calls[1].init.method, 'DELETE');

  const dup = await api.post('/dup', { tmdbId: 1 }).catch((e) => e);
  assert.equal(dup.status, 409);
  assert.equal(dup.code, 'duplicate');
  assert.equal(dup.message, 'Already listed');
  assert.equal(dup.data.item.id, 7);
  assert.equal(calls[2].init.body, JSON.stringify({ tmdbId: 1 }));
  assert.equal(calls[2].init.headers['Content-Type'], 'application/json');

  const proxy = await api.get('/proxy').catch((e) => e);
  assert.equal(proxy.code, 'network');
  assert.equal(proxy.status, 502);

  const down = await api.patch('/down', { watched: true }).catch((e) => e);
  assert.equal(down.code, 'network');
  assert.equal(down.status, 0);
});

test('a single-title write that hangs fails with the network error after the write limit', async () => {
  const calls = [];
  const api = createApi({ fetch: hangingFetch(calls), getTimeoutMs: 1000, writeTimeoutMs: 30 });
  for (const send of [() => api.patch('/api/items/3', { watched: true }), () => api.del('/api/items/3'), () => api.post('/api/items', { tmdbId: 1, mediaType: 'movie' })]) {
    const err = await send().catch((e) => e);
    assert.ok(err instanceof ApiError);
    assert.equal(err.code, 'network');
  }
  assert.deepEqual(calls.map((c) => c.init.method), ['PATCH', 'DELETE', 'POST']);
});

test('resolve and import get the long limit, not the single-title one', async () => {
  let releases = [];
  const fetch = (url, init) => new Promise((resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal.reason));
    releases.push(() => resolve(json(200, { ok: url })));
  });
  const api = createApi({ fetch, getTimeoutMs: 20, writeTimeoutMs: 20, longTimeoutMs: 5000 });
  const resolve = api.post('/api/tmdb/resolve', { text: 'x' });
  const imported = api.post('/api/import', { items: [] });
  await new Promise((r) => setTimeout(r, 80));
  for (const release of releases) release();
  assert.deepEqual(await resolve, { ok: '/api/tmdb/resolve' });
  assert.deepEqual(await imported, { ok: '/api/import' });

  const hung = createApi({ fetch: hangingFetch(), longTimeoutMs: 30 });
  const err = await hung.post('/api/import', {}).catch((e) => e);
  assert.equal(err.code, 'network');
});
