// "Where to watch" in the detail sheet: what the section shows for a lookup's state, and the
// region's name. Plain JS (node --test).
import { trimmedText } from './detail-info.js';

/** @typedef {{ name: string, logoPath: string|null }} Provider */
/**
 * @typedef {{ kind: 'loading' }
 *   | { kind: 'hidden' }
 *   | { kind: 'none' }
 *   | { kind: 'groups', link: string|null, stream: Provider[], rentBuy: Provider[] }} WatchSection
 */

const text = trimmedText;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The usable providers of the given groups, in order, each name once (ignoring case). */
function merged(...groups) {
  const seen = new Set();
  const out = [];
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const entry of group) {
      const name = isObject(entry) ? text(entry.name) : null;
      if (!name) continue;
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ name, logoPath: text(entry.logoPath) });
    }
  }
  return out;
}

/**
 * What the "where to watch" section shows.
 * - `loading`: the quiet placeholder, while the lookup runs
 * - `hidden`: no section (the lookup failed or answered something unexpected)
 * - `none`: the single "not available for streaming in <region>" line (TMDB has no entry for the
 *   region, or every group is empty)
 * - `groups`: "Stream", and "Rent or buy" (rent and buy merged, each service once), plus the
 *   JustWatch link when it is a web address
 * @param {{ status: 'loading' } | { status: 'failed' } | { status: 'done', providers: any } | null | undefined} state
 *   `providers` is the `providers` field of GET /api/items/:id/providers
 * @returns {WatchSection}
 */
export function watchSection(state) {
  if (state?.status === 'loading') return { kind: 'loading' };
  if (state?.status !== 'done') return { kind: 'hidden' };
  const { providers } = state;
  if (providers === null) return { kind: 'none' };
  if (!isObject(providers)) return { kind: 'hidden' };

  const stream = merged(providers.stream);
  const rentBuy = merged(providers.rent, providers.buy);
  if (stream.length === 0 && rentBuy.length === 0) return { kind: 'none' };
  const link = text(providers.link);
  return { kind: 'groups', link: link && /^https?:\/\//i.test(link) ? link : null, stream, rentBuy };
}

/**
 * A country's name in the interface language ("PL" → "Poland" / "Polska"); the code itself when
 * the browser cannot name it; null for no code.
 * @param {string|null|undefined} code  e.g. app.config.region
 * @param {'pl'|'en'} lang
 * @returns {string|null}
 */
export function regionName(code, lang) {
  if (typeof code !== 'string' || !/^[a-z]{2}$/i.test(code.trim())) return null;
  const region = code.trim().toUpperCase();
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(region) ?? region;
  } catch {
    return region;
  }
}
