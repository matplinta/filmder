import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEditDrafts, sameFields } from '../src/lib/edit-drafts.js';

const base = { note: 'old', premise: '', tags: ['a', 'b'], tagDraft: '' };

test('sameFields compares the four fields (tags in order)', () => {
  assert.equal(sameFields(base, { ...base, tags: ['a', 'b'] }), true);
  assert.equal(sameFields(base, { ...base, note: 'new' }), false);
  assert.equal(sameFields(base, { ...base, tags: ['b', 'a'] }), false);
  assert.equal(sameFields(base, { ...base, tagDraft: 'c' }), false);
  assert.equal(sameFields(base, { ...base, premise: ' ' }), false);
});

test('a changed form is kept per title and given back once', () => {
  const drafts = createEditDrafts();
  drafts.keep(3, { ...base, note: 'typed on the sofa' }, base);
  assert.equal(drafts.has(3), true);
  assert.deepEqual(drafts.take(3), { ...base, note: 'typed on the sofa' });
  assert.equal(drafts.take(3), null, 'taken back into the form');
  assert.equal(drafts.take(4), null);
});

test('an unchanged form is not kept, and replaces an older draft', () => {
  const drafts = createEditDrafts();
  drafts.keep(3, { ...base, note: 'x' }, base);
  drafts.keep(3, { ...base }, base);
  assert.equal(drafts.take(3), null);
});

test('drop forgets a draft (saved or cancelled); the kept copy is not the caller’s object', () => {
  const drafts = createEditDrafts();
  const fields = { ...base, tags: ['a', 'b', 'c'] };
  drafts.keep(5, fields, base);
  fields.tags.push('d');
  assert.deepEqual(drafts.take(5).tags, ['a', 'b', 'c']);
  drafts.keep(5, { ...base, note: 'y' }, base);
  drafts.drop(5);
  assert.equal(drafts.take(5), null);
});
