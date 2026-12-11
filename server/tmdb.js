// TMDB client: search, title details and streaming providers.
// The API key is sent as the `api_key` query parameter and never appears in an error.
import { cleanCastInfo } from './items.js';

/**
 * @typedef {Object} Candidate
 * @property {number} tmdbId
 * @property {'movie'|'tv'} mediaType
 * @property {string} title
 * @property {string|null} originalTitle
 * @property {number|null} year
 * @property {string|null} posterPath
 * @property {string|null} overview
 * @property {number} popularity
 *
 * @typedef {{ name: string, logoPath: string|null }} Provider
 * @typedef {{ link: string|null, stream: Provider[], rent: Provider[], buy: Provider[] }} Providers
 */

const TIMEOUT_MS = 10_000;
const MAX_CANDIDATES = 10;
const MEDIA_TYPES = ['movie', 'tv'];
const SEARCH_TYPES = ['multi', 'movie', 'tv'];

export class TmdbError extends Error {
  /** @param {'not_configured'|'key_rejected'|'unavailable'|'not_found'} code */
  constructor(code, message) {
    super(message);
    this.name = 'TmdbError';
    this.code = code;
  }
}

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const positive = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const yearOf = (date) => {
  const m = typeof date === 'string' ? /^(\d{4})/.exec(date) : null;
  return m ? Number(m[1]) : null;
};
const names = (list) => [...new Set((Array.isArray(list) ? list : []).map((p) => text(p?.name)).filter(Boolean))];

function checkMediaType(mediaType) {
  if (!MEDIA_TYPES.includes(mediaType)) throw new TypeError(`mediaType must be 'movie' or 'tv'`);
}

function toCandidate(r, mediaType) {
  return {
    tmdbId: r.id,
    mediaType,
    title: text(mediaType === 'movie' ? r.title : r.name) ?? '',
    originalTitle: text(mediaType === 'movie' ? r.original_title : r.original_name),
    year: yearOf(mediaType === 'movie' ? r.release_date : r.first_air_date),
    posterPath: text(r.poster_path),
    overview: text(r.overview),
    popularity: typeof r.popularity === 'number' ? r.popularity : 0,
  };
}

function toMetadata(d, tmdbId, mediaType) {
  const movie = mediaType === 'movie';
  const pl = (d.translations?.translations ?? []).find((t) => t.iso_639_1 === 'pl' && text(t.data?.overview));
  const rating = positive(d.vote_average);
  // Billing order, first credit of a name, at most 6 (the same rule as a stored item). An answer
  // without a cast list gives null: unknown, which is not the same as an empty cast ([]).
  const castInfo = Array.isArray(d.credits?.cast)
    ? cleanCastInfo(d.credits.cast.map((c) => ({ name: c?.name, character: c?.character, photoPath: c?.profile_path })))
    : null;
  return {
    tmdbId: d.id ?? tmdbId,
    mediaType,
    imdbId: text(movie ? (d.imdb_id ?? d.external_ids?.imdb_id) : d.external_ids?.imdb_id),
    tvdbId: movie ? null : positive(d.external_ids?.tvdb_id),
    title: text(movie ? d.title : d.name) ?? '',
    originalTitle: text(movie ? d.original_title : d.original_name),
    year: yearOf(movie ? d.release_date : d.first_air_date),
    overviewEn: text(d.overview),
    overviewPl: text(pl?.data?.overview),
    posterPath: text(d.poster_path),
    genres: (d.genres ?? []).map((g) => g?.id).filter(Number.isInteger),
    runtimeMin: movie ? positive(d.runtime) : null,
    seasons: movie ? null : positive(d.number_of_seasons),
    rating: rating === null ? null : Math.round(rating * 10) / 10,
    directors: movie ? names((d.credits?.crew ?? []).filter((c) => c?.job === 'Director')) : names(d.created_by),
    cast: (castInfo ?? []).map((m) => m.name),
    castInfo,
  };
}

/** Providers of the given groups, merged in display_priority order, de-duplicated by name. */
function providerList(region, groups) {
  const all = groups.flatMap((g) => (Array.isArray(region[g]) ? region[g] : []));
  all.sort((a, b) => (a.display_priority ?? Infinity) - (b.display_priority ?? Infinity));
  const seen = new Set();
  const out = [];
  for (const p of all) {
    const name = text(p?.provider_name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, logoPath: text(p.logo_path) });
  }
  return out;
}

/**
 * @param {{ apiKey?: string|null, fetch?: typeof globalThis.fetch, baseUrl?: string }} options
 */
export function createTmdb({ apiKey, fetch = globalThis.fetch, baseUrl = 'https://api.themoviedb.org/3' } = {}) {
  async function get(path, params = {}) {
    if (!apiKey) throw new TmdbError('not_configured', 'TMDB is not configured (TMDB_API_KEY is not set)');
    const url = new URL(baseUrl.replace(/\/+$/, '') + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    url.searchParams.set('api_key', apiKey);

    let res;
    try {
      res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      // Only the error's name is kept: a message or cause may carry the request URL, and with it the key.
      throw new TmdbError('unavailable', `TMDB could not be reached (${err?.name ?? 'Error'})`);
    }
    // 401 is TMDB's answer to a wrong key (for example the read access token pasted instead).
    if (res.status === 401) throw new TmdbError('key_rejected', 'TMDB rejected the API key (check TMDB_API_KEY)');
    if (res.status === 404) throw new TmdbError('not_found', 'TMDB has no such title');
    if (!res.ok) throw new TmdbError('unavailable', `TMDB answered with HTTP ${res.status}`);
    try {
      return await res.json();
    } catch (err) {
      throw new TmdbError('unavailable', `TMDB sent an unreadable response (${err?.name ?? 'Error'})`);
    }
  }

  return {
    /**
     * @param {string} query
     * @param {{ type?: 'multi'|'movie'|'tv', year?: number }} [options]  year is ignored for 'multi' (TMDB has no such filter there)
     * @returns {Promise<Candidate[]>}
     */
    async search(query, { type = 'multi', year } = {}) {
      if (!SEARCH_TYPES.includes(type)) throw new TypeError(`type must be 'multi', 'movie' or 'tv'`);
      const params = { query, include_adult: 'false' };
      if (year != null && type === 'movie') params.year = year;
      if (year != null && type === 'tv') params.first_air_date_year = year;
      const data = await get(`/search/${type}`, params);
      return (data?.results ?? [])
        .map((r) => ({ r, mediaType: type === 'multi' ? r?.media_type : type }))
        .filter(({ r, mediaType }) => MEDIA_TYPES.includes(mediaType) && Number.isInteger(r?.id))
        .map(({ r, mediaType }) => toCandidate(r, mediaType))
        .filter((c) => c.title !== '') // nothing to show or pick
        .slice(0, MAX_CANDIDATES);
    },

    /**
     * @param {number} tmdbId
     * @param {'movie'|'tv'} mediaType
     * @returns {Promise<Object>} Metadata: the TMDB-derived subset of an Item (see items.js)
     */
    async details(tmdbId, mediaType) {
      checkMediaType(mediaType);
      const data = await get(`/${mediaType}/${encodeURIComponent(tmdbId)}`, {
        append_to_response: 'credits,external_ids,translations',
      });
      return toMetadata(data ?? {}, tmdbId, mediaType);
    },

    /** @returns {Promise<Providers|null>} null when the region has no entry */
    async providers(tmdbId, mediaType, region) {
      checkMediaType(mediaType);
      const data = await get(`/${mediaType}/${encodeURIComponent(tmdbId)}/watch/providers`);
      const entry = data?.results?.[region];
      if (!entry) return null;
      return {
        link: text(entry.link),
        stream: providerList(entry, ['flatrate', 'free', 'ads']),
        rent: providerList(entry, ['rent']),
        buy: providerList(entry, ['buy']),
      };
    },
  };
}
