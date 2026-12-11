import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readExport, isFilmderExport, importCounts, importResult } from '../src/lib/menu-import.js';

const envelope = (items) => ({ app: 'filmder', format: 1, exportedAt: '2026-12-10T20:00:00.000Z', items });
const rows = [
  { tmdbId: 603, mediaType: 'movie', title: 'The Matrix' },
  { tmdbId: null, mediaType: 'movie', title: 'Kingsajz' },
];

test('isFilmderExport accepts the export envelope', () => {
  assert.equal(isFilmderExport(envelope(rows)), true);
  assert.equal(isFilmderExport(envelope([])), true, 'an empty list is still an export');
  assert.equal(isFilmderExport({ app: 'filmder', format: 1, items: [] }), true, 'exportedAt is not needed');
});

test('isFilmderExport refuses anything else', () => {
  for (const value of [
    null, undefined, 42, 'filmder', [], [envelope(rows)],
    {},
    { foo: 1 },
    { app: 'other', format: 1, items: [] },
    { app: 'Filmder', format: 1, items: [] },
    { app: 'filmder', format: 2, items: [] },
    { app: 'filmder', format: '1', items: [] },
    { app: 'filmder', items: [] },
    { app: 'filmder', format: 1 },
    { app: 'filmder', format: 1, items: null },
    { app: 'filmder', format: 1, items: { 0: rows[0] } },
    { name: 'filmder', version: '0.1.0', type: 'module' }, // package.json
  ]) {
    assert.equal(isFilmderExport(value), false, JSON.stringify(value));
  }
});

test('readExport parses an export file', () => {
  const data = envelope(rows);
  const result = readExport(JSON.stringify(data, null, 2));
  assert.deepEqual(result, { ok: true, body: data });
});

test('readExport tolerates a byte-order mark and surrounding whitespace', () => {
  const data = envelope(rows);
  assert.deepEqual(readExport(`﻿\n${JSON.stringify(data)}\r\n`), { ok: true, body: data });
});

test('readExport tells a file that is not JSON from JSON that is not an export', () => {
  const full = JSON.stringify(envelope(rows));
  for (const text of ['', '   ', 'not json', full.slice(0, full.length - 20), '{"app":"filmder",}', '\u0000\u0001PNG']) {
    assert.deepEqual(readExport(text), { ok: false, error: 'not_json' }, JSON.stringify(text));
  }
  for (const text of ['[]', 'null', '42', '"filmder"', '{"name":"filmder","version":"0.1.0"}',
    '{"app":"filmder","format":2,"items":[]}', '{"app":"filmder","format":1}']) {
    assert.deepEqual(readExport(text), { ok: false, error: 'not_filmder' }, text);
  }
});

test('readExport refuses something that is not text', () => {
  for (const value of [undefined, null, 42, {}]) {
    assert.deepEqual(readExport(value), { ok: false, error: 'not_json' });
  }
});

test('importCounts: the whole list goes, the file comes in', () => {
  assert.deepEqual(importCounts(new Array(57), envelope(rows)), { removed: 57, loaded: 2 });
  assert.deepEqual(importCounts([], envelope(rows)), { removed: 0, loaded: 2 });
  assert.deepEqual(importCounts(new Array(3), envelope([])), { removed: 3, loaded: 0 });
  assert.deepEqual(importCounts(undefined, envelope(rows)), { removed: 0, loaded: 2 });
});

test('importResult reads the server answer, falling back to the counts that were shown', () => {
  const shown = { removed: 5, loaded: 2 };
  assert.deepEqual(importResult({ removed: 7, loaded: 2 }, shown), { removed: 7, loaded: 2 });
  assert.deepEqual(importResult({ removed: 0, loaded: 0 }, shown), { removed: 0, loaded: 0 });
  for (const answer of [null, undefined, {}, { removed: 'x', loaded: null }, { removed: -1, loaded: 1.5 }]) {
    assert.deepEqual(importResult(answer, shown), shown, JSON.stringify(answer));
  }
});
