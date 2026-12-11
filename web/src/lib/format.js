// Text shown on cards and sheets. Missing data gives null or is left out, never "null"/"NaN".

/** @typedef {import('../../../server/items.js').Item} Item */

/** The text if it has any non-blank content, otherwise null. */
const present = (text) => (typeof text === 'string' && text.trim() !== '' ? text : null);

/**
 * Running time: 151 → "2h 31m", 120 → "2h", 45 → "45m"; null for no value or 0.
 * @param {number|null|undefined} min
 * @returns {string|null}
 */
export function formatRuntime(min) {
  if (!Number.isFinite(min) || min <= 0) return null;
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * The TMDB overview in the interface language, falling back to the other one.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {string|null}
 */
export function overviewFor(item, lang) {
  const pl = present(item.overviewPl);
  const en = present(item.overviewEn);
  return lang === 'pl' ? (pl ?? en) : (en ?? pl);
}

/**
 * The language of the overview overviewFor() shows, when it is not the interface language (the
 * other one was missing), for a `lang` attribute; null otherwise.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {'pl'|'en'|null}
 */
export function overviewLang(item, lang) {
  const other = lang === 'pl' ? 'en' : 'pl';
  const own = present(lang === 'pl' ? item.overviewPl : item.overviewEn);
  const fallback = present(other === 'pl' ? item.overviewPl : item.overviewEn);
  return !own && fallback ? other : null;
}

/**
 * The language of cardSummary()'s text when it is known to differ from the interface: a fallback
 * overview is marked; the owner's premise could be either language, so nothing is claimed for it.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {'pl'|'en'|null}
 */
export function cardSummaryLang(item, lang) {
  return overviewFor(item, lang) ? overviewLang(item, lang) : null;
}

/**
 * 'en' for a TMDB title shown in the Polish interface (TMDB titles are stored in English); null
 * otherwise (a title typed by hand could be in either language).
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {'en'|null}
 */
export function titleLang(item, lang) {
  return lang === 'pl' && item.tmdbId ? 'en' : null;
}

/**
 * The paragraph on the Browse card: the TMDB overview (as overviewFor() picks it), or the owner's
 * one-liner only when there is no overview in either language; null when neither exists.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {string|null}
 */
export function cardSummary(item, lang) {
  return overviewFor(item, lang) ?? present(item.premise);
}

/**
 * The facts under a title, only those that exist: type, and runtime (films) or seasons (series).
 * e.g. ['Film', '2h 31m'] — join them with " · ". The ratings are drawn apart from these
 * (ratingsRow()).
 * @param {Partial<Item>} item
 * @param {(key: string, params?: object) => string} t
 * @returns {string[]}
 */
export function factsLine(item, t) {
  const parts = [];
  if (item.mediaType === 'movie' || item.mediaType === 'tv') parts.push(t(`type.${item.mediaType}`));
  if (item.mediaType === 'movie') {
    const runtime = formatRuntime(item.runtimeMin);
    if (runtime) parts.push(runtime);
  } else if (item.mediaType === 'tv' && Number.isInteger(item.seasons) && item.seasons > 0) {
    parts.push(t('facts.seasons', { n: item.seasons }));
  }
  return parts;
}

/** A score out of 10 (IMDb, TMDB) when it is a number above 0 and at most 10; null otherwise. */
const outOfTen = (value) => (Number.isFinite(value) && value > 0 && value <= 10 ? value : null);

/** A Rotten Tomatoes score (0–100, whole) when it is a number in range; null otherwise. */
const percent = (value) => (Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null);

/**
 * A score out of 10 as shown: always one decimal, a decimal comma in Polish. 8 → "8.0" / "8,0".
 * @param {number} value
 * @param {'pl'|'en'} lang
 * @returns {string}
 */
export function formatRating(value, lang) {
  const text = value.toFixed(1);
  return lang === 'pl' ? text.replace('.', ',') : text;
}

/**
 * Per rating source, the dictionary key of what a screen reader says for it ("IMDb rating {n} out
 * of 10"), with ratingsRow()'s `value` as {n}. Shared by the Browse card and the detail sheet.
 */
export const RATING_LABELS = Object.freeze({
  imdb: 'ratings.imdb',
  rt: 'ratings.rt',
  tmdb: 'ratings.tmdb',
});

/**
 * A title's ratings, only those that exist, in this order: IMDb, Rotten Tomatoes, TMDB (the
 * Browse card draws each as an icon and the score, the detail sheet as a name and the score).
 * `text` is what is shown ("8.7", "83%"), `value` the number for the accessible
 * name ("8.7", "83"); both with a decimal comma in Polish.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {{ source: 'imdb'|'rt'|'tmdb', text: string, value: string }[]}
 */
export function ratingsRow(item, lang) {
  const row = [];
  const imdb = outOfTen(item.imdbRating);
  if (imdb !== null) row.push({ source: 'imdb', text: formatRating(imdb, lang), value: formatRating(imdb, lang) });
  const rt = percent(item.rtScore);
  if (rt !== null) row.push({ source: 'rt', text: `${rt}%`, value: String(rt) });
  const tmdb = outOfTen(item.rating);
  if (tmdb !== null) row.push({ source: 'tmdb', text: formatRating(tmdb, lang), value: formatRating(tmdb, lang) });
  return row;
}

/**
 * One or two letters for a poster placeholder: the first letters of the first and last words,
 * ignoring a leading article ("The Matrix" → "M", "Anatomy of a Fall" → "AF").
 * @param {string|null|undefined} title
 * @returns {string}
 */
export function initials(title) {
  const words = String(title ?? '')
    .replace(/^\s*(?:the|an|a)\s+/i, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words.at(-1)[0] : '';
  return (first + last).toLocaleUpperCase();
}

/** The first letter or digit of a word, or '' when it has none. */
const firstAlnum = (word) => [...word].find((ch) => /[\p{L}\p{N}]/u.test(ch)) ?? '';

/**
 * One or two letters for a person without a photo: the first letters of the first and last parts
 * of the name, nothing dropped at the start ("A Martinez" → "AM"), a trailing Jr./Sr./II/III
 * ignored ("Robert Downey Jr." → "RD"); one letter for a single name, '' for none.
 * @param {string|null|undefined} name
 * @returns {string}
 */
export function personInitials(name) {
  const parts = String(name ?? '')
    .split(/\s+/u)
    .filter((part) => firstAlnum(part) !== '');
  if (parts.length > 1 && /^(?:jr|sr|ii|iii|iv)\.?,?$/i.test(parts.at(-1))) parts.pop();
  if (parts.length === 0) return '';
  const first = firstAlnum(parts[0]);
  const last = parts.length > 1 ? firstAlnum(parts.at(-1)) : '';
  return (first + last).toLocaleUpperCase();
}

/**
 * The build stamp for the About section: "a1b2c3d · 11 Dec 2026, 03:40" (the date in the
 * interface language), either part left out when unknown; null without a stamp (development).
 * @param {{ commit: string|null, builtAt: string|null }|null|undefined} build  /api/config's `build`
 * @param {'pl'|'en'} lang
 * @param {string} [timeZone]  default: the device's
 * @returns {string|null}
 */
export function formatBuild(build, lang, timeZone) {
  if (!build) return null;
  const parts = [];
  if (present(build.commit)) parts.push(build.commit.trim());
  const at = typeof build.builtAt === 'string' ? new Date(build.builtAt) : null;
  if (at && !Number.isNaN(at.getTime())) {
    const date = new Intl.DateTimeFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone,
    }).format(at);
    parts.push(date);
  }
  return parts.length ? parts.join(' · ') : null;
}
