// Tags in the edit dialog (components/TagInput.svelte): adding typed text, and type-ahead from
// the tags already in use. Plain JS (node --test). The limits are the server's (server/items.js).
import { fold } from './pile.js';

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 40;
const SUGGESTIONS = 10;

/** Trimmed, cut at MAX_TAG_LENGTH (as the server does), or null when blank. */
function cleanTag(raw) {
  const tag = String(raw).trim().slice(0, MAX_TAG_LENGTH).trim();
  return tag === '' ? null : tag;
}

/**
 * The tags with the comma-separated text added: blanks and tags already there (ignoring case)
 * are skipped, a tag that is already in use elsewhere keeps that spelling, and no more than
 * MAX_TAGS are kept. Returns a new array.
 * @param {string[]} tags
 * @param {string|null|undefined} input  e.g. "drama" or "kino, best 2023"
 * @param {string[]} [known]  tags in use on the list (availableTags)
 * @returns {string[]}
 */
export function addTags(tags, input, known = []) {
  const out = [...tags];
  if (typeof input !== 'string') return out;
  const have = new Set(out.map((tag) => tag.toLocaleLowerCase()));
  const spelling = new Map(known.map((tag) => [tag.toLocaleLowerCase(), tag]));
  for (const part of input.split(',')) {
    if (out.length >= MAX_TAGS) break;
    const typed = cleanTag(part);
    if (!typed) continue;
    const key = typed.toLocaleLowerCase();
    if (have.has(key)) continue;
    have.add(key);
    out.push(spelling.get(key) ?? typed);
  }
  return out;
}

/**
 * True when the title has as many tags as allowed: addTags adds nothing more until one is removed.
 * @param {string[]} tags
 */
export function tagsFull(tags) {
  return tags.length >= MAX_TAGS;
}

/**
 * Splits the tag field's text at its last comma: what comes before is ready to be added,
 * what follows stays in the field.
 * @param {string} draft
 * @returns {{ ready: string, rest: string }}
 */
export function splitDraft(draft) {
  const text = String(draft ?? '');
  const at = text.lastIndexOf(',');
  if (at === -1) return { ready: '', rest: text };
  return { ready: text.slice(0, at).trim(), rest: text.slice(at + 1).trimStart() };
}

/**
 * Tags to offer under the field: known tags not chosen yet whose text contains the draft
 * (ignoring case and accents), those starting with it first, at most `limit`.
 * @param {string[]} known  tags in use on the list, already sorted (availableTags)
 * @param {string[]} chosen  the title's tags
 * @param {string} draft  the text being typed
 * @param {number} [limit]
 * @returns {string[]}
 */
export function tagSuggestions(known, chosen, draft, limit = SUGGESTIONS) {
  const have = new Set(chosen.map((tag) => tag.toLocaleLowerCase()));
  const query = fold(String(draft ?? '').trim());
  const starts = [];
  const contains = [];
  for (const tag of known) {
    if (have.has(tag.toLocaleLowerCase())) continue;
    const folded = fold(tag);
    if (folded.startsWith(query)) starts.push(tag);
    else if (folded.includes(query)) contains.push(tag);
  }
  return [...starts, ...contains].slice(0, limit);
}
