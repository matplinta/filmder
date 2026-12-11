import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { serveWebApp, NOT_BUILT } from '../static.js';

const NO_CACHE = 'no-cache';
const IMMUTABLE = 'public, max-age=31536000, immutable';
const INDEX = '<!doctype html><title>Filmder</title>';
const SECRET = 'top secret, outside the served directory';

let root;
let site;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'filmder-static-'));
  site = join(root, 'site');
  await mkdir(join(site, 'assets'), { recursive: true });
  await writeFile(join(site, 'index.html'), INDEX);
  await writeFile(join(site, 'assets', 'app-1a2b3c.js'), 'console.log(1)');
  await writeFile(join(site, 'manifest.webmanifest'), '{"name":"Filmder"}');
  await writeFile(join(root, 'secret.txt'), SECRET);
  await writeFile(join(root, 'secret'), SECRET);
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

/** An app with one JSON API route and the web app on every other GET. */
function appFor(dir) {
  const app = new Hono();
  app.get('/api/ping', (c) => c.json({ ok: true }));
  app.get('*', serveWebApp(dir));
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  return app;
}

async function get(app, path, method = 'GET') {
  const res = await app.request(path, { method });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

test('index.html is served with no-cache, at / and by name', async () => {
  const app = appFor(site);
  for (const path of ['/', '/index.html']) {
    const res = await get(app, path);
    assert.equal(res.status, 200, path);
    assert.equal(res.text, INDEX, path);
    assert.equal(res.headers.get('cache-control'), NO_CACHE, path);
  }
});

test('files under /assets/ are immutable for a year', async () => {
  const res = await get(appFor(site), '/assets/app-1a2b3c.js');
  assert.equal(res.status, 200);
  assert.equal(res.text, 'console.log(1)');
  assert.equal(res.headers.get('cache-control'), IMMUTABLE);

  const head = await get(appFor(site), '/assets/app-1a2b3c.js', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('cache-control'), IMMUTABLE);
});

test('other root files are no-cache', async () => {
  const res = await get(appFor(site), '/manifest.webmanifest');
  assert.equal(res.status, 200);
  assert.equal(res.text, '{"name":"Filmder"}');
  assert.equal(res.headers.get('cache-control'), NO_CACHE);
});

test('an extension-less path gets index.html with no-cache', async () => {
  for (const path of ['/list', '/item/12', '/some/deep/route', '/assets']) {
    const res = await get(appFor(site), path);
    assert.equal(res.status, 200, path);
    assert.equal(res.text, INDEX, path);
    assert.equal(res.headers.get('cache-control'), NO_CACHE, path);
  }
});

test('a missing asset is a plain 404 that is not cached as immutable', async () => {
  for (const path of ['/assets/app-old.js', '/missing.png', '/assets/app-1a2b3c.js.map']) {
    const res = await get(appFor(site), path);
    assert.equal(res.status, 404, path);
    assert.equal(res.text, 'Not found', path);
    assert.notEqual(res.headers.get('cache-control'), IMMUTABLE, path);
  }
});

test('API paths fall through to the API', async () => {
  const app = appFor(site);
  assert.equal((await get(app, '/api/ping')).text, '{"ok":true}');
  const missing = await get(app, '/api/nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.text, '{"error":"not_found"}');
});

test('traversal attempts are 404 and never reach a file outside the directory', async () => {
  const app = appFor(site);
  for (const path of [
    '/..%2fsecret.txt',
    '/assets/..%2f..%2fsecret.txt',
    '/%2e%2e/secret.txt',
    '/..%5csecret.txt',
    '/assets/%5c..%5c..%5csecret',
    '/..%2fsecret',
    '//secret.txt',
    '/assets//..//..//secret',
    '/%252e%252e/secret.txt',
  ]) {
    const res = await get(app, path);
    assert.equal(res.status, 404, `${path} → ${res.status}`);
    assert.ok(!res.text.includes(SECRET), path);
  }
});

test('without a built index.html every page is the "not built" hint', async () => {
  const empty = join(root, 'empty');
  await mkdir(empty, { recursive: true });
  const app = appFor(empty);
  for (const path of ['/', '/list', '/assets/app.js']) {
    const res = await get(app, path);
    assert.equal(res.status, 404, path);
    assert.equal(res.text, NOT_BUILT, path);
  }
  assert.equal((await get(app, '/api/ping')).status, 200);
});
