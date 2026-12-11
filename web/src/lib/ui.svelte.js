// App-level interface state: which screen shows and which overlay is open, shared by every screen.
// ui.screen and ui.itemId follow the URL hash (#/item/<id>); ui.screen has no setter. The other
// fields are set only by the functions here.
//
// How screens use it:
// - No component takes props from App.svelte: they import `app`, `t` and the mutations from
//   state.svelte.js, and `ui` and the functions below from here.
// - Overlays: openItem(id) shows the detail sheet (route #/item/<id>; Back closes it and the
//   screen underneath stays as it was); openItemMenu(id), openEdit(id), openRematch(id),
//   openAppMenu(); each has a close…(). openEdit/openRematch from the item menu hand over (the menu
//   closes); from the detail sheet they nest on top of it. An overlay component reads its id, e.g.
//     const item = $derived(itemById(ui.editItemId));
//     <Sheet open={item !== null} title={…} onclose={closeEdit}> … </Sheet>
//   (the detail sheet adds closeOnBack={false}: its route is its history entry). When the title
//   leaves app.items (deleted here or elsewhere) its overlays close by themselves, with a notice
//   unless this device removed it. Call openItem from a screen, not from inside a sheet that has
//   its own history entry.
// - Top bar: a screen shows controls at the right of the top bar (before the menu button) with a
//   top-level snippet and one line in <script>; they go away when the screen unmounts:
//     {#snippet topbarControls()}<button class="icon-btn" aria-label={…}><Icon name="filter" /></button>{/snippet}
//     $effect(() => showInTopbar(topbarControls));
// - Sheets: read the header of components/Sheet.svelte (nest, hand over, location.replace('#/…')
//   to navigate from inside a sheet, autofocus on a form's first field) and of
//   lib/sheet-history.js (how Back closes them). Window key handlers must ignore keys while a
//   sheet is open: `topSheet()` (Sheet.svelte) is not null.
// - Controls: the classes listed at the top of styles/base.css; icons: <Icon name size?> with the
//   names in lib/icons.js; colours, sizes and motion: styles/tokens.css (no literal values).
// - Notices: a screen with its own row of buttons near the bottom keeps the notices
//   (Toasts.svelte) off it by setting --toasts-lift on :root while it shows (see the header of
//   Toasts.svelte).
// - Mutations in state.svelte.js never throw: on failure they show a notice and resolve to null
//   (removeItem: false), so screens need no try/catch.
import { tick, untrack } from 'svelte';
import { app, t, toast, wasRemovedHere } from './state.svelte.js';
import { itemHash, itemIdFromHash, screenFromHash } from './route.js';
import { historySettled, sheetHistory } from './sheet-history.js';

/** @typedef {import('../../../server/items.js').Item} Item */

const inBrowser = typeof window !== 'undefined';
const startHash = inBrowser ? window.location.hash : '';

/** Written only by followHash(); `ui.screen` exposes it without a setter. */
const route = $state({ screen: screenFromHash(startHash) });

class UiState {
  /**
   * The screen showing ('/', '/list', '/add', '/add-many'); under #/item/<id>, the one that was
   * showing. Read only: it follows the URL (navigate with a link or location.hash instead);
   * assigning it throws a TypeError.
   */
  get screen() {
    return route.screen;
  }
  /** @type {number|null} id of the title whose detail sheet is open (follows #/item/<id>) */
  itemId = $state(itemIdFromHash(startHash));
  /** @type {number|null} id of the title whose action menu ("More") is open */
  menuItemId = $state(null);
  /** @type {number|null} id of the title being edited (note, premise, tags) */
  editItemId = $state(null);
  /** @type {number|null} id of the title whose match is being fixed */
  rematchItemId = $state(null);
  /** the app menu (language, accent, backup, about) */
  appMenuOpen = $state(false);
}

export const ui = new UiState();

/** What App.svelte renders at the right of the top bar; set it with showInTopbar(). */
export const topbar = $state({
  /** @type {import('svelte').Snippet|null} */
  controls: null,
});

/**
 * The title with this id from `app.items`, or null when there is none (deleted, or not loaded yet).
 * @param {number|null|undefined} id
 * @returns {Item|null}
 */
export function itemById(id) {
  if (id == null) return null;
  return app.items.find((item) => item.id === id) ?? null;
}

// --- The detail sheet (route-driven) ---

/** Marks the history entries this page pushed for the detail sheet; a reload starts afresh. */
const PAGE = `${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}`;

/** Follows the URL: Back, Forward, a typed or bookmarked address, location.replace. */
function followHash() {
  const hash = window.location.hash;
  route.screen = screenFromHash(hash, route.screen);
  ui.itemId = itemIdFromHash(hash);
}

/**
 * Opens the detail sheet for a title, over the current screen: the address becomes #/item/<id>
 * and Back closes it. With another title's sheet open, that one is replaced.
 * @param {number} id
 */
export function openItem(id) {
  if (!Number.isSafeInteger(id) || id <= 0 || ui.itemId === id) return;
  if (ui.itemId !== null) history.replaceState(history.state, '', itemHash(id));
  else history.pushState({ filmderItem: PAGE }, '', itemHash(id));
  ui.itemId = id;
}

/**
 * Closes the detail sheet and returns to the screen underneath. A sheet this page opened steps
 * back in history (so Forward can reopen it); one opened from the address (reload, bookmark)
 * replaces the address with the screen's. The sheet goes at once; the history step waits until
 * sheets nested on it (Edit, Fix match) that close in the same change have given back their own
 * entries, so one Back afterwards always leaves the screen as expected.
 */
export function closeItem() {
  if (ui.itemId === null) return;
  const id = ui.itemId;
  ui.itemId = null;
  leaveItemEntry(id);
}

let leaving = false;

/** Takes the address off #/item/<id> once nested sheets' history steps have landed. */
async function leaveItemEntry(id) {
  if (leaving) return; // a step away is already on its way
  leaving = true;
  try {
    await tick(); // nested sheets closing in the same change start their steps back
    await historySettled();
  } finally {
    leaving = false;
  }
  // Their step back lands on #/item/<id> again, which followHash may have reopened: close it.
  if (ui.itemId !== null && ui.itemId !== id) return; // another title was opened meanwhile
  if (itemIdFromHash(window.location.hash) !== id) return; // the address has moved on already
  ui.itemId = null;
  if (history.state?.filmderItem === PAGE) history.back();
  else window.location.replace(`#${ui.screen}`);
}

// --- The other overlays ---

/** @param {number} id  opens the action menu ("More") for a title */
export function openItemMenu(id) {
  ui.menuItemId = id;
}

export function closeItemMenu() {
  ui.menuItemId = null;
}

/** @param {number} id  opens the edit dialog; closes the item menu if open (hand-over) */
export function openEdit(id) {
  ui.menuItemId = null;
  ui.editItemId = id;
}

export function closeEdit() {
  ui.editItemId = null;
}

/** @param {number} id  opens the fix-match dialog; closes the item menu if open (hand-over) */
export function openRematch(id) {
  ui.menuItemId = null;
  ui.rematchItemId = id;
}

export function closeRematch() {
  ui.rematchItemId = null;
}

export function openAppMenu() {
  ui.appMenuOpen = true;
}

export function closeAppMenu() {
  ui.appMenuOpen = false;
}

// --- The top bar ---

/**
 * Shows a screen's controls at the right of the top bar until the returned function is called.
 * Use it as `$effect(() => showInTopbar(snippet))` so the controls leave with the screen.
 * @param {import('svelte').Snippet} controls  a snippet taking no arguments
 * @returns {() => void}
 */
export function showInTopbar(controls) {
  topbar.controls = controls;
  return () => {
    if (topbar.controls === controls) topbar.controls = null;
  };
}

// --- Wiring ---

if (inBrowser) {
  window.addEventListener('hashchange', followHash);
  window.addEventListener('popstate', followHash);
  // Started now (not when the first sheet opens), so a sheet entry left over from before a reload
  // is stepped over at once (lib/sheet-history.js).
  sheetHistory();

  // A title that leaves the list (deleted here or on another device, or a stale #/item/<id>)
  // closes every overlay showing it, once the first load has finished. Unless this device took it
  // off the list itself (its Delete shows its own notice with Undo), a notice says why.
  /** The titles of the overlays' titles, so the notice can name one that has gone. */
  const shownTitles = new Map();
  $effect.root(() => {
    $effect(() => {
      if (!app.loaded) return;
      const vanished = new Set();
      const gone = (id) => {
        if (id === null) return false;
        const item = itemById(id);
        if (item) shownTitles.set(id, item.title);
        else vanished.add(id);
        return !item;
      };
      if (gone(ui.menuItemId)) ui.menuItemId = null;
      if (gone(ui.editItemId)) ui.editItemId = null;
      if (gone(ui.rematchItemId)) ui.rematchItemId = null;
      if (gone(ui.itemId)) closeItem();
      untrack(() => {
        for (const id of vanished) {
          const title = shownTitles.get(id);
          shownTitles.delete(id);
          if (wasRemovedHere(id)) continue;
          toast(title ? () => t('toast.goneTitled', { title }) : () => t('toast.gone'), { kind: 'error' });
        }
      });
    });
  });
}
