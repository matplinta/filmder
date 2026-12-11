// Shared app state: the list, server settings, language, accent colour and notices, plus every
// change to the list. Mutations send the change, then update `app.items` from the server's answer.
//
// Failures are handled here, so screens need no try/catch: a mutation shows a notice and
// resolves to null (false for removeItem). A 404 means the title is gone (deleted or changed on
// another device): it is dropped locally and the "no longer on the list" notice is shown.
//
// setWatched(id, true) and removeItem show a notice with Undo when they succeed. Un-marking a
// title (setWatched(id, false), by hand or by that Undo) takes its "Marked as watched" notice
// down, so an Undo that would no longer mean anything is not left on screen. Pass
// `{ quiet: true }` to skip that notice, e.g. when the call is itself an undo (undoing an add
// with removeItem). Failure notices are always shown; for bulk work that reports its own
// failures (Add many), call `api` directly and then `refreshItems()`.
//
// refreshItems() resolves true once the list on screen was fetched after the call: a call made
// while a refresh is in flight waits for it and then shares one new request.
//
// Whole-list reads (refreshItems, loadAll) go through a guard (lib/list-guard.js): a read is
// applied only if no mutation and no loadAll() started after it was sent, and no later read has
// been applied. So a refresh that was in flight during a change, or during the reload after a
// backup import, never puts the older list back. A read discarded because a change landed
// meanwhile is read again (readList, at most REFRESH_ATTEMPTS reads), so its caller still gets
// the changes made elsewhere; one overtaken by a newer applied read needs no other.
import { api, ApiError } from './api.js';
import { fresh } from './fresh.js';
import { createListGuard, readList } from './list-guard.js';
import { createToastTimers } from './toast-timers.js';
import { translate, detectLang } from './i18n.js';
import { createPrefs } from './prefs.js';
import { normalizeAccent } from './accents.js';

/** @typedef {import('../../../server/items.js').Item} Item */
/**
 * Notice text: a string, or a function giving it (`() => t('key', params)`), read each time the
 * notice is drawn, so the notice follows a language switch.
 * @typedef {string|(() => string)} ToastText
 */
/**
 * @typedef {Object} Toast
 * @property {number} id
 * @property {ToastText} message
 * @property {'info'|'error'} kind
 * @property {ToastText|null} actionLabel
 * @property {(() => void)|null} onAction
 */

/** How long a notice with Undo stays up. */
export const UNDO_MS = 6000;
const TOAST_MS = 4000;
const ERROR_TOAST_MS = 6000;
const MAX_TOASTS = 3;

function browserStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // storage blocked by the browser
  }
}

/** Per-device preferences (filters, order, seed, position, list status, language, accent). */
export const prefs = createPrefs(browserStorage());

function detectedLang() {
  const nav = globalThis.navigator;
  return detectLang(nav?.languages?.length ? nav.languages : [nav?.language ?? '']);
}

export const app = $state({
  /** @type {Item[]} */
  items: [],
  /** @type {{ radarrUrl: string|null, sonarrUrl: string|null, region: string, version: string, tmdbConfigured: boolean }|null} */
  config: null,
  /** true once the first load has succeeded */
  loaded: false,
  /** @type {'pl'|'en'} */
  lang: prefs.get('lang') ?? detectedLang(),
  /** the accent palette's name, one of ACCENTS (lib/accents.js) */
  accent: normalizeAccent(prefs.get('accent')),
  /** @type {Toast[]} */
  toasts: [],
});

/**
 * Interface text in the current language; reading it in a template re-renders on a language change.
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 */
export function t(key, params) {
  return translate(app.lang, key, params);
}

/**
 * Switches the interface language and remembers it on this device.
 * `null` forgets the choice and follows the browser again.
 * @param {'pl'|'en'|null} lang
 */
export function setLang(lang) {
  prefs.set('lang', lang);
  app.lang = lang ?? detectedLang();
}

/** Puts the palette on <html data-accent>, which tokens.css reads. */
function applyAccent(accent) {
  const root = globalThis.document?.documentElement;
  if (root) root.dataset.accent = accent;
}

// index.html has already applied the stored accent before the first paint; this keeps the page
// in step with the prefs should that early script not have run.
applyAccent(app.accent);

/**
 * Switches the accent colour at once and remembers it on this device.
 * An unknown name means the default (azure).
 * @param {string} name  one of ACCENTS
 */
export function setAccent(name) {
  const accent = normalizeAccent(name);
  prefs.set('accent', accent);
  app.accent = accent;
  applyAccent(accent);
}

// --- Notices ---

/**
 * The text of a notice's message or action label, in the current language.
 * @param {ToastText|null} text
 * @returns {string}
 */
export function toastText(text) {
  return typeof text === 'function' ? text() : (text ?? '');
}

let nextToastId = 1;
/** Each notice's countdown; it pauses while the notice is held (holdToast / releaseToast). */
const toastTimers = createToastTimers();

/**
 * Shows a notice. Returns its id (for `dismissToast`). Pass the text as a function
 * (`() => t('key', params)`) so it follows a language switch while it shows.
 * @param {ToastText} message
 * @param {{ actionLabel?: ToastText, onAction?: () => void, kind?: 'info'|'error', duration?: number }} [options]
 *   With an action the notice stays for 6 seconds (UNDO_MS) unless `duration` says otherwise;
 *   every notice stays while it is held (holdToast).
 * @returns {number}
 */
export function toast(message, { actionLabel = null, onAction = null, kind = 'info', duration } = {}) {
  // The same message again replaces the old one instead of stacking up.
  const text = toastText(message);
  const same = app.toasts.find((x) => toastText(x.message) === text && !x.onAction && !onAction);
  if (same) dismissToast(same.id);

  const id = nextToastId++;
  app.toasts.push({ id, message, kind, actionLabel, onAction });
  while (app.toasts.length > MAX_TOASTS) dismissToast(app.toasts[0].id);

  const ms = duration ?? (onAction ? UNDO_MS : kind === 'error' ? ERROR_TOAST_MS : TOAST_MS);
  toastTimers.start(id, ms, () => dismissToast(id));
  return id;
}

/**
 * Keeps a notice up while it is being used: Toasts.svelte holds it while the pointer is over it
 * ('pointer') or keyboard focus is inside it ('focus'). Once both let go it stays for the time it
 * had left, and at least two seconds.
 * @param {number} id
 * @param {'pointer'|'focus'} reason
 */
export function holdToast(id, reason) {
  toastTimers.hold(id, reason);
}

/** @param {number} id  @param {'pointer'|'focus'} reason  undoes holdToast(id, reason) */
export function releaseToast(id, reason) {
  toastTimers.release(id, reason);
}

/** Lets go of every hold (Toasts.svelte, after moving the notices into or out of a sheet). */
export function releaseAllToasts() {
  toastTimers.releaseAll();
}

/** @param {number} id */
export function dismissToast(id) {
  toastTimers.cancel(id);
  const index = app.toasts.findIndex((x) => x.id === id);
  if (index !== -1) app.toasts.splice(index, 1);
}

/**
 * Interface text for a failed request, in the current language.
 * @param {unknown} err
 * @returns {string}
 */
export function errorMessage(err) {
  const code = err instanceof ApiError ? err.code : null;
  const key = `error.${code}`;
  const text = code ? t(key) : key;
  return text === key ? t('error.generic') : text;
}

// --- Loading ---

/** Every mutation and every loadAll() invalidates it, so a list read sent earlier is not applied. */
const listGuard = createListGuard();

/** How many times one read of the list is repeated when changes keep landing while it reads. */
const REFRESH_ATTEMPTS = 3;

/** Reads the whole list through the guard and puts it in `app.items` (see readList). */
function readItems() {
  return readList(
    listGuard,
    async () => (await api.get('/api/items')).items,
    (items) => {
      app.items = items;
    },
    { attempts: REFRESH_ATTEMPTS },
  );
}

/**
 * Loads the list and the server settings, replacing the list wholesale (e.g. after an import):
 * a refresh sent before this call is never applied, even if it answers later. A read overtaken
 * by a change made meanwhile (e.g. an Undo tapped during the reload after an import) is read
 * again, like refreshItems().
 * Throws ApiError when either request fails, and an Error when no list could be applied and none
 * was ever loaded (so the first load never ends with an empty list that merely was not applied).
 */
export async function loadAll() {
  listGuard.invalidate();
  const [applied, config] = await Promise.all([readItems(), api.get('/api/config')]);
  app.config = config;
  if (!applied && !app.loaded) throw new Error('The list could not be loaded');
  app.loaded = true;
}

const fetchItems = fresh(readItems);

/**
 * Re-reads the list (e.g. when the app comes back into view). The list it applies was fetched
 * after this call. A read overtaken by a change made here is read again (a few times at most).
 * Quiet: resolves to false, keeping the list as it is, when the server cannot be reached or
 * changes kept overtaking every read.
 * @returns {Promise<boolean>}
 */
export async function refreshItems() {
  try {
    return await fetchItems();
  } catch {
    return false;
  }
}

// --- Changes ---

const findItem = (id) => app.items.find((item) => item.id === id) ?? null;

/** Titles this device removed from `app.items` itself (deleted here, or found gone by a change),
    each of which has shown its own notice. */
const removedHere = new Set();

/**
 * Whether this device took the title off the list itself (and said so), as opposed to it
 * disappearing in a refresh (deleted on another device).
 * @param {number} id
 */
export function wasRemovedHere(id) {
  return removedHere.has(id);
}

function upsert(item) {
  removedHere.delete(item.id);
  const index = app.items.findIndex((x) => x.id === item.id);
  if (index === -1) app.items.push(item);
  else app.items[index] = item;
}

function dropLocally(id) {
  removedHere.add(id);
  const index = app.items.findIndex((x) => x.id === id);
  if (index !== -1) app.items.splice(index, 1);
}

/**
 * Runs one request that changes the list. On failure shows the notice (unless `notify` is false;
 * a title gone with 404 is always reported).
 * @param {number|null} id  the title concerned, for the 404 handling
 * @param {() => Promise<any>} send
 * @param {{ notify?: boolean }} [options]
 * @returns {Promise<{ ok: true, data: any } | { ok: false, err: unknown }>}
 */
async function change(id, send, { notify = true } = {}) {
  listGuard.invalidate();
  const known = id == null ? null : findItem(id);
  try {
    const data = await send();
    return { ok: true, data };
  } catch (err) {
    if (id != null && err instanceof ApiError && err.status === 404 && err.code === 'not_found') {
      dropLocally(id);
      toast(known ? () => t('toast.goneTitled', { title: known.title }) : () => t('toast.gone'), { kind: 'error' });
    } else if (notify) {
      toast(() => errorMessage(err), { kind: 'error' });
    }
    return { ok: false, err };
  } finally {
    listGuard.invalidate();
  }
}

/** The changed title from a `{ item }` answer, kept in `app.items`; null on failure. */
function applyItem(result) {
  if (!result.ok) return null;
  upsert(result.data.item);
  return result.data.item;
}

/** The "Marked as watched" notice showing for a title, by title id. */
const watchedNotices = new Map();

/**
 * Marks a title watched or not watched. Marking watched shows a notice with Undo.
 * @param {number} id
 * @param {boolean} watched
 * @param {{ quiet?: boolean }} [options]  quiet: no Undo notice on success
 * @returns {Promise<Item|null>} the updated title, or null on failure
 */
export async function setWatched(id, watched, { quiet = false } = {}) {
  const item = applyItem(await change(id, () => api.patch(`/api/items/${id}`, { watched })));
  if (!item) return null;
  // A newer mark for this title supersedes its earlier "Marked as watched" notice.
  const earlier = watchedNotices.get(id);
  if (earlier !== undefined) {
    dismissToast(earlier);
    watchedNotices.delete(id);
  }
  if (watched && !quiet) {
    const notice = toast(() => t('toast.watched', { title: item.title }), {
      actionLabel: () => t('common.undo'),
      onAction: () => setWatched(id, false, { quiet: true }),
    });
    watchedNotices.set(id, notice);
  }
  return item;
}

/**
 * Deletes a title, with a notice offering Undo, which restores it (with its id, so Browse and an
 * open address find it again).
 * @param {number} id
 * @param {{ quiet?: boolean }} [options]  quiet: no Undo notice on success
 * @returns {Promise<boolean>} true when deleted
 */
export async function removeItem(id, { quiet = false } = {}) {
  const known = findItem(id);
  const copy = known ? $state.snapshot(known) : null;
  const result = await change(id, () => api.del(`/api/items/${id}`));
  if (!result.ok) return false;
  dropLocally(id);
  if (copy && !quiet) {
    toast(() => t('toast.removed', { title: copy.title }), {
      actionLabel: () => t('common.undo'),
      onAction: () => restore(copy),
    });
  }
  return true;
}

/**
 * Puts a deleted title back (the whole item, id included). If that fails for a reason worth
 * another go (not "already on the list"), a notice offers it again, so the title and its note
 * are not lost to one failed request.
 * @param {Item} copy
 */
async function restore(copy) {
  const result = await change(null, () => api.post('/api/items/restore', { item: copy }), { notify: false });
  if (result.ok) return applyItem(result);
  const err = result.err;
  if (err instanceof ApiError && err.code === 'duplicate') {
    toast(() => errorMessage(err), { kind: 'error' });
    return null;
  }
  toast(() => `${t('toast.restoreFailed', { title: copy.title })} ${errorMessage(err)}`, {
    kind: 'error',
    actionLabel: () => t('common.retry'),
    onAction: () => restore(copy),
  });
  return null;
}

/**
 * Saves the owner's fields; only the ones given are sent.
 * @param {number} id
 * @param {{ note?: string|null, tags?: string[], premise?: string|null }} fields
 * @returns {Promise<Item|null>} the updated title, or null on failure
 */
export async function saveItem(id, { note, tags, premise }) {
  const body = Object.fromEntries(
    Object.entries({ note, tags, premise }).filter(([, value]) => value !== undefined),
  );
  return applyItem(await change(id, () => api.patch(`/api/items/${id}`, body)));
}

/**
 * Adds a TMDB title. A title already on the list fails with the "already on the list" notice.
 * @param {{ tmdbId: number, mediaType: 'movie'|'tv', note?: string|null, tags?: string[] }} fields
 * @returns {Promise<Item|null>} the new title, or null on failure
 */
export async function addItem({ tmdbId, mediaType, note, tags }) {
  return applyItem(await change(null, () => api.post('/api/items', { tmdbId, mediaType, note, tags })));
}

/**
 * Adds a title TMDB does not have.
 * @param {{ title: string, mediaType: 'movie'|'tv', year?: number|null, note?: string|null, tags?: string[] }} fields
 * @returns {Promise<Item|null>} the new title, or null on failure
 */
export async function addCustom({ title, mediaType, year, note, tags }) {
  return applyItem(await change(null, () => api.post('/api/items/custom', { title, mediaType, year, note, tags })));
}

/**
 * Replaces a title's TMDB match; the owner's note, tags and premise stay.
 * @param {number} id
 * @param {{ tmdbId: number, mediaType: 'movie'|'tv' }} ref
 * @returns {Promise<Item|null>} the updated title, or null on failure
 */
export async function rematchItem(id, { tmdbId, mediaType }) {
  return applyItem(await change(id, () => api.post(`/api/items/${id}/rematch`, { tmdbId, mediaType })));
}
