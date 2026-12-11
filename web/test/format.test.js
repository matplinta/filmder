import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatRuntime, overviewFor, cardSummary, factsLine, formatRating, cardRating, ratingsRow, initials, personInitials, formatBuild, overviewLang, cardSummaryLang, titleLang } from '../src/lib/format.js';
import { translate } from '../src/lib/i18n.js';

const tEn = (key, params) => translate('en', key, params);
const tPl = (key, params) => translate('pl', key, params);

test('formatRuntime', () => {
  assert.equal(formatRuntime(151), '2h 31m');
  assert.equal(formatRuntime(45), '45m');
  assert.equal(formatRuntime(120), '2h');
  assert.equal(formatRuntime(60), '1h');
  assert.equal(formatRuntime(1), '1m');
  assert.equal(formatRuntime(null), null);
  assert.equal(formatRuntime(undefined), null);
  assert.equal(formatRuntime(0), null);
  assert.equal(formatRuntime(-5), null);
  assert.equal(formatRuntime(Number.NaN), null);
});

test('overviewFor falls back across languages and returns null when both are missing', () => {
  const both = { overviewEn: 'English text', overviewPl: 'Polski tekst' };
  assert.equal(overviewFor(both, 'pl'), 'Polski tekst');
  assert.equal(overviewFor(both, 'en'), 'English text');
  assert.equal(overviewFor({ overviewEn: 'English text', overviewPl: null }, 'pl'), 'English text');
  assert.equal(overviewFor({ overviewEn: null, overviewPl: 'Polski tekst' }, 'en'), 'Polski tekst');
  // An empty or blank translation counts as missing.
  assert.equal(overviewFor({ overviewEn: 'English text', overviewPl: '' }, 'pl'), 'English text');
  assert.equal(overviewFor({ overviewEn: 'English text', overviewPl: '   ' }, 'pl'), 'English text');
  assert.equal(overviewFor({ overviewEn: null, overviewPl: null }, 'pl'), null);
  assert.equal(overviewFor({ overviewEn: null, overviewPl: null }, 'en'), null);
  assert.equal(overviewFor({}, 'en'), null);
});

test('cardSummary / cardSummaryLang: the TMDB overview, the owner premise only without one', () => {
  const item = { premise: 'Owner one-liner', overviewEn: 'English text', overviewPl: 'Polski tekst' };
  // The overview wins over the premise, in the interface language.
  assert.equal(cardSummary(item, 'en'), 'English text');
  assert.equal(cardSummaryLang(item, 'en'), null);
  assert.equal(cardSummary(item, 'pl'), 'Polski tekst');
  assert.equal(cardSummaryLang(item, 'pl'), null);
  // Only the other language's overview: that one, marked with its language.
  const enOnly = { ...item, overviewPl: null };
  assert.equal(cardSummary(enOnly, 'pl'), 'English text');
  assert.equal(cardSummaryLang(enOnly, 'pl'), 'en');
  const plOnly = { ...item, overviewEn: null };
  assert.equal(cardSummary(plOnly, 'en'), 'Polski tekst');
  assert.equal(cardSummaryLang(plOnly, 'en'), 'pl');
  // No overview: the owner's premise, whose language is not known.
  const noOverview = { ...item, overviewEn: null, overviewPl: null };
  assert.equal(cardSummary(noOverview, 'en'), 'Owner one-liner');
  assert.equal(cardSummaryLang(noOverview, 'en'), null);
  assert.equal(cardSummary(noOverview, 'pl'), 'Owner one-liner');
  assert.equal(cardSummaryLang(noOverview, 'pl'), null);
  // Blank overviews count as missing.
  const blank = { ...item, overviewEn: '   ', overviewPl: '' };
  assert.equal(cardSummary(blank, 'pl'), 'Owner one-liner');
  assert.equal(cardSummaryLang(blank, 'pl'), null);
  assert.equal(cardSummary({ ...item, overviewPl: ' ' }, 'pl'), 'English text');
  assert.equal(cardSummaryLang({ ...item, overviewPl: ' ' }, 'pl'), 'en');
  // Nothing at all.
  const nothing = { premise: '  ', overviewEn: null, overviewPl: null };
  assert.equal(cardSummary(nothing, 'en'), null);
  assert.equal(cardSummaryLang(nothing, 'en'), null);
  assert.equal(cardSummary({}, 'pl'), null);
  assert.equal(cardSummaryLang({}, 'pl'), null);
});

test('factsLine omits missing facts and never contains "null", "NaN" or "undefined"', () => {
  const film = { title: 'Anatomy of a Fall', mediaType: 'movie', runtimeMin: 151, seasons: null, rating: 7.6, imdbRating: 7.7 };
  // Type and runtime or seasons only: the ratings are drawn separately (cardRating, ratingsRow).
  assert.deepEqual(factsLine(film, tEn), ['Film', '2h 31m']);
  assert.deepEqual(factsLine(film, tPl), ['Film', '2h 31m']);

  const series = { title: 'Severance', mediaType: 'tv', runtimeMin: null, seasons: 2, rating: 8.4 };
  assert.deepEqual(factsLine(series, tEn), ['Series', '2 seasons']);
  assert.deepEqual(factsLine(series, tPl), ['Serial', '2 sezony']);
  assert.deepEqual(factsLine({ ...series, seasons: 1 }, tPl), ['Serial', '1 sezon']);
  assert.deepEqual(factsLine({ ...series, seasons: 5 }, tPl), ['Serial', '5 sezonów']);

  // Only title + mediaType, as for an unmatched entry.
  for (const t of [tEn, tPl]) {
    for (const mediaType of ['movie', 'tv']) {
      const parts = factsLine({ title: 'Something', mediaType }, t);
      assert.equal(parts.length, 1);
      assert.doesNotMatch(parts.join(' · '), /null|NaN|undefined|★/);
    }
  }
  // Zero or broken values are absent, not printed.
  const sparse = { title: 'X', mediaType: 'movie', runtimeMin: 0, seasons: null, rating: 0 };
  assert.deepEqual(factsLine(sparse, tEn), ['Film']);
  const broken = { title: 'X', mediaType: 'tv', runtimeMin: null, seasons: Number.NaN, rating: null };
  assert.deepEqual(factsLine(broken, tEn), ['Series']);
});

test('formatRating: one decimal, a decimal comma in Polish', () => {
  assert.equal(formatRating(7.6, 'en'), '7.6');
  assert.equal(formatRating(7.6, 'pl'), '7,6');
  assert.equal(formatRating(8, 'en'), '8.0');
  assert.equal(formatRating(8, 'pl'), '8,0');
  assert.equal(formatRating(10, 'en'), '10.0');
  assert.equal(formatRating(6.66, 'en'), '6.7');
});

test('cardRating: the IMDb rating, else TMDB\'s score, else null', () => {
  assert.equal(cardRating({ imdbRating: 8.7, rating: 8.2 }), 8.7);
  assert.equal(cardRating({ imdbRating: null, rating: 8.2 }), 8.2);
  assert.equal(cardRating({ rating: 8.2 }), 8.2); // an older server: no imdbRating at all
  assert.equal(cardRating({ imdbRating: 0, rating: 6.1 }), 6.1);
  assert.equal(cardRating({ imdbRating: '8.7', rating: 6.1 }), 6.1);
  assert.equal(cardRating({ imdbRating: Number.NaN, rating: 6.1 }), 6.1);
  assert.equal(cardRating({ imdbRating: 11, rating: 6.1 }), 6.1);
  assert.equal(cardRating({ imdbRating: 7.4 }), 7.4);
  assert.equal(cardRating({ imdbRating: null, rating: 0 }), null);
  assert.equal(cardRating({ imdbRating: -1, rating: null }), null);
  assert.equal(cardRating({}), null);
});

test('ratingsRow: IMDb, Rotten Tomatoes, TMDB, only those that exist', () => {
  const item = { imdbRating: 8.7, rtScore: 83, rating: 8.2 };
  assert.deepEqual(ratingsRow(item, 'en'), [
    { source: 'imdb', text: '8.7', value: '8.7' },
    { source: 'rt', text: '83%', value: '83' },
    { source: 'tmdb', text: '8.2', value: '8.2' },
  ]);
  assert.deepEqual(ratingsRow(item, 'pl'), [
    { source: 'imdb', text: '8,7', value: '8,7' },
    { source: 'rt', text: '83%', value: '83' },
    { source: 'tmdb', text: '8,2', value: '8,2' },
  ]);
  // Always one decimal on the 0–10 scores.
  assert.deepEqual(ratingsRow({ imdbRating: 8, rating: 7 }, 'en'), [
    { source: 'imdb', text: '8.0', value: '8.0' },
    { source: 'tmdb', text: '7.0', value: '7.0' },
  ]);
  // A series without a Rotten Tomatoes score; an older server without the new fields.
  assert.deepEqual(ratingsRow({ imdbRating: 9.1, rtScore: null, rating: 8.6 }, 'en').map((r) => r.source), ['imdb', 'tmdb']);
  assert.deepEqual(ratingsRow({ rating: 6.5 }, 'pl'), [{ source: 'tmdb', text: '6,5', value: '6,5' }]);
  assert.deepEqual(ratingsRow({ rtScore: 100 }, 'en'), [{ source: 'rt', text: '100%', value: '100' }]);
  // A genuine 0% is a score (rtScore is 0–100); a 0 on the 0–10 scales means no score.
  assert.deepEqual(ratingsRow({ imdbRating: 0, rtScore: 0, rating: 0 }, 'en'), [{ source: 'rt', text: '0%', value: '0' }]);
  // Wrong types and out-of-range values are dropped.
  assert.deepEqual(ratingsRow({ imdbRating: '8.7', rtScore: '83%', rating: 'N/A' }, 'en'), []);
  assert.deepEqual(ratingsRow({ imdbRating: 10.5, rtScore: 101, rating: -2 }, 'en'), []);
  assert.deepEqual(ratingsRow({ imdbRating: Number.NaN, rtScore: Infinity, rating: null }, 'en'), []);
  assert.deepEqual(ratingsRow({}, 'en'), []);
  for (const row of [ratingsRow(item, 'en'), ratingsRow(item, 'pl')]) {
    assert.doesNotMatch(JSON.stringify(row), /null|NaN|undefined/);
  }
});

test('initials for the poster placeholder', () => {
  assert.equal(initials('The Matrix'), 'M');
  assert.equal(initials('Anatomy of a Fall'), 'AF');
  assert.equal(initials('Léon: The Professional'), 'LP');
  assert.equal(initials('żywot Briana'), 'ŻB');
  assert.equal(initials('12 Angry Men'), '1M');
  assert.equal(initials('  '), '');
  assert.equal(initials(null), '');
});

test('personInitials: first and last name, no article dropped', () => {
  assert.equal(personInitials('A Martinez'), 'AM');
  assert.equal(personInitials('The Rock'), 'TR');
  assert.equal(personInitials('Sandra Hüller'), 'SH');
  assert.equal(personInitials('Samuel L. Jackson'), 'SJ');
  assert.equal(personInitials('Carrie-Anne Moss'), 'CM');
  assert.equal(personInitials("Lupita Nyong'o"), 'LN');
  assert.equal(personInitials('ólafur darri ólafsson'), 'ÓÓ');
  assert.equal(personInitials('Łukasz Żak'), 'ŁŻ');
  assert.equal(personInitials('Robert Downey Jr.'), 'RD');
  assert.equal(personInitials('Zendaya'), 'Z');
  assert.equal(personInitials('  Zendaya  '), 'Z');
  assert.equal(personInitials('"Weird Al" Yankovic'), 'WY');
  assert.equal(personInitials('  '), '');
  assert.equal(personInitials('—'), '');
  assert.equal(personInitials(null), '');
  assert.equal(personInitials(undefined), '');
  assert.equal(personInitials(42), '4');
});

test('formatBuild: commit and build time in the interface language; nothing without a stamp', () => {
  const build = { commit: 'a1b2c3d', builtAt: '2026-12-11T03:40:12.000Z' };
  assert.equal(formatBuild(build, 'en', 'UTC'), 'a1b2c3d · 11 Dec 2026, 03:40');
  assert.equal(formatBuild(build, 'pl', 'UTC'), 'a1b2c3d · 11 gru 2026, 03:40');
  assert.equal(formatBuild({ commit: null, builtAt: build.builtAt }, 'en', 'UTC'), '11 Dec 2026, 03:40');
  assert.equal(formatBuild({ commit: 'a1b2c3d', builtAt: 'not a date' }, 'en', 'UTC'), 'a1b2c3d');
  assert.equal(formatBuild({ commit: null, builtAt: null }, 'en'), null);
  assert.equal(formatBuild(null, 'en'), null);
  assert.equal(formatBuild(undefined, 'pl'), null);
});

test('overviewLang / titleLang: the language of text that differs from the interface', () => {
  const both = { overviewEn: 'A spy.', overviewPl: 'Szpieg.' };
  const enOnly = { overviewEn: 'A spy.', overviewPl: null };
  const plOnly = { overviewEn: ' ', overviewPl: 'Szpieg.' };
  assert.equal(overviewLang(both, 'pl'), null);
  assert.equal(overviewLang(enOnly, 'pl'), 'en');
  assert.equal(overviewLang(plOnly, 'en'), 'pl');
  assert.equal(overviewLang(both, 'en'), null);
  assert.equal(overviewLang({}, 'pl'), null);
  // TMDB titles are English; a title typed by hand could be anything.
  assert.equal(titleLang({ tmdbId: 603 }, 'pl'), 'en');
  assert.equal(titleLang({ tmdbId: 603 }, 'en'), null);
  assert.equal(titleLang({ tmdbId: null }, 'pl'), null);
});
