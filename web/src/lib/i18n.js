// Interface language: detection, lookup with {name} placeholders, and plural forms.
// Plain JS with no browser globals, so node --test can load it.
import en from './en.js';
import pl from './pl.js';

/** @typedef {'pl'|'en'} Lang */

const DICTIONARIES = { en, pl };

/**
 * The interface language for a browser's language list (`navigator.languages`):
 * Polish when the first preference is Polish, otherwise English.
 * @param {readonly string[]} languages
 * @returns {Lang}
 */
export function detectLang(languages) {
  const first = Array.isArray(languages) ? languages[0] : undefined;
  return typeof first === 'string' && first.toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

/**
 * The plural form for `n`.
 * Polish takes three forms `[one, few, many]`: 1 tytuł, 2–4 / 22–24 tytuły, 0 / 5–21 / 25… tytułów
 * (12–14 take "many"). English takes two, `[one, other]`.
 * @param {Lang} lang
 * @param {number} n
 * @param {readonly string[]} forms
 * @returns {string}
 */
export function plural(lang, n, forms) {
  const abs = Math.abs(n);
  let index;
  if (lang === 'pl') {
    const tens = abs % 100;
    const units = abs % 10;
    if (abs === 1) index = 0;
    else if (Number.isInteger(abs) && units >= 2 && units <= 4 && (tens < 12 || tens > 14)) index = 1;
    else index = 2;
  } else {
    index = abs === 1 ? 0 : 1;
  }
  return forms[Math.min(index, forms.length - 1)];
}

/**
 * The text for `key` in `lang`, with `{name}` placeholders filled from `params`.
 * A dictionary value with `|` holds plural forms (see `plural`), chosen by `params.n`.
 * A missing key returns the key; an unknown language falls back to English; a placeholder with
 * no value is left as written.
 * @param {string} lang
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @returns {string}
 */
export function translate(lang, key, params) {
  const dict = DICTIONARIES[lang] ?? en;
  let text = dict[key] ?? en[key];
  if (text === undefined) return key;
  if (text.includes('|')) {
    const n = Number(params?.n);
    text = plural(dict === pl ? 'pl' : 'en', Number.isFinite(n) ? n : 0, text.split('|'));
  }
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name) => (params[name] == null ? whole : String(params[name])));
}
