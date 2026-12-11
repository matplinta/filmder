// Bits of a title's information as the detail sheet shows them. Plain JS (node --test).
import { genreName } from './genres.js';

/** @typedef {import('../../../server/items.js').Item} Item */

/**
 * The text without surrounding spaces, or null when it is not a string or is blank.
 * @param {unknown} v
 * @returns {string|null}
 */
export const trimmedText = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const text = trimmedText;

/** The most actors the detail sheet shows. */
const MAX_CAST = 6;

/**
 * The actors for the detail sheet's Cast section, in billing order, at most six: from castInfo
 * (name, character and portrait) when it has usable entries, otherwise from the plain cast names
 * (castInfo is null for a title not filled in yet, and missing from an older server's answer).
 * Entries without a name are dropped; a blank character or photo path becomes null.
 * @param {Partial<Item>|null|undefined} item
 * @returns {{ name: string, character: string|null, photoPath: string|null }[]}
 */
export function castMembers(item) {
  const info = Array.isArray(item?.castInfo)
    ? item.castInfo
        .filter((entry) => entry && typeof entry === 'object' && text(entry.name))
        .map((entry) => ({ name: text(entry.name), character: text(entry.character), photoPath: text(entry.photoPath) }))
    : [];
  const members = info.length > 0
    ? info
    : (Array.isArray(item?.cast) ? item.cast : [])
        .map(text)
        .filter((name) => name !== null)
        .map((name) => ({ name, character: null, photoPath: null }));
  return members.slice(0, MAX_CAST);
}

/**
 * The original title when it differs from the title (ignoring case and surrounding spaces).
 * @param {Partial<Item>} item
 * @returns {string|null}
 */
export function originalTitleOf(item) {
  const original = text(item.originalTitle);
  if (!original) return null;
  const title = text(item.title) ?? '';
  return original.toLocaleLowerCase() === title.toLocaleLowerCase() ? null : original;
}

/**
 * Genre names in the interface language; ids not in the table are left out.
 * @param {number[]|null|undefined} ids
 * @param {'pl'|'en'} lang
 * @returns {string[]}
 */
export function genreNames(ids, lang) {
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => genreName(id, lang)).filter((name) => name !== null);
}

/**
 * The dictionary key for the heading over the directors (films) or creators (series), singular
 * or plural; null when there is nobody to show.
 * @param {Partial<Item>} item
 * @returns {string|null}
 */
export function peopleKey(item) {
  const count = Array.isArray(item.directors) ? item.directors.length : 0;
  if (count === 0) return null;
  const role = item.mediaType === 'tv' ? 'creator' : 'director';
  return `detail.${role}${count > 1 ? 's' : ''}`;
}

/**
 * The year, when it is a plausible whole number.
 * @param {Partial<Item>} item
 * @returns {number|null}
 */
export function yearOf(item) {
  return Number.isInteger(item.year) && item.year > 0 ? item.year : null;
}

/**
 * The day the title was marked watched, as a short date in the interface language
 * ("3 Dec 2026" / "3 gru 2026", day first in both); null when it is not watched or the
 * timestamp is unreadable.
 * @param {Partial<Item>} item
 * @param {'pl'|'en'} lang
 * @returns {string|null}
 */
export function watchedDate(item, lang) {
  if (typeof item.watchedAt !== 'string') return null;
  const date = new Date(item.watchedAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(lang === 'pl' ? 'pl-PL' : 'en-GB', { dateStyle: 'medium' }).format(date);
}
