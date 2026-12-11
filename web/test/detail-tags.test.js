import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTags, splitDraft, tagSuggestions, tagsFull, MAX_TAGS, MAX_TAG_LENGTH } from '../src/lib/detail-tags.js';

test('the limits match the server', () => {
  assert.equal(MAX_TAGS, 20);
  assert.equal(MAX_TAG_LENGTH, 40);
});

test('addTags: trims, skips blanks and case-insensitive repeats, keeps the order', () => {
  assert.deepEqual(addTags([], '  drama '), ['drama']);
  assert.deepEqual(addTags(['Drama'], 'drama'), ['Drama']);
  assert.deepEqual(addTags(['Drama'], '   '), ['Drama']);
  assert.deepEqual(addTags(['Drama'], 'kino, best 2023,,  Kino '), ['Drama', 'kino', 'best 2023']);
  assert.deepEqual(addTags(['a'], ''), ['a']);
  assert.deepEqual(addTags(['a'], null), ['a']);
});

test('addTags: does not change the array it was given', () => {
  const tags = ['a'];
  const out = addTags(tags, 'b');
  assert.deepEqual(tags, ['a']);
  assert.deepEqual(out, ['a', 'b']);
});

test('addTags: a known tag keeps its spelling', () => {
  assert.deepEqual(addTags([], 'kino autorskie', ['Kino Autorskie', 'Drama']), ['Kino Autorskie']);
  assert.deepEqual(addTags([], 'new one', ['Drama']), ['new one']);
});

test('addTags: cuts a tag at 40 characters and stops at 20 tags', () => {
  const long = 'x'.repeat(45);
  assert.deepEqual(addTags([], long), ['x'.repeat(40)]);
  const nineteen = Array.from({ length: 19 }, (_, i) => `t${i}`);
  assert.deepEqual(addTags(nineteen, 'a, b, c'), [...nineteen, 'a']);
  const twenty = [...nineteen, 'a'];
  assert.deepEqual(addTags(twenty, 'z'), twenty);
});

test('tagsFull: true from 20 tags on, when nothing more can be added', () => {
  const tags = (n) => Array.from({ length: n }, (_, i) => `t${i}`);
  assert.equal(tagsFull([]), false);
  assert.equal(tagsFull(tags(19)), false);
  assert.equal(tagsFull(tags(20)), true);
  assert.equal(tagsFull(tags(21)), true);
  // full means addTags refuses more, and removing one makes room again
  assert.deepEqual(addTags(tags(20), 'one, two'), tags(20));
  assert.equal(tagsFull(tags(20).slice(0, -1)), false);
});

test('addTags: a pasted list of several tags becomes several tags, each cut at 40 characters', () => {
  const pasted = `drama, ${'y'.repeat(50)}, kino autorskie, best 2023`;
  assert.deepEqual(addTags([], pasted), ['drama', 'y'.repeat(40), 'kino autorskie', 'best 2023']);
});

test('splitDraft: text before the last comma is ready to add, the rest stays in the field', () => {
  assert.deepEqual(splitDraft('drama'), { ready: '', rest: 'drama' });
  assert.deepEqual(splitDraft('drama,'), { ready: 'drama', rest: '' });
  assert.deepEqual(splitDraft('drama, kino,  be'), { ready: 'drama, kino', rest: 'be' });
  assert.deepEqual(splitDraft(''), { ready: '', rest: '' });
  assert.deepEqual(splitDraft(','), { ready: '', rest: '' });
});

test('tagSuggestions: known tags not chosen yet, matching the draft, starts-with first', () => {
  const known = ['Animation', 'best 2023', 'Drama', 'kino autorskie', 'Łódź', 'Mama'];
  assert.deepEqual(tagSuggestions(known, ['drama'], ''), ['Animation', 'best 2023', 'kino autorskie', 'Łódź', 'Mama']);
  assert.deepEqual(tagSuggestions(known, [], 'ma'), ['Mama', 'Animation', 'Drama']);
  assert.deepEqual(tagSuggestions(known, [], 'lodz'), ['Łódź']);
  assert.deepEqual(tagSuggestions(known, [], 'AUTOR'), ['kino autorskie']);
  assert.deepEqual(tagSuggestions(known, ['Mama'], 'mama'), []);
  assert.deepEqual(tagSuggestions(known, [], 'zzz'), []);
});

test('tagSuggestions: an exact match of the draft is still offered; the list is capped', () => {
  assert.deepEqual(tagSuggestions(['Drama', 'Dramedy'], [], 'drama'), ['Drama']);
  const many = Array.from({ length: 30 }, (_, i) => `tag${String(i).padStart(2, '0')}`);
  assert.equal(tagSuggestions(many, [], '').length, 10);
  assert.equal(tagSuggestions(many, [], '', 4).length, 4);
});
