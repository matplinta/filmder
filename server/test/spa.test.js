import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wantsSpaFallback } from '../spa.js';

test('extension-less paths get index.html', () => {
  for (const path of ['/', '/list', '/browse/12', '/some.dir/page', '/list/']) {
    assert.equal(wantsSpaFallback(path), true, path);
  }
});

test('a missing file (last segment has an extension) does not', () => {
  for (const path of ['/assets/missing.js', '/assets/app.css', '/icon-192.png', '/manifest.webmanifest',
    '/logo.svg', '/assets/index.js.map', '/favicon.ico', '/.well-known/x.json']) {
    assert.equal(wantsSpaFallback(path), false, path);
  }
});

test('a dot that does not start an extension keeps the fallback', () => {
  assert.equal(wantsSpaFallback('/.hidden'), true);
  assert.equal(wantsSpaFallback('/title.'), true);
});
