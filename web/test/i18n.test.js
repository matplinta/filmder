import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLang, translate, plural } from '../src/lib/i18n.js';
import en, { parts as enParts } from '../src/lib/en.js';
import pl, { parts as plParts } from '../src/lib/pl.js';
import { genreName } from '../src/lib/genres.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// The dictionary partials in src/lib/dict/: `common` is shared; each screen task owns one pair.
const SCREEN_PARTS = ['browse', 'detail', 'list', 'add', 'menu'];

test('both languages are merged from the same partials', () => {
  assert.deepEqual(Object.keys(enParts).sort(), ['common', ...SCREEN_PARTS].sort());
  assert.deepEqual(Object.keys(plParts).sort(), Object.keys(enParts).sort());
});

test('every partial pair has identical keys', () => {
  for (const name of Object.keys(enParts)) {
    assert.deepEqual(Object.keys(plParts[name]).sort(), Object.keys(enParts[name]).sort(), `dict/${name}.en.js and dict/${name}.pl.js differ`);
  }
});

test('no key appears in two partials, and the merge holds every partial key', () => {
  for (const [lang, partials, merged] of [['en', enParts, en], ['pl', plParts, pl]]) {
    const owner = new Map();
    for (const [name, dict] of Object.entries(partials)) {
      for (const key of Object.keys(dict)) {
        assert.ok(!owner.has(key), `${lang}: "${key}" is in both ${owner.get(key)} and ${name}`);
        owner.set(key, name);
        assert.equal(merged[key], dict[key], `${lang}: "${key}" is not merged from ${name}`);
      }
    }
    assert.deepEqual(Object.keys(merged).sort(), [...owner.keys()].sort(), `${lang}: the merge has keys of its own`);
  }
});

test('screen partial keys start with the partial name; common keys never do', () => {
  for (const partials of [enParts, plParts]) {
    for (const name of SCREEN_PARTS) {
      for (const key of Object.keys(partials[name])) {
        assert.ok(key.startsWith(`${name}.`), `"${key}" in dict/${name} must start with "${name}."`);
      }
    }
    for (const key of Object.keys(partials.common)) {
      const screen = SCREEN_PARTS.find((name) => key.startsWith(`${name}.`));
      assert.equal(screen, undefined, `"${key}" in dict/common belongs in dict/${screen}`);
    }
  }
});

test('the shared keys the screens rely on exist', () => {
  for (const key of [
    'type.movie', 'type.tv', 'facts.seasons', 'common.watched',
    'common.markWatched', 'common.edit', 'common.delete', 'common.fixMatch',
    'common.findInRadarr', 'common.findInSonarr', 'common.more', 'common.info', 'common.close',
    'common.cancel', 'common.save', 'common.clear', 'common.retry',
    'common.undo', 'common.onYourList', 'common.noResults', 'common.loading',
    'field.note', 'field.premise', 'field.tags', 'field.year', 'field.title',
  ]) {
    assert.ok(Object.hasOwn(enParts.common, key), `dict/common lacks "${key}"`);
  }
  assert.equal(translate('pl', 'facts.seasons', { n: 1 }), '1 sezon');
  assert.equal(translate('pl', 'facts.seasons', { n: 3 }), '3 sezony');
  assert.equal(translate('pl', 'facts.seasons', { n: 5 }), '5 sezonów');
  assert.equal(translate('en', 'facts.seasons', { n: 2 }), '2 seasons');
});

test('en and pl have identical keys and no empty values', () => {
  assert.deepEqual(Object.keys(pl).sort(), Object.keys(en).sort());
  assert.ok(Object.keys(en).length > 0);
  for (const [name, dict] of [['en', en], ['pl', pl]]) {
    for (const [key, value] of Object.entries(dict)) {
      assert.equal(typeof value, 'string', `${name}.${key} is not text`);
      assert.ok(value.trim() !== '', `${name}.${key} is empty`);
      // Every plural form must be filled in.
      for (const form of value.split('|')) assert.ok(form.trim() !== '', `${name}.${key} has an empty plural form`);
    }
  }
});

test('plural strings have the right number of forms for each language', () => {
  for (const key of Object.keys(en)) {
    const enForms = en[key].split('|').length;
    const plForms = pl[key].split('|').length;
    if (enForms === 1 && plForms === 1) continue;
    assert.equal(enForms, 2, `en.${key} needs one|other`);
    assert.equal(plForms, 3, `pl.${key} needs one|few|many`);
  }
});

test('detectLang', () => {
  assert.equal(detectLang(['pl-PL', 'en']), 'pl');
  assert.equal(detectLang(['en-GB', 'pl']), 'en');
  assert.equal(detectLang([]), 'en');
  assert.equal(detectLang(['pl']), 'pl');
  assert.equal(detectLang(['PL-pl']), 'pl');
  assert.equal(detectLang(undefined), 'en');
});

test('placeholders and missing keys', () => {
  assert.equal(translate('en', 'app.name'), 'Filmder');
  assert.equal(translate('en', 'toast.removed', { title: 'Heat' }), 'Deleted “Heat”');
  assert.equal(translate('pl', 'toast.removed', { title: 'Heat' }), 'Usunięto „Heat”');
  // A missing key comes back as the key itself, in either language.
  assert.equal(translate('en', 'no.such.key'), 'no.such.key');
  assert.equal(translate('pl', 'no.such.key', { title: 'x' }), 'no.such.key');
  // An unknown language falls back to English.
  assert.equal(translate('de', 'nav.list'), en['nav.list']);
  // A placeholder without a value is left visible rather than printed as "undefined".
  const text = translate('en', 'toast.removed');
  assert.equal(text, 'Deleted “{title}”');
  assert.doesNotMatch(text, /undefined|null/);
  // Counted strings pick the plural form from {n}.
  assert.equal(translate('en', 'count.titles', { n: 1 }), '1 title');
  assert.equal(translate('en', 'count.titles', { n: 0 }), '0 titles');
  assert.equal(translate('pl', 'count.titles', { n: 5 }), '5 tytułów');
});

test('Polish plurals: 1 tytuł, 2 tytuły, 5 tytułów, 22 tytuły, 12 tytułów', () => {
  const forms = ['tytuł', 'tytuły', 'tytułów'];
  const cases = [[1, 'tytuł'], [2, 'tytuły'], [4, 'tytuły'], [5, 'tytułów'], [11, 'tytułów'],
    [12, 'tytułów'], [14, 'tytułów'], [21, 'tytułów'], [22, 'tytuły'], [0, 'tytułów'],
    [101, 'tytułów'], [112, 'tytułów'], [124, 'tytuły']];
  for (const [n, expected] of cases) assert.equal(plural('pl', n, forms), expected, `n = ${n}`);
  for (const [n, expected] of [[1, '1 tytuł'], [2, '2 tytuły'], [5, '5 tytułów'], [22, '22 tytuły'], [12, '12 tytułów']]) {
    assert.equal(translate('pl', 'count.titles', { n }), expected);
  }
  assert.equal(plural('en', 1, ['title', 'titles']), 'title');
  assert.equal(plural('en', 2, ['title', 'titles']), 'titles');
});

test('genreName covers the TMDB table in both languages and is null for unknown ids', () => {
  assert.equal(genreName(28, 'en'), 'Action');
  assert.equal(genreName(28, 'pl'), 'Akcja');
  assert.equal(genreName(878, 'pl'), 'Sci-Fi');
  assert.equal(genreName(10765, 'en'), 'Sci-Fi & Fantasy');
  assert.equal(genreName(10766, 'pl'), 'Opera mydlana');
  assert.equal(genreName(99999, 'en'), null);
  assert.equal(genreName(null, 'pl'), null);
});

test('every key is used by the interface (no leftovers from earlier screens)', () => {
  const src = join(dirname(fileURLToPath(import.meta.url)), '../src');
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'dict') walk(path);
      } else if (/\.(svelte|js)$/.test(entry.name)) {
        files.push(readFileSync(path, 'utf8'));
      }
    }
  };
  walk(src);
  const code = files.join('\n');
  const unused = Object.keys(en).filter((key) => {
    if ([`'${key}'`, `"${key}"`, `\`${key}\``].some((quoted) => code.includes(quoted))) return false;
    // Keys built at run time, e.g. t(`type.${mediaType}`) or `error.${code}`.
    const prefix = key.slice(0, key.lastIndexOf('.') + 1);
    return !code.includes(`\`${prefix}\${`);
  });
  assert.deepEqual(unused, []);
});

test('each key uses the same placeholders in both languages', () => {
  const placeholders = (value) => [...new Set([...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
  for (const key of Object.keys(en)) {
    assert.deepEqual(placeholders(pl[key]), placeholders(en[key]), `placeholders of "${key}"`);
  }
});
