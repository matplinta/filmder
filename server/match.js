// Pasted-line parsing and TMDB candidate ranking. Pure functions, no I/O.

/** @typedef {import('./tmdb.js').Candidate} Candidate */
/** @typedef {{ line: string, query: string, year: number|null }} ParsedLine */
/** @typedef {Candidate & { score: number }} RankedCandidate */

export const MAX_LINES = 200;
/** A query longer than this is not a title: it finds nothing and is never sent to TMDB. */
export const MAX_QUERY_LENGTH = 200;

const BULLET = /^(?:[-*•]|\d{1,3}[.)])\s+/;
const TRAILING_YEAR = /\s*\((\d{4})\)$/;
const MIN_YEAR = 1880;
const MAX_YEAR = 2100;

/**
 * Turn a pasted list into clean, de-duplicated search entries.
 * @param {string|string[]} text
 * @returns {{ entries: ParsedLine[], truncated: boolean }}
 */
export function parseLines(text) {
  const raw = (Array.isArray(text) ? text : [text]).flatMap((t) => String(t ?? '').split(/\r?\n/));
  const entries = [];
  const seen = new Set();
  for (const original of raw) {
    const line = original.trim();
    if (!line || line.startsWith('#')) continue;

    let query = line.replace(BULLET, '').replace(/\s+/g, ' ').trim();
    let year = null;
    const m = query.match(TRAILING_YEAR);
    if (m) {
      const y = Number(m[1]);
      const rest = query.slice(0, m.index).trim();
      if (y >= MIN_YEAR && y <= MAX_YEAR && rest) {
        query = rest;
        year = y;
      }
    }
    if (!query) continue;

    const key = `${query.toLowerCase()}\u0000${year ?? ''}`;
    if (seen.has(key)) continue;
    if (entries.length === MAX_LINES) return { entries, truncated: true };
    seen.add(key);
    entries.push({ line, query, year });
  }
  return { entries, truncated: false };
}

// Letters that Unicode decomposition does not reduce to a base letter.
const FOLD = { ł: 'l', ø: 'o', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };

/** Lower-case, strip accents, drop apostrophes, turn other punctuation into spaces. */
function normalize(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[łøđßæœ]/g, (ch) => FOLD[ch])
    .replace(/&/g, ' and ')
    .replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const LEADING_ARTICLE = /^(?:the|a|an) (?=\S)/;
const ARTICLE_ONLY = 0.9; // below an exact match, so "Arrival" still beats "The Arrival" by the confidence margin

/** A normalised title without a leading "the", "a" or "an"; a title that is only an article stays as it is. */
const withoutArticle = (s) => s.replace(LEADING_ARTICLE, '');

/**
 * Similarity of two normalised titles, 0–1. A leading article is ignored on both sides.
 * - 1.0: same words, ignoring spacing ("Spider-Man" = "Spiderman").
 * - 0.9: same words once a leading article is dropped ("Matrix" = "The Matrix").
 * - 0.5–0.8 (exclusive): one contains the other as whole words; more shared words → higher.
 * - below 0.5: share of common words (Dice coefficient) scaled by 0.5.
 */
function similarity(fullA, fullB) {
  if (!fullA || !fullB) return 0;
  const squash = (s) => s.replace(/ /g, '');
  if (squash(fullA) === squash(fullB)) return 1;
  const a = withoutArticle(fullA);
  const b = withoutArticle(fullB);
  if (squash(a) === squash(b)) return ARTICLE_ONLY;
  const wa = a.split(' ');
  const wb = b.split(' ');
  const [short, long] = wa.length <= wb.length ? [a, b] : [b, a];
  if (` ${long} `.includes(` ${short} `)) {
    return 0.5 + 0.3 * (Math.min(wa.length, wb.length) / Math.max(wa.length, wb.length));
  }
  const setB = new Set(wb);
  const common = new Set(wa.filter((w) => setB.has(w))).size;
  return 0.5 * ((2 * common) / (new Set(wa).size + setB.size));
}

const YEAR_OFF_BY_ONE = 0.05;
const YEAR_MISSING = 0.1;
const YEAR_WRONG = 0.3;
const TYPE_WRONG = 0.25;

/**
 * Score candidates against what the user typed and sort them best first.
 * score = best title similarity (title or originalTitle) minus year and type penalties, clamped to 0–1.
 * Popularity is not part of the score; it only orders candidates whose scores are equal.
 * @param {Candidate[]} candidates
 * @param {{ query: string, year?: number|null, type?: 'movie'|'tv'|null }} want
 * @returns {RankedCandidate[]}
 */
export function rankCandidates(candidates, want) {
  const q = normalize(want?.query);
  const wantYear = want?.year ?? null;
  const wantType = want?.type ?? null;

  return (candidates ?? [])
    .map((c) => {
      let score = Math.max(similarity(q, normalize(c.title)), similarity(q, normalize(c.originalTitle)));
      if (wantYear != null) {
        if (c.year == null) score -= YEAR_MISSING;
        else if (Math.abs(c.year - wantYear) === 1) score -= YEAR_OFF_BY_ONE;
        else if (c.year !== wantYear) score -= YEAR_WRONG;
      }
      if (wantType && c.mediaType !== wantType) score -= TYPE_WRONG;
      return { ...c, score: Math.min(1, Math.max(0, score)) };
    })
    .sort((a, b) => b.score - a.score || (b.popularity ?? 0) - (a.popularity ?? 0));
}

const CONFIDENT_SCORE = 0.8;
const CONFIDENT_MARGIN = 0.1;
const EPSILON = 1e-9; // so that e.g. 1 - 0.9 counts as a 0.1 margin

/**
 * True when the best candidate is good enough to pick without asking.
 * @param {RankedCandidate[]} ranked
 */
export function isConfident(ranked) {
  if (!ranked?.length) return false;
  const [top, next] = ranked;
  if (top.score < CONFIDENT_SCORE - EPSILON) return false;
  return !next || top.score - next.score >= CONFIDENT_MARGIN - EPSILON;
}
