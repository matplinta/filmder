import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LINES, parseLines, rankCandidates, isConfident } from '../match.js';

/** Build a Candidate (the shape server/tmdb.js produces) with sensible defaults. */
let nextId = 1;
const cand = (over) => ({
  tmdbId: nextId++,
  mediaType: 'movie',
  title: 'Untitled',
  originalTitle: null,
  year: null,
  posterPath: null,
  overview: null,
  popularity: 1,
  ...over,
});

// ---------- parseLines ----------

test('parseLines cleans messy input', () => {
  const { entries, truncated } = parseLines('Poor Things (2023)\r\n\r\n- Soul  \n3. Arcane\n# comment\npoor things (2023)\n• Dune: Part Two');
  assert.deepEqual(entries.map(e => [e.query, e.year]), [['Poor Things', 2023], ['Soul', null], ['Arcane', null], ['Dune: Part Two', null]]);
  assert.equal(truncated, false);
});

test('a bracket that is not a year stays in the query', () => {
  assert.equal(parseLines('Mulan (live-action)').entries[0].query, 'Mulan (live-action)');
});

test('a title that is only a year is kept', () => {          // "1917", "2012"
  assert.deepEqual(parseLines('1917').entries.map(e => [e.query, e.year]), [['1917', null]]);
});

test('caps at 200 entries', () => {
  const r = parseLines(Array.from({ length: 250 }, (_, i) => 'Title ' + i).join('\n'));
  assert.equal(r.entries.length, 200); assert.equal(r.truncated, true);
  assert.equal(MAX_LINES, 200);
});

test('exactly 200 entries is not truncated, and duplicates do not count towards the cap', () => {
  const lines = Array.from({ length: 200 }, (_, i) => 'Title ' + i);
  const r = parseLines([...lines, 'title 0', 'TITLE 1'].join('\n'));
  assert.equal(r.entries.length, 200); assert.equal(r.truncated, false);
});

test('parseLines strips the other bullet and numbering styles and keeps the trimmed line', () => {
  const { entries } = parseLines('* Arrival\n12) Heat (1995)\n  7.   Seven  \n');
  assert.deepEqual(entries, [
    { line: '* Arrival', query: 'Arrival', year: null },
    { line: '12) Heat (1995)', query: 'Heat', year: 1995 },
    { line: '7.   Seven', query: 'Seven', year: null },
  ]);
});

test('titles that start with a number are not mistaken for numbering', () => {
  const { entries } = parseLines('2001: A Space Odyssey (1968)\n1917 (2019)\n9');
  assert.deepEqual(entries.map(e => [e.query, e.year]), [['2001: A Space Odyssey', 1968], ['1917', 2019], ['9', null]]);
});

test('a bracketed year outside 1880-2100 stays in the query', () => {
  assert.deepEqual(parseLines('Odd (1700)\nFuture (2200)\nEdge (1880)').entries.map(e => [e.query, e.year]),
    [['Odd (1700)', null], ['Future (2200)', null], ['Edge', 1880]]);
});

test('the same title with different years is kept twice; same title and year collapses case-insensitively', () => {
  const { entries } = parseLines('Dune (1984)\nDune (2021)\nDUNE (2021)\nSoul\nsoul');
  assert.deepEqual(entries.map(e => [e.query, e.year]), [['Dune', 1984], ['Dune', 2021], ['Soul', null]]);
});

test('parseLines accepts an array of lines and ignores junk', () => {
  const { entries, truncated } = parseLines(['Coma', '', '   ', '# skip me', 'Identity\r\nMissing']);
  assert.deepEqual(entries.map(e => e.query), ['Coma', 'Identity', 'Missing']);
  assert.equal(truncated, false);
  assert.deepEqual(parseLines('').entries, []);
});

// ---------- rankCandidates ----------

test('exact title with matching year wins over a more popular near-match', () => {
  const series = cand({ mediaType: 'tv', title: 'Watchmen', year: 2019, popularity: 90 });
  const film = cand({ mediaType: 'movie', title: 'Watchmen', year: 2009, popularity: 20 });
  const ranked = rankCandidates([series, film], { query: 'Watchmen', year: 2009 });
  assert.equal(ranked[0].tmdbId, film.tmdbId);
  assert.equal(ranked[0].score, 1);
  assert.ok(ranked[1].score < ranked[0].score);
  assert.equal(isConfident(ranked), true);
});

test('type preference picks the series', () => {
  const film = cand({ mediaType: 'movie', title: 'Watchmen', year: 2009, popularity: 90 });
  const series = cand({ mediaType: 'tv', title: 'Watchmen', year: 2019, popularity: 20 });
  const ranked = rankCandidates([film, series], { query: 'Watchmen', type: 'tv' });
  assert.equal(ranked[0].mediaType, 'tv');
  assert.equal(ranked[0].tmdbId, series.tmdbId);
  assert.equal(isConfident(ranked), true);
});

test('accents and punctuation are ignored', () => {
  const leon = cand({ title: 'Léon: The Professional', originalTitle: 'Léon', year: 1994 });
  const [top] = rankCandidates([leon], { query: 'Leon The Professional' });
  assert.ok(top.score >= 0.8, `score ${top.score}`);
  // letters that do not decompose (Polish ł, Danish ø) and apostrophes are folded too
  const polish = cand({ title: 'Ziemia obiecana', originalTitle: 'Człowiek z żelaza' });
  assert.equal(rankCandidates([polish], { query: 'czlowiek z zelaza' })[0].score, 1);
  assert.equal(rankCandidates([cand({ title: "Schindler's List" })], { query: 'Schindlers List' })[0].score, 1);
});

test('originalTitle counts', () => {
  const cog = cand({ title: 'City of God', originalTitle: 'Cidade de Deus', year: 2002 });
  const other = cand({ title: 'God of War', year: 2001, popularity: 50 });
  const ranked = rankCandidates([other, cog], { query: 'Cidade de Deus' });
  assert.equal(ranked[0].tmdbId, cog.tmdbId);
  assert.ok(ranked[0].score >= 0.8, `score ${ranked[0].score}`);
  assert.equal(isConfident(ranked), true);
});

test('isConfident: clear winner true; two same-title candidates with no year false; empty list false', () => {
  const clear = rankCandidates(
    [cand({ title: 'Arrival', year: 2016 }), cand({ title: 'The Arrival', year: 1996 })],
    { query: 'Arrival' },
  );
  assert.equal(isConfident(clear), true);

  const twins = rankCandidates(
    [cand({ title: 'Coma', year: 1978 }), cand({ title: 'Coma', year: 2019 })],
    { query: 'Coma' },
  );
  assert.equal(twins[0].score, twins[1].score);
  assert.equal(isConfident(twins), false);

  assert.equal(isConfident([]), false);
  assert.equal(isConfident(rankCandidates([], { query: 'Coma' })), false);
});

test('isConfident: a lone candidate needs a score of at least 0.8; a margin of exactly 0.1 is enough', () => {
  assert.equal(isConfident([{ ...cand({ title: 'Soul' }), score: 0.8 }]), true);
  assert.equal(isConfident([{ ...cand({ title: 'Soul' }), score: 0.79 }]), false);
  assert.equal(isConfident([{ ...cand(), score: 1 }, { ...cand(), score: 0.9 }]), true);
  assert.equal(isConfident([{ ...cand(), score: 1 }, { ...cand(), score: 0.91 }]), false);
});

test('a title that merely contains the query scores clearly lower than an exact match, however popular', () => {
  const chapter = cand({ title: 'Watchmen: Chapter I', year: 2024, popularity: 500 });
  const exact = cand({ title: 'Watchmen', year: 2009, popularity: 5 });
  const ranked = rankCandidates([chapter, exact], { query: 'Watchmen' });
  assert.equal(ranked[0].tmdbId, exact.tmdbId);
  assert.ok(ranked[0].score - ranked[1].score >= 0.2, `gap ${ranked[0].score - ranked[1].score}`);
  assert.ok(ranked[1].score < 0.8);
  assert.equal(isConfident(ranked), true);
});

test('without a wanted year, year does not penalise anything', () => {
  const ranked = rankCandidates(
    [cand({ title: 'Soul', year: 2020 }), cand({ title: 'Soul', year: null }), cand({ title: 'Soul', year: 1950 })],
    { query: 'Soul' },
  );
  assert.deepEqual(ranked.map(r => r.score), [1, 1, 1]);
  const typed = rankCandidates([cand({ title: 'Soul', year: null })], { query: 'Soul', year: null, type: null });
  assert.equal(typed[0].score, 1);
});

test('year agreement: exact beats off-by-one beats missing beats far off', () => {
  const exact = cand({ title: 'Identity', year: 2003 });
  const offByOne = cand({ title: 'Identity', year: 2004 });
  const missing = cand({ title: 'Identity', year: null });
  const far = cand({ title: 'Identity', year: 1987 });
  const ranked = rankCandidates([far, missing, offByOne, exact], { query: 'Identity', year: 2003 });
  assert.deepEqual(ranked.map(r => r.tmdbId), [exact.tmdbId, offByOne.tmdbId, missing.tmdbId, far.tmdbId]);
  assert.ok(ranked[1].score >= 0.8 && ranked[1].score < 1);
});

test('generic one-word titles: ties are broken by popularity and are not confident without a year', () => {
  const quiet = cand({ title: 'Missing', year: 2023, popularity: 12 });
  const loud = cand({ title: 'Missing', year: 2008, popularity: 40 });
  const mid = cand({ title: 'Missing', year: 1982, popularity: 25 });
  const longer = cand({ title: 'Missing Link', year: 2019, popularity: 300 });
  const ranked = rankCandidates([quiet, longer, loud, mid], { query: 'Missing' });
  assert.deepEqual(ranked.map(r => r.tmdbId), [loud.tmdbId, mid.tmdbId, quiet.tmdbId, longer.tmdbId]);
  assert.equal(isConfident(ranked), false);

  const withYear = rankCandidates([quiet, longer, loud, mid], { query: 'Missing', year: 2023 });
  assert.equal(withYear[0].tmdbId, quiet.tmdbId);
  assert.equal(isConfident(withYear), true);
});

test('subtitles and punctuation: exact normalised titles match fully, a bare prefix does not', () => {
  const spider = cand({ title: 'Spider-Man: Across the Spider-Verse', year: 2023 });
  for (const query of ['Spider-Man: Across the Spider-Verse', 'spider man across the spider verse', 'Spiderman Across the Spiderverse']) {
    assert.equal(rankCandidates([spider], { query })[0].score, 1, query);
  }
  const odyssey = cand({ title: '2001: A Space Odyssey', year: 1968 });
  assert.equal(rankCandidates([odyssey], { query: '2001 A Space Odyssey' })[0].score, 1);

  const dune = cand({ title: 'Dune', year: 2021, popularity: 200 });
  const partTwo = cand({ title: 'Dune: Part Two', year: 2024, popularity: 100 });
  const ranked = rankCandidates([dune, partTwo], { query: 'Dune: Part Two' });
  assert.equal(ranked[0].tmdbId, partTwo.tmdbId);
  assert.ok(ranked[1].score < 0.8);
});

test('rankCandidates keeps candidate fields, does not mutate input, and scores stay within 0..1', () => {
  const input = [
    cand({ title: 'Heat', year: 1995, posterPath: '/h.jpg', overview: 'LA crime' }),
    cand({ mediaType: 'tv', title: 'Something Else Entirely', year: null }),
  ];
  const copy = structuredClone(input);
  const ranked = rankCandidates(input, { query: 'Heat', year: 1960, type: 'movie' });
  assert.deepEqual(input, copy);
  assert.deepEqual({ ...ranked[0], score: undefined }, { ...input[0], score: undefined });
  for (const r of ranked) assert.ok(r.score >= 0 && r.score <= 1, `score ${r.score}`);
  assert.ok(ranked[1].score < 0.2);
});

test('a leading article is ignored on either side, so the right title alone is confident', () => {
  const matrix = cand({ title: 'The Matrix', year: 1999 });
  const ranked = rankCandidates([matrix], { query: 'Matrix' });
  assert.ok(ranked[0].score >= 0.9, `score ${ranked[0].score}`);
  assert.equal(isConfident(ranked), true);

  const knight = cand({ title: 'The Dark Knight', year: 2008 });
  assert.ok(rankCandidates([knight], { query: 'Dark Knight' })[0].score >= 0.9);
  assert.equal(isConfident(rankCandidates([knight], { query: 'Dark Knight' })), true);

  // the other way round, and with "a" / "an"
  assert.ok(rankCandidates([cand({ title: 'Arrival' })], { query: 'The Arrival' })[0].score >= 0.9);
  assert.ok(rankCandidates([cand({ title: 'A Quiet Place' })], { query: 'Quiet Place' })[0].score >= 0.9);
  assert.ok(rankCandidates([cand({ title: 'An American Tail' })], { query: 'american tail' })[0].score >= 0.9);
  // also through originalTitle
  assert.ok(rankCandidates([cand({ title: 'Matryca', originalTitle: 'The Matrix' })], { query: 'Matrix' })[0].score >= 0.9);
});

test('an article-only difference still ranks below an exact match', () => {
  const ranked = rankCandidates(
    [cand({ title: 'The Arrival', year: 1996, popularity: 99 }), cand({ title: 'Arrival', year: 2016 })],
    { query: 'Arrival' },
  );
  assert.equal(ranked[0].title, 'Arrival');
  assert.equal(ranked[0].score, 1);
  assert.ok(ranked[1].score < 1);
});

test('an article alone is not stripped to nothing, and articles inside a title stay', () => {
  assert.equal(rankCandidates([cand({ title: 'A' })], { query: 'A' })[0].score, 1);
  assert.equal(rankCandidates([cand({ title: 'The' })], { query: 'The' })[0].score, 1);
  assert.ok(rankCandidates([cand({ title: 'Matrix' })], { query: 'The' })[0].score < 0.5);
  assert.ok(rankCandidates([cand({ title: 'The' })], { query: 'Them' })[0].score < 0.5);
  // "Theory" and "Another" only start with the letters of an article
  assert.ok(rankCandidates([cand({ title: 'Theory' })], { query: 'ory' })[0].score < 0.5);
  assert.ok(rankCandidates([cand({ title: 'Another Earth' })], { query: 'other Earth' })[0].score < 0.8);
  // an article in the middle of a title is not touched
  assert.ok(rankCandidates([cand({ title: 'Dune: The Sequel' })], { query: 'Dune Sequel' })[0].score < 0.8);
});
