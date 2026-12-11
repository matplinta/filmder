import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchSection, regionName } from '../src/lib/detail-providers.js';

const netflix = { name: 'Netflix', logoPath: '/n.jpg' };
const apple = { name: 'Apple TV', logoPath: '/a.jpg' };
const google = { name: 'Google Play Movies', logoPath: null };

test('while loading: the quiet placeholder', () => {
  assert.deepEqual(watchSection({ status: 'loading' }), { kind: 'loading' });
});

test('a failed lookup, or an answer of the wrong shape, hides the section', () => {
  assert.deepEqual(watchSection({ status: 'failed' }), { kind: 'hidden' });
  assert.deepEqual(watchSection({ status: 'done', providers: undefined }), { kind: 'hidden' });
  assert.deepEqual(watchSection({ status: 'done', providers: 'Netflix' }), { kind: 'hidden' });
  assert.deepEqual(watchSection({ status: 'done', providers: [netflix] }), { kind: 'hidden' });
  assert.deepEqual(watchSection(null), { kind: 'hidden' });
  assert.deepEqual(watchSection({ status: 'idle' }), { kind: 'hidden' });
});

test('no entry for the region, or every group empty: the "not available" line', () => {
  assert.deepEqual(watchSection({ status: 'done', providers: null }), { kind: 'none' });
  assert.deepEqual(
    watchSection({ status: 'done', providers: { link: 'https://www.themoviedb.org/x', stream: [], rent: [], buy: [] } }),
    { kind: 'none' },
  );
  // Groups missing or holding only nameless entries count as empty.
  assert.deepEqual(watchSection({ status: 'done', providers: { link: null } }), { kind: 'none' });
  assert.deepEqual(
    watchSection({ status: 'done', providers: { link: null, stream: [{ name: ' ', logoPath: '/x.jpg' }, null], rent: 'x' } }),
    { kind: 'none' },
  );
});

test('stream, and rent and buy merged without repeating a service', () => {
  const view = watchSection({
    status: 'done',
    providers: {
      link: 'https://www.themoviedb.org/tv/95396-severance/watch?locale=PL',
      stream: [apple],
      rent: [apple, google],
      buy: [{ name: 'apple tv', logoPath: '/other.jpg' }, google, { name: 'Rakuten TV', logoPath: '/r.jpg' }],
    },
  });
  assert.deepEqual(view, {
    kind: 'groups',
    link: 'https://www.themoviedb.org/tv/95396-severance/watch?locale=PL',
    stream: [apple],
    rentBuy: [apple, google, { name: 'Rakuten TV', logoPath: '/r.jpg' }],
  });
});

test('names are trimmed, logos default to null, repeats within a group are dropped', () => {
  const view = watchSection({
    status: 'done',
    providers: {
      link: null,
      stream: [{ name: ' Netflix ', logoPath: '/n.jpg' }, { name: 'NETFLIX', logoPath: '/n2.jpg' }, { name: 'Max' }],
      rent: [],
      buy: [],
    },
  });
  assert.deepEqual(view, {
    kind: 'groups',
    link: null,
    stream: [netflix, { name: 'Max', logoPath: null }],
    rentBuy: [],
  });
});

test('only rent or buy: an empty stream group, and a link that is not a web address is dropped', () => {
  const view = watchSection({ status: 'done', providers: { link: 'javascript:alert(1)', stream: [], rent: [], buy: [google] } });
  assert.deepEqual(view, { kind: 'groups', link: null, stream: [], rentBuy: [google] });
});

test('regionName: the country in the interface language, the code as a fallback', () => {
  assert.equal(regionName('PL', 'en'), 'Poland');
  assert.equal(regionName('PL', 'pl'), 'Polska');
  assert.equal(regionName('de', 'en'), 'Germany');
  assert.equal(regionName('', 'en'), null);
  assert.equal(regionName(null, 'pl'), null);
  assert.equal(regionName('not a region', 'en'), null);
});
