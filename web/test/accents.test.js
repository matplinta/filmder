import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACCENTS, DEFAULT_ACCENT, normalizeAccent, ACCENT_SWATCH } from '../src/lib/accents.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the accents, azure first and by default', () => {
  assert.deepEqual([...ACCENTS], ['azure', 'amber', 'coral', 'rose', 'violet', 'teal', 'cream']);
  assert.equal(DEFAULT_ACCENT, 'azure');
  assert.ok(Object.isFrozen(ACCENTS));
});

test('normalizeAccent keeps a known name and falls back to azure', () => {
  for (const name of ACCENTS) assert.equal(normalizeAccent(name), name);
  for (const value of [undefined, null, '', 'purple', 'Azure', 42, {}, ['amber']]) {
    assert.equal(normalizeAccent(value), 'azure', `for ${JSON.stringify(value)}`);
  }
});

test('ACCENT_SWATCH has a base colour for exactly the accents', () => {
  assert.deepEqual(Object.keys(ACCENT_SWATCH).sort(), [...ACCENTS].sort());
  for (const name of ACCENTS) assert.match(ACCENT_SWATCH[name], /^#[0-9a-f]{6}$/, name);
  assert.equal(ACCENT_SWATCH.azure, '#4ea8ff');
});

test('tokens.css has a block per accent with every accent token, and azure as the default', () => {
  const css = read('../src/styles/tokens.css');
  const TOKENS = ['--c-accent', '--c-accent-hover', '--c-accent-pressed', '--c-accent-text',
    '--c-accent-soft', '--c-on-accent', '--c-focus'];
  const tokensIn = (block) => [...block.matchAll(/(--c-[a-z-]+)\s*:/g)].map((m) => m[1]);

  for (const name of ACCENTS) {
    const block = css.match(new RegExp(`:root\\[data-accent="${name}"\\][^{]*\\{([^}]*)\\}`));
    assert.ok(block, `a :root[data-accent="${name}"] block`);
    assert.deepEqual(tokensIn(block[1]).sort(), [...TOKENS].sort(), `the tokens of ${name}`);
    assert.match(block[1], new RegExp(`--c-accent:\\s*${ACCENT_SWATCH[name]};`), `${name} base matches its swatch`);
  }
  // The plain :root block (no attribute yet, or an unknown one) carries azure.
  const root = css.match(/^:root \{([\s\S]*?)^\}/m);
  assert.ok(root, 'a plain :root block');
  assert.match(root[1], new RegExp(`--c-accent:\\s*${ACCENT_SWATCH.azure};`));

  // Every accent block names one accent; there are no blocks for unknown names.
  const named = [...css.matchAll(/data-accent="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(named)].sort(), [...ACCENTS].sort());
});

test('index.html applies a stored accent before first paint, with the same names', () => {
  const html = read('../index.html');
  const list = html.match(/var accents = (\[[^\]]*\]);/);
  assert.ok(list, 'the early accent script lists the accents');
  assert.deepEqual(JSON.parse(list[1].replaceAll("'", '"')), [...ACCENTS]);
  assert.ok(html.indexOf('var accents') < html.indexOf('src="/src/main.js"'), 'runs before the app');
});
