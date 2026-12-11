/**
 * @typedef {Object} Item
 * @property {number} id
 * @property {number|null} tmdbId          null for an unmatched entry
 * @property {'movie'|'tv'} mediaType      always set, also for unmatched entries
 * @property {string|null} imdbId
 * @property {number|null} tvdbId          series only
 * @property {string} title
 * @property {string|null} originalTitle
 * @property {number|null} year
 * @property {string|null} overviewEn
 * @property {string|null} overviewPl
 * @property {string|null} posterPath      e.g. "/abc.jpg"
 * @property {number[]} genres             TMDB genre ids
 * @property {number|null} runtimeMin      films
 * @property {number|null} seasons         series
 * @property {number|null} rating          TMDB vote average, one decimal
 * @property {number|null} imdbRating      IMDb rating 0–10, one decimal (from OMDb)
 * @property {number|null} rtScore         Rotten Tomatoes critics score, whole number 0–100 (from OMDb)
 * @property {string|null} rtUrl           Rotten Tomatoes page address (from OMDb's tomatoURL): https on
 *                                         www.rottentomatoes.com or rottentomatoes.com only
 * @property {string|null} ratingsAt       ISO timestamp of the last answered OMDb lookup; null = never asked.
 *                                         All four are null for a title without an imdbId.
 * @property {string[]} directors          directors (films) or creators (series)
 * @property {string[]} cast               at most 6 names; exactly castInfo's names when it has entries
 * @property {CastMember[]|null} castInfo  null = not fetched yet (or no TMDB match); [] = nothing to show
 * @property {string|null} premise         owner's one-liner
 * @property {string|null} note
 * @property {string[]} tags
 * @property {string|null} watchedAt       ISO timestamp; null = to watch
 * @property {string} addedAt              ISO timestamp
 * @property {string} updatedAt            ISO timestamp
 *
 * @typedef {Object} CastMember            from TMDB's credits, in billing order
 * @property {string} name
 * @property {string|null} character
 * @property {string|null} photoPath       TMDB profile path, e.g. "/abc.jpg"
 */

export const MEDIA_TYPES = ['movie', 'tv'];
export const EXPORT_APP = 'filmder';
export const EXPORT_FORMAT = 1;
export const MAX_NOTE = 2000;
export const MAX_PREMISE = 500;
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;
const MAX_CAST = 6;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** Trimmed text cut at `max`; empty or non-string → null. */
export function cleanText(input, max = 500) {
  if (typeof input !== 'string') return null;
  const text = input.trim().slice(0, max).trim();
  return text === '' ? null : text;
}

/** Trimmed, non-empty, case-insensitively unique tags (first spelling wins), capped. */
export function normalizeTags(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const tags = [];
  for (const raw of input) {
    const tag = cleanText(raw, MAX_TAG_LENGTH);
    if (tag === null) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === MAX_TAGS) break;
  }
  return tags;
}

function toNumber(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (typeof input === 'string' && input.trim() !== '') {
    const n = Number(input);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Allowed range of every whole-number field. Anything outside becomes empty: node:sqlite
 * cannot read back an integer beyond 2^53, and one such row would make the whole list unreadable.
 */
export const INT_RANGES = {
  year: [1800, 2200],
  runtimeMin: [1, 100_000],
  seasons: [1, 1000],
  tmdbId: [1, 2_147_483_647],
  tvdbId: [1, 2_147_483_647],
  genre: [1, 2_147_483_647],
  rtScore: [0, 100],
};

/** A whole number within `[min, max]` (also from a numeric string), otherwise null. */
function toInt(input, [min, max]) {
  const n = toNumber(input);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** True for a whole number within the allowed range of `field` (no strings). */
export function isIntInRange(value, field) {
  const [min, max] = INT_RANGES[field];
  return Number.isInteger(value) && value >= min && value <= max;
}

function toRating(input) {
  const n = toNumber(input);
  return n === null || n < 0 || n > 10 ? null : Math.round(n * 10) / 10;
}

function toTimestamp(input) {
  if (typeof input !== 'string' || input.trim() === '') return null;
  const ms = Date.parse(input);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** The longest Rotten Tomatoes page address kept (real ones are well under 100 characters). */
export const MAX_RT_URL = 300;
const RT_HOSTS = new Set(['www.rottentomatoes.com', 'rottentomatoes.com']);

/**
 * A Rotten Tomatoes page address (OMDb's `tomatoURL`) as a normalised `https:` URL, or null.
 * It must be an `http:` or `https:` address (older OMDb data may carry http) on exactly
 * www.rottentomatoes.com or rottentomatoes.com, without user name, password or a port other than
 * the scheme's default, at most MAX_RT_URL characters as given and as returned; http is upgraded
 * to https, so only https is ever stored. Anything else ("N/A", another host, javascript:, not
 * text) is null, so neither OMDb nor an imported backup can plant an arbitrary link.
 * @returns {string|null}
 */
export function cleanRtUrl(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (text === '' || text.length > MAX_RT_URL || !URL.canParse(text)) return null;
  const url = new URL(text);
  const ok = (url.protocol === 'https:' || url.protocol === 'http:') && RT_HOSTS.has(url.hostname)
    && url.port === '' && url.username === '' && url.password === '';
  if (!ok) return null;
  url.protocol = 'https:';
  return url.protocol === 'https:' && url.href.length <= MAX_RT_URL ? url.href : null;
}

/**
 * The OMDb ratings of a title, cleaned: `imdbRating` 0–10 with one decimal, `rtScore` a whole
 * number 0–100, `rtUrl` a Rotten Tomatoes page address (see cleanRtUrl), `ratingsAt` a timestamp
 * no later than `now` (a later one, from a hand-edited backup or a clock that was ahead, would
 * hold off refreshes until then); anything else is null, and all four are null when `imdbId` is
 * (a title without an IMDb id never has them).
 * Without an `rtUrl` key (undefined: a backup or a client from before 0.4.0, when OMDb was not
 * asked for the address) `ratingsAt` is null, so the ratings pass asks again; the scores stay.
 * An explicit null means "asked, no address" and keeps `ratingsAt`; callers storing a fresh
 * answer pass `rtUrl ?? null`.
 * @param {{ now?: number }} [options] the clock, in ms (the real one by default)
 * @returns {{ imdbRating: number|null, rtScore: number|null, rtUrl: string|null, ratingsAt: string|null }}
 */
export function cleanRatings({ imdbId, imdbRating, rtScore, rtUrl, ratingsAt }, { now = Date.now() } = {}) {
  if (cleanText(imdbId, 20) === null) return { imdbRating: null, rtScore: null, rtUrl: null, ratingsAt: null };
  const at = toTimestamp(ratingsAt);
  return {
    imdbRating: toRating(imdbRating),
    rtScore: toInt(rtScore, INT_RANGES.rtScore),
    rtUrl: cleanRtUrl(rtUrl),
    ratingsAt: rtUrl === undefined ? null : (at !== null && Date.parse(at) > now ? new Date(now).toISOString() : at),
  };
}

function toIntList(input) {
  return Array.isArray(input) ? input.map((v) => toInt(v, INT_RANGES.genre)).filter((n) => n !== null) : [];
}

function toTextList(input, maxItems = Infinity) {
  if (!Array.isArray(input)) return [];
  return input.map((v) => cleanText(v, 200)).filter((v) => v !== null).slice(0, maxItems);
}

/** A TMDB image path such as "/abc.jpg" (one leading slash, nothing else that could leave it), or null. */
function toImagePath(input) {
  const path = cleanText(input, Infinity);
  const ok = path !== null && path.length <= 200 && /^\/[^/\s]+$/.test(path) && !path.includes('..');
  return ok ? path : null;
}

/**
 * The cast with roles and photos: null unless `input` is a list; otherwise at most 6 entries
 * `{ name, character, photoPath }`, entries without a name dropped, the first of a name kept.
 * @returns {CastMember[]|null}
 */
export function cleanCastInfo(input) {
  if (!Array.isArray(input)) return null;
  const seen = new Set();
  const members = [];
  for (const raw of input) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const name = cleanText(raw.name, 200);
    if (name === null || seen.has(name)) continue;
    seen.add(name);
    members.push({ name, character: cleanText(raw.character, 200), photoPath: toImagePath(raw.photoPath) });
    if (members.length === MAX_CAST) break;
  }
  return members;
}

/**
 * Checks and coerces a raw row (restore, import, seed) into an Item without id.
 * Throws ValidationError when title or mediaType is missing or wrong.
 * @returns {Omit<Item,'id'>}
 */
export function validateItem(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new ValidationError('Item must be an object');
  }
  const title = cleanText(obj.title);
  if (title === null) throw new ValidationError('Item needs a title');
  if (!MEDIA_TYPES.includes(obj.mediaType)) {
    throw new ValidationError(`Item "${title}" needs mediaType "movie" or "tv"`);
  }
  const now = new Date().toISOString();
  const castInfo = cleanCastInfo(obj.castInfo);
  return {
    tmdbId: toInt(obj.tmdbId, INT_RANGES.tmdbId),
    mediaType: obj.mediaType,
    imdbId: cleanText(obj.imdbId, 20),
    tvdbId: toInt(obj.tvdbId, INT_RANGES.tvdbId),
    title,
    originalTitle: cleanText(obj.originalTitle),
    year: toInt(obj.year, INT_RANGES.year),
    overviewEn: cleanText(obj.overviewEn, 5000),
    overviewPl: cleanText(obj.overviewPl, 5000),
    posterPath: cleanText(obj.posterPath, 200),
    genres: toIntList(obj.genres),
    runtimeMin: toInt(obj.runtimeMin, INT_RANGES.runtimeMin),
    seasons: toInt(obj.seasons, INT_RANGES.seasons),
    rating: toRating(obj.rating),
    ...cleanRatings(obj),
    directors: toTextList(obj.directors),
    // With roles known, the names are taken from them, so the two can never disagree.
    cast: castInfo?.length ? castInfo.map((m) => m.name) : toTextList(obj.cast, MAX_CAST),
    castInfo,
    premise: cleanText(obj.premise, MAX_PREMISE),
    note: cleanText(obj.note, MAX_NOTE),
    tags: normalizeTags(obj.tags),
    watchedAt: toTimestamp(obj.watchedAt),
    addedAt: toTimestamp(obj.addedAt) ?? now,
    updatedAt: toTimestamp(obj.updatedAt) ?? now,
  };
}

/**
 * Checks a whole export file (import, seed) before anything is stored:
 * the envelope, every row, and that no TMDB title appears twice.
 * Throws ValidationError naming the first problem.
 * @returns {Omit<Item,'id'>[]}
 */
export function validateExport(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data) || data.app !== EXPORT_APP) {
    throw new ValidationError('This is not a Filmder export file');
  }
  if (data.format !== EXPORT_FORMAT) {
    throw new ValidationError(`Unsupported export format ${JSON.stringify(data.format)} (expected ${EXPORT_FORMAT})`);
  }
  if (!Array.isArray(data.items)) throw new ValidationError('The export file has no list of items');

  const seen = new Set();
  return data.items.map((row, i) => {
    let item;
    try {
      item = validateItem(row);
    } catch (err) {
      if (err instanceof ValidationError) throw new ValidationError(`Row ${i + 1}: ${err.message}`);
      throw err;
    }
    if (item.tmdbId !== null) {
      const key = `${item.mediaType}:${item.tmdbId}`;
      if (seen.has(key)) throw new ValidationError(`Row ${i + 1}: "${item.title}" appears more than once`);
      seen.add(key);
    }
    return item;
  });
}
