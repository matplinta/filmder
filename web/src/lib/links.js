// Links out of Filmder: TMDB poster and portrait images, Radarr and Sonarr searches, TMDB, IMDb
// and Rotten Tomatoes pages.

const IMAGE_BASE = 'https://image.tmdb.org/t/p/';

/**
 * A TMDB poster image URL, or null when the title has no poster.
 * @param {string|null} path  e.g. "/abc.jpg"
 * @param {'w92'|'w185'|'w500'|string} [size]
 * @returns {string|null}
 */
export function posterUrl(path, size = 'w500') {
  return path ? `${IMAGE_BASE}${size}${path}` : null;
}

/**
 * A TMDB portrait (a cast member's profile image) URL, or null when there is no photo.
 * @param {string|null|undefined} path  e.g. "/abc.jpg"
 * @param {'w45'|'w185'|string} [size]
 * @returns {string|null}
 */
export function profileUrl(path, size = 'w185') {
  return path ? `${IMAGE_BASE}${size}${path}` : null;
}

/**
 * `<base>/add/new?term=…` with the id term, or the encoded title when there is no id. Null when
 * the base is not an http(s) address: without a scheme (`192.168.1.20:7878`) the link would be
 * relative and open Filmder itself.
 */
function addNewLink(base, idTerm, title) {
  const root = String(base ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]/i.test(root)) return null;
  return `${root}/add/new?term=${idTerm ?? encodeURIComponent(title)}`;
}

/**
 * Radarr's "add new" search for a film; null when Radarr is not set up or the title is a series.
 * @param {string|null|undefined} base  RADARR_URL
 * @param {{ mediaType: string, tmdbId?: number|null, title: string }} item
 * @returns {string|null}
 */
export function radarrLink(base, item) {
  if (!base || item.mediaType !== 'movie') return null;
  return addNewLink(base, item.tmdbId ? `tmdb:${item.tmdbId}` : null, item.title);
}

/**
 * Sonarr's "add new" search for a series; null when Sonarr is not set up or the title is a film.
 * @param {string|null|undefined} base  SONARR_URL
 * @param {{ mediaType: string, tvdbId?: number|null, title: string }} item
 * @returns {string|null}
 */
export function sonarrLink(base, item) {
  if (!base || item.mediaType !== 'tv') return null;
  return addNewLink(base, item.tvdbId ? `tvdb:${item.tvdbId}` : null, item.title);
}

/**
 * The title's TMDB page, or null for an unmatched entry.
 * @param {{ mediaType: 'movie'|'tv', tmdbId: number|null }} item
 * @returns {string|null}
 */
export function tmdbLink(item) {
  return item.tmdbId ? `https://www.themoviedb.org/${item.mediaType}/${item.tmdbId}` : null;
}

/**
 * The title's IMDb page, or null when its IMDb id is unknown.
 * @param {{ imdbId?: string|null }} item
 * @returns {string|null}
 */
export function imdbLink(item) {
  return item.imdbId ? `https://www.imdb.com/title/${encodeURIComponent(item.imdbId)}/` : null;
}

const RT_HOSTS = new Set(['www.rottentomatoes.com', 'rottentomatoes.com']);
const MAX_RT_URL = 300;

/** A Rotten Tomatoes page address as the server keeps it (server/items.js cleanRtUrl), or null. */
function checkedRtUrl(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (text === '' || text.length > MAX_RT_URL) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const ok = url.protocol === 'https:' && RT_HOSTS.has(url.hostname) && url.port === ''
    && url.username === '' && url.password === '' && url.href.length <= MAX_RT_URL;
  return ok ? url.href : null;
}

/**
 * The title's Rotten Tomatoes page when the server knows it (`rtUrl`, checked again here: a stored
 * string reaches an href only as an https address on rottentomatoes.com), otherwise a Rotten
 * Tomatoes search for the title; null without title text. The search uses `title`, which for a
 * TMDB match is TMDB's English title, the one an English-language site lists (the original title
 * may be in another script, e.g. Japanese).
 * @param {{ title?: string|null, rtUrl?: string|null }} item
 * @returns {string|null}
 */
export function rtLink(item) {
  const page = checkedRtUrl(item.rtUrl);
  if (page) return page;
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  return title ? `https://www.rottentomatoes.com/search?search=${encodeURIComponent(title)}` : null;
}

/**
 * "Find in Radarr" for a film or "Find in Sonarr" for a series: the link and the dictionary key of
 * its label, or null when that app is not set up (or its address is not usable).
 * @param {{ radarrUrl?: string|null, sonarrUrl?: string|null }|null|undefined} config  /api/config
 * @param {{ mediaType: string, tmdbId?: number|null, tvdbId?: number|null, title: string }} item
 * @returns {{ href: string, label: 'common.findInRadarr'|'common.findInSonarr' }|null}
 */
export function arrLink(config, item) {
  const radarr = radarrLink(config?.radarrUrl, item);
  if (radarr) return { href: radarr, label: 'common.findInRadarr' };
  const sonarr = sonarrLink(config?.sonarrUrl, item);
  return sonarr ? { href: sonarr, label: 'common.findInSonarr' } : null;
}
