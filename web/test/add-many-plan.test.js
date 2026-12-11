import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listIndex, needsRefresh } from '../src/lib/add-one.js';
import {
  buildRows, chosen, rowStatuses, answerCandidates, choose, setSkip, rowsToAdd, summarize,
  overflowLines, leaveNotice,
} from '../src/lib/add-many-plan.js';

const cand = (tmdbId, mediaType = 'movie', existingId = null) => ({
  tmdbId, mediaType, title: `T${tmdbId}`, originalTitle: null, year: 2000, posterPath: null,
  overview: null, popularity: 1, existingId,
});
const result = (line, candidates, confident = true) => ({
  line, query: line.replace(/\s*\(\d{4}\)$/, ''), year: null, candidates, confident,
});

// The list holds Heat (949) as id 5, and has been refreshed since the answer: the list decides.
const ITEMS = [{ id: 5, tmdbId: 949, mediaType: 'movie' }];
const view = listIndex(ITEMS, { checked: true });

const RESULTS = [
  result('Poor Things (2023)', [cand(792307), cand(1)]),        // 0 confident, new
  result('Heat', [cand(949, 'movie', 5), cand(2)]),             // 1 confident, on the list
  result('asdfgh', [], false),                                  // 2 no match
  result('Dune', [cand(438631), cand(841), cand(90228, 'tv')], false), // 3 ambiguous
  result('Severance', [cand(95396, 'tv')]),                     // 4 confident, new
];

const byLine = (rows, line) => rows.find((r) => r.line === line);
/** line → status, for every row */
const statuses = (rows, v) => {
  const map = rowStatuses(rows, v);
  return Object.fromEntries(rows.map((r) => [r.line, map.get(r.key).status]));
};

test('buildRows: top candidate chosen; no-match and already-listed lines skipped', () => {
  const rows = buildRows(RESULTS, view);
  assert.equal(rows.length, 5);
  assert.equal(byLine(rows, 'Poor Things (2023)').choice, 0);
  assert.equal(byLine(rows, 'Poor Things (2023)').skip, false);
  assert.equal(byLine(rows, 'Heat').choice, 0);
  assert.equal(byLine(rows, 'Heat').skip, true);
  assert.equal(byLine(rows, 'asdfgh').choice, -1);
  assert.equal(byLine(rows, 'asdfgh').skip, true);
  assert.equal(byLine(rows, 'Dune').skip, false);
  assert.equal(chosen(byLine(rows, 'Dune')).tmdbId, 438631);
  assert.equal(chosen(byLine(rows, 'asdfgh')), null);
  // Keys are unique and stable.
  assert.equal(new Set(rows.map((r) => r.key)).size, 5);
});

test('buildRows: uncertain lines first, then no-match lines, then the rest, each in pasted order', () => {
  const rows = buildRows(RESULTS, view);
  assert.deepEqual(rows.map((r) => r.line), ['Dune', 'asdfgh', 'Poor Things (2023)', 'Heat', 'Severance']);
  assert.deepEqual(rows.map((r) => r.confident), [false, false, true, true, true]);
});

test('buildRows copes with a missing or odd answer', () => {
  assert.deepEqual(buildRows(undefined, view), []);
  const rows = buildRows([{ line: 'X', query: 'X', year: null }], view);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].candidates, []);
  assert.equal(rows[0].confident, false);
  assert.deepEqual(rowStatuses(rows, view).get(rows[0].key), { status: 'none', of: null });
});

test('rowStatuses follows the current list', () => {
  const rows = buildRows(RESULTS, view);
  assert.deepEqual(statuses(rows, view), {
    Dune: 'new', asdfgh: 'none', 'Poor Things (2023)': 'new', Heat: 'listed', Severance: 'new',
  });
  // Heat deleted meanwhile (and the list refreshed): the server's existingId no longer counts.
  assert.equal(statuses(rows, listIndex([], { checked: true })).Heat, 'new');
  // Poor Things added meanwhile.
  const later = listIndex([...ITEMS, { id: 9, tmdbId: 792307, mediaType: 'movie' }], { checked: true });
  assert.equal(statuses(rows, later)['Poor Things (2023)'], 'listed');
});

test('a title only the server reports as listed: refresh first; listed and skipped until the list says otherwise', () => {
  // Severance was added on another device; this device's list does not have it yet.
  const answer = [result('Severance', [cand(95396, 'tv', 12)]), result('Heat', [cand(949, 'movie', 5)])];
  const stale = listIndex(ITEMS);
  assert.equal(needsRefresh(answerCandidates(answer), stale), true);
  let rows = buildRows(answer, stale);
  assert.equal(statuses(rows, stale).Severance, 'listed');
  assert.equal(byLine(rows, 'Severance').skip, true);
  assert.equal(rowsToAdd(rows, stale).length, 0);

  // The refreshed list has it: still listed.
  const refreshed = listIndex([...ITEMS, { id: 12, tmdbId: 95396, mediaType: 'tv' }], { checked: true });
  assert.equal(needsRefresh(answerCandidates(answer), refreshed), false);
  rows = buildRows(answer, refreshed);
  assert.equal(statuses(rows, refreshed).Severance, 'listed');

  // The refreshed list does not have it (deleted a moment ago): new again, and not skipped.
  rows = buildRows(answer, view);
  assert.equal(statuses(rows, view).Severance, 'new');
  assert.equal(byLine(rows, 'Severance').skip, false);
  assert.equal(rowsToAdd(rows, view).length, 1);
});

test('answerCandidates: every candidate of every line; nothing unknown means no refresh', () => {
  assert.equal(answerCandidates(RESULTS).length, 8);
  assert.deepEqual(answerCandidates(undefined), []);
  assert.equal(needsRefresh(answerCandidates(RESULTS), listIndex(ITEMS)), false);
});

test('choose: another candidate updates the choice and the skip to match its status', () => {
  let rows = buildRows(RESULTS, view);
  const heat = byLine(rows, 'Heat');
  rows = choose(rows, heat.key, 1, view); // a title not on the list
  let row = rows.find((r) => r.key === heat.key);
  assert.equal(row.choice, 1);
  assert.equal(row.skip, false);
  assert.equal(statuses(rows, view).Heat, 'new');
  rows = choose(rows, heat.key, 0, view); // back to the listed one
  row = rows.find((r) => r.key === heat.key);
  assert.equal(row.skip, true);
  assert.equal(statuses(rows, view).Heat, 'listed');
  // Out-of-range choices and unknown keys change nothing.
  assert.equal(choose(rows, heat.key, 7, view), rows);
  assert.equal(choose(rows, 'nope', 0, view), rows);
  // The input is not changed.
  const before = buildRows(RESULTS, view);
  const snapshot = JSON.stringify(before);
  choose(before, heat.key, 1, view);
  assert.equal(JSON.stringify(before), snapshot);
});

test('setSkip toggles one row', () => {
  let rows = buildRows(RESULTS, view);
  const dune = byLine(rows, 'Dune');
  rows = setSkip(rows, dune.key, true);
  assert.equal(rows.find((r) => r.key === dune.key).skip, true);
  rows = setSkip(rows, dune.key, false);
  assert.equal(rows.find((r) => r.key === dune.key).skip, false);
});

test('rowsToAdd: not skipped, with a chosen match that is not on the list', () => {
  let rows = buildRows(RESULTS, view);
  assert.deepEqual(rowsToAdd(rows, view).map((r) => r.line), ['Dune', 'Poor Things (2023)', 'Severance']);
  rows = setSkip(rows, byLine(rows, 'Dune').key, true);
  assert.equal(rowsToAdd(rows, view).length, 2);
  // Un-skipping a listed or no-match row does not make it addable.
  rows = setSkip(rows, byLine(rows, 'Heat').key, false);
  rows = setSkip(rows, byLine(rows, 'asdfgh').key, false);
  assert.equal(rowsToAdd(rows, view).length, 2);
  // A title added meanwhile drops out.
  const later = listIndex([...ITEMS, { id: 6, tmdbId: 95396, mediaType: 'tv' }], { checked: true });
  assert.deepEqual(rowsToAdd(rows, later).map((r) => r.line), ['Poor Things (2023)']);
});

test('the same title chosen on two lines: the later one is a repeat, not counted or sent', () => {
  const answer = [
    result('Dune', [cand(438631), cand(841)], false),
    result('Dune (2021)', [cand(438631)]),
    result('Dune Part Two', [cand(693134), cand(438631)]),
  ];
  let rows = buildRows(answer, view);
  // Table order: Dune (uncertain) first, then the confident ones.
  assert.deepEqual(rows.map((r) => r.line), ['Dune', 'Dune (2021)', 'Dune Part Two']);
  let map = rowStatuses(rows, view);
  assert.deepEqual(map.get(byLine(rows, 'Dune (2021)').key), { status: 'repeat', of: 'Dune' });
  assert.deepEqual(map.get(byLine(rows, 'Dune').key), { status: 'new', of: null });
  assert.deepEqual(rowsToAdd(rows, view).map((r) => r.line), ['Dune', 'Dune Part Two']);

  // Choosing 438631 on "Dune Part Two" makes it a repeat too.
  rows = choose(rows, byLine(rows, 'Dune Part Two').key, 1, view);
  map = rowStatuses(rows, view);
  assert.deepEqual(map.get(byLine(rows, 'Dune Part Two').key), { status: 'repeat', of: 'Dune' });
  assert.deepEqual(rowsToAdd(rows, view).map((r) => r.line), ['Dune']);

  // Choosing another title on "Dune" ends the repeat: "Dune (2021)" is new and counted.
  rows = choose(rows, byLine(rows, 'Dune').key, 1, view);
  map = rowStatuses(rows, view);
  assert.deepEqual(map.get(byLine(rows, 'Dune (2021)').key), { status: 'new', of: null });
  assert.deepEqual(map.get(byLine(rows, 'Dune Part Two').key), { status: 'repeat', of: 'Dune (2021)' });
  assert.deepEqual(rowsToAdd(rows, view).map((r) => r.line), ['Dune', 'Dune (2021)']);

  // A skipped line does not claim its title: the next line with it is added instead.
  rows = setSkip(rows, byLine(rows, 'Dune (2021)').key, true);
  map = rowStatuses(rows, view);
  assert.equal(map.get(byLine(rows, 'Dune Part Two').key).status, 'new');
  assert.deepEqual(rowsToAdd(rows, view).map((r) => r.line), ['Dune', 'Dune Part Two']);
});

test('summarize: counts and the text to retry', () => {
  const rows = buildRows(RESULTS, view);
  const queue = rowsToAdd(rows, view); // Dune, Poor Things, Severance
  const [dune, poor, sev] = queue;
  const all = new Map([[dune.key, 'added'], [poor.key, 'added'], [sev.key, 'added']]);

  // The no-match line (asdfgh) stays in the box to be spelled again; Heat (listed) is skipped.
  let s = summarize({ rows, queue, outcomes: all });
  assert.deepEqual(s, { added: 3, skipped: 1, noMatch: 1, failed: 0, notAdded: 0, retryText: 'asdfgh', refreshed: true });

  // A duplicate counts as skipped; a failure is left to retry.
  s = summarize({ rows, queue, outcomes: new Map([[dune.key, 'duplicate'], [poor.key, 'failed'], [sev.key, 'added']]) });
  assert.deepEqual(s, { added: 1, skipped: 2, noMatch: 1, failed: 1, notAdded: 0, retryText: 'Poor Things (2023)\nasdfgh', refreshed: true });

  // Cancelled after the first: the rest are not added and stay in the box, after the failures
  // and before the lines that found nothing.
  s = summarize({ rows, queue, outcomes: new Map([[dune.key, 'failed']]) });
  assert.deepEqual(s, { added: 0, skipped: 1, noMatch: 1, failed: 1, notAdded: 2, retryText: 'Dune\nPoor Things (2023)\nSeverance\nasdfgh', refreshed: true });

  // Lines past the lookup limit are kept too, last; a failed list refresh is reported.
  s = summarize({ rows, queue, outcomes: all, overflow: ['Alien', 'Aliens'], refreshed: false });
  assert.equal(s.retryText, 'asdfgh\nAlien\nAliens');
  assert.equal(s.refreshed, false);

  // A line skipped by hand is not put back.
  const skipped = setSkip(rows, byLine(rows, 'Severance').key, true);
  const q2 = rowsToAdd(skipped, view);
  s = summarize({ rows: skipped, queue: q2, outcomes: new Map(q2.map((r) => [r.key, 'added'])) });
  assert.equal(s.retryText, 'asdfgh');
  assert.equal(s.skipped, 2);
});

test('leaveNotice: added, failed and an unrefreshed list are all mentioned', () => {
  const t = (key, params) => (params ? `${key}(${params.n})` : key);
  const base = { added: 3, skipped: 0, noMatch: 0, failed: 0, notAdded: 0, retryText: '', refreshed: true };
  assert.equal(leaveNotice(base, t), 'add.many.leftDone(3)');
  assert.equal(leaveNotice({ ...base, notAdded: 2, retryText: 'a\nb' }, t), 'add.many.leftStopped(3) add.many.leftWaiting');
  assert.equal(leaveNotice({ ...base, failed: 2, retryText: 'a\nb' }, t), 'add.many.leftDone(3) add.many.leftFailed(2) add.many.leftWaiting');
  assert.equal(
    leaveNotice({ ...base, failed: 1, notAdded: 1, retryText: 'a\nb', refreshed: false }, t),
    'add.many.leftStopped(3) add.many.leftFailed(1) add.many.leftWaiting add.many.refreshFailed',
  );
});

test('overflowLines: the pasted lines after the last one looked up', () => {
  const text = 'Heat\r\n\r\n- Alien (1979)\n  Heat  \n# comment\nBlade Runner\n\nArrival\n';
  const results = [{ line: 'Heat' }, { line: '- Alien (1979)' }];
  assert.deepEqual(overflowLines(text, results), ['Heat', '# comment', 'Blade Runner', 'Arrival']);
  assert.deepEqual(overflowLines(text, []), ['Heat', '- Alien (1979)', 'Heat', '# comment', 'Blade Runner', 'Arrival']);
  assert.deepEqual(overflowLines('Heat\nAlien', [{ line: 'Heat' }, { line: 'Alien' }]), []);
  // A result line that cannot be found leaves nothing to keep (better than guessing).
  assert.deepEqual(overflowLines('Heat', [{ line: 'Gone' }]), []);
});
