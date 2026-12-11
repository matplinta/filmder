import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatRuntime, overviewFor, cardSummary, factsLine, initials, personInitials, formatBuild, overviewLang, cardSummaryLang, titleLang } from '../src/lib/format.js';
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
  const film = { title: 'Anatomy of a Fall', mediaType: 'movie', runtimeMin: 151, seasons: null, rating: 7.6 };
  assert.deepEqual(factsLine(film, 'en', tEn), ['Film', '2h 31m', '★ 7.6']);
  assert.deepEqual(factsLine(film, 'pl', tPl), ['Film', '2h 31m', '★ 7,6']);

  const series = { title: 'Severance', mediaType: 'tv', runtimeMin: null, seasons: 2, rating: 8.4 };
  assert.deepEqual(factsLine(series, 'en', tEn), ['Series', '2 seasons', '★ 8.4']);
  assert.deepEqual(factsLine(series, 'pl', tPl), ['Serial', '2 sezony', '★ 8,4']);
  assert.deepEqual(factsLine({ ...series, seasons: 1 }, 'pl', tPl), ['Serial', '1 sezon', '★ 8,4']);
  assert.deepEqual(factsLine({ ...series, seasons: 5 }, 'pl', tPl), ['Serial', '5 sezonów', '★ 8,4']);
  assert.deepEqual(factsLine({ ...film, rating: 8 }, 'en', tEn), ['Film', '2h 31m', '★ 8.0']);

  // Only title + mediaType, as for an unmatched entry.
  for (const [lang, t] of [['en', tEn], ['pl', tPl]]) {
    for (const mediaType of ['movie', 'tv']) {
      const parts = factsLine({ title: 'Something', mediaType }, lang, t);
      assert.equal(parts.length, 1);
      assert.doesNotMatch(parts.join(' · '), /null|NaN|undefined/);
    }
  }
  // Zero or broken values are absent, not printed.
  const sparse = { title: 'X', mediaType: 'movie', runtimeMin: 0, seasons: null, rating: 0 };
  assert.deepEqual(factsLine(sparse, 'en', tEn), ['Film']);
  const broken = { title: 'X', mediaType: 'tv', runtimeMin: null, seasons: Number.NaN, rating: null };
  assert.deepEqual(factsLine(broken, 'en', tEn), ['Series']);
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
