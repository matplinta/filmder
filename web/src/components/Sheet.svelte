<!--
  A sheet: slides up from the bottom on phones, a centred dialog on desktop (≥ 900px).
  Built on a modal <dialog>, so the page behind is inert and focus stays inside.
  Closes on Escape, a tap on the backdrop, the close button and the browser's Back button.

  Props:
    open        bindable; set true to open, false to close
    title       heading shown at the top (also the dialog's accessible name)
    onclose     called when the user closes it (Escape, backdrop, close button, Back)
    wide        a wider dialog on desktop (e.g. a poster beside text)
    closeOnBack true (default): opening adds a browser-history entry, so Back closes the sheet.
                Set false when the sheet's open state is itself a route (e.g. #/item/<id>),
                where Back already changes the route.
    dismissible true (default). While false, the user cannot close the sheet: Escape, the
                backdrop and Back do nothing (Back puts the sheet's history entry straight back)
                and the close button is disabled. Use it while a request that must not be
                abandoned runs (e.g. a backup import); setting `open` to false still closes it.
    children    the content; rendered only while open

  Supported patterns:
    - Hand over: close one sheet and open another in the same handler
      (`menuOpen = false; editOpen = true;`). The second sheet takes the first one's place in
      the history, so one Back closes it and the next Back behaves as before either was opened.
    - Nest: open a sheet on top of an open one. Back closes the top one only.
    - Navigate from inside a sheet: use `location.replace('#/…')` so the sheet's history entry
      is replaced instead of left behind; the sheet closes on the route change.

  Focus: on opening, the browser focuses the first focusable element, which is the close button.
  A sheet holding a form should put `autofocus` on its first field. On closing, focus goes back
  to where it was before the sheet opened; after a hand-over, to where the first sheet would have
  put it.

  Usage:
    <Sheet bind:open={editing} title={t('edit.title')}> … </Sheet>
-->
<script module>
  // Browser history (Back closes the sheet on top) is kept by lib/sheet-history.js; read its
  // header for the model. This part tracks the open <dialog> elements.

  /** Every open sheet's <dialog>, in the order they opened. */
  const openDialogs = [];
  /** Where focus goes back to when a sheet that is animating closed is done, by its <dialog>. */
  const closingReturnFocus = new Map();

  /**
   * Where a sheet opening now should put focus back when it closes: the element focused before,
   * or, when that is inside a sheet closing at the same time (a hand-over, e.g. the item menu's
   * Edit), the place that sheet would have returned it to, since the button pressed goes with it.
   */
  function returnFocusFor(active, own) {
    const from = active?.closest?.('dialog');
    if (from && from !== own && closingReturnFocus.has(from)) return closingReturnFocus.get(from);
    return active;
  }
  const listeners = new Set();

  /** The <dialog> of the sheet on top, or null when none is open. */
  export function topSheet() {
    return openDialogs.at(-1) ?? null;
  }

  /**
   * Calls `fn` whenever a sheet opens or closes. Returns the function that stops it.
   * (A modal dialog makes everything outside it inert; Toasts uses this to move inside the
   * top sheet so its buttons still work.)
   */
  export function onSheetsChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /**
   * Escape on a sheet that is already animating closed (it is still the top modal dialog) is
   * meant for the sheet below it: pass it on, so pressing Escape twice closes two sheets. (The
   * browser may skip the cancel event for a quick second Escape and close the dialog itself;
   * onDialogClosed passes that on too.)
   */
  function cancelBelow(dialog) {
    const below = openDialogs[openDialogs.indexOf(dialog) - 1];
    below?.dispatchEvent(new Event('cancel', { cancelable: true }));
  }

  function trackDialog(dialog, isOpen) {
    const index = openDialogs.indexOf(dialog);
    if (isOpen && index === -1) openDialogs.push(dialog);
    else if (!isOpen && index !== -1) openDialogs.splice(index, 1);
    else return;
    for (const fn of listeners) fn();
  }
</script>

<script>
  import { tick, untrack } from 'svelte';
  import { t } from '../lib/state.svelte.js';
  import { sheetHistory } from '../lib/sheet-history.js';
  import Icon from './Icon.svelte';

  let {
    open = $bindable(false),
    title = '',
    onclose,
    wide = false,
    closeOnBack = true,
    dismissible = true,
    children,
  } = $props();

  const titleId = $props.id();
  /** @type {HTMLDialogElement} */
  let dialog;
  let rendered = $state(false); // content is in the document (open, or animating out)
  let closing = $state(false);
  let entry = null;             // our history entry, while we own one
  let returnFocus = null;
  let pressedBackdrop = false;
  let closeRun = 0;

  $effect(() => {
    const wanted = open;
    untrack(() => (wanted ? show() : hide()));
  });

  // Removed from the page while open: give back the history entry.
  $effect(() => () => {
    releaseHistory();
    trackDialog(dialog, false);
    closingReturnFocus.delete(dialog);
  });

  async function show() {
    closeRun++; // cancels a close animation in progress
    closingReturnFocus.delete(dialog);
    closing = false;
    rendered = true;
    if (dialog.open) {
      // Reopened while still animating closed: take Back again.
      if (closeOnBack && !entry) takeHistory();
      return;
    }
    const active = document.activeElement;
    await tick(); // the content is in place before the dialog picks what to focus
    if (!open || dialog.open) return;
    returnFocus = returnFocusFor(active, dialog); // after the tick: a hand-over's closing sheet has said where
    dialog.showModal();
    trackDialog(dialog, true);
    if (closeOnBack) takeHistory();
  }

  async function hide() {
    releaseHistory();
    if (closing) return;
    if (!dialog?.open) {
      rendered = false;
      return;
    }
    const run = ++closeRun;
    closing = true;
    closingReturnFocus.set(dialog, returnFocus);
    await tick();
    // Wait for the closing animations only: endless ones inside (a spinner, a loading pulse)
    // would otherwise hold the sheet on screen until the time-out.
    const finite = dialog
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([
      Promise.allSettled(finite.map((a) => a.finished)),
      new Promise((resolve) => setTimeout(resolve, 600)),
    ]);
    if (run !== closeRun) return; // reopened meanwhile
    closingReturnFocus.delete(dialog);
    trackDialog(dialog, false);
    dialog.close();
    closing = false;
    rendered = false;
    // Not behind another sheet (after a hand-over the new sheet gives focus back when it closes);
    // into the sheet below for a nested one.
    const top = openDialogs.at(-1);
    if (returnFocus?.isConnected && (!top || top.contains(returnFocus))) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  /** The user asked to close (any way): update the bound value and tell the parent. */
  function requestClose() {
    if (!open || !dismissible) return;
    open = false;
    onclose?.();
  }

  function takeHistory() {
    entry = sheetHistory().add(closedByHistory);
  }

  /** Our entry was popped by Back: close without touching history again (or, while the sheet
      cannot be dismissed, put the entry back so the page stays where it was). */
  function closedByHistory() {
    entry = null;
    if (open && !dismissible) takeHistory();
    else requestClose();
  }

  /** Closed some other way: give back our history entry. */
  function releaseHistory() {
    if (!entry) return;
    sheetHistory().remove(entry);
    entry = null;
  }

  /** The browser closed the dialog itself (e.g. Escape pressed twice quickly): catch up. */
  function onDialogClosed() {
    const handled = cancelHandled;
    cancelHandled = false;
    if (dialog.open) return; // already reopened
    if (open && !dismissible && !closing) {
      dialog.showModal(); // it may not be dismissed now: show it again
      // Back on top of the notices: tell the listeners, so Toasts moves them on top again.
      trackDialog(dialog, false);
      trackDialog(dialog, true);
      return;
    }
    // Closed by the browser while animating closed: a second Escape, meant for the sheet below
    // (unless onCancel already dealt with that same Escape).
    if (closing && !handled) cancelBelow(dialog);
    trackDialog(dialog, false);
    requestClose();
  }

  /** The cancel event just handled cannot be cancelled: the browser closes the dialog itself
      next, and that close belongs to the same Escape (onDialogClosed must not act on it again). */
  let cancelHandled = false;

  function onCancel(event) {
    event.preventDefault(); // close with the animation, through the same path as everything else
    cancelHandled = !event.cancelable;
    if (closing) cancelBelow(dialog);
    else requestClose();
  }

  // A click that both starts and ends on the backdrop closes; a drag out of the panel does not.
  function onPointerDown(event) {
    pressedBackdrop = event.target === dialog;
  }
  function onClick(event) {
    if (pressedBackdrop && event.target === dialog) requestClose();
    pressedBackdrop = false;
  }
</script>

<svelte:window onhashchange={() => entry && requestClose()} />

<dialog
  bind:this={dialog}
  class="sheet"
  class:closing
  class:wide
  aria-labelledby={title ? titleId : undefined}
  oncancel={onCancel}
  onclose={onDialogClosed}
  onpointerdown={onPointerDown}
  onclick={onClick}
>
  {#if rendered}
    <div class="panel">
      <header class="head" data-sheet-head>
        {#if title}<h2 id={titleId} class="title">{title}</h2>{/if}
        <button type="button" class="icon-btn close" aria-label={t('common.close')} disabled={!dismissible} onclick={requestClose}>
          <Icon name="close" />
        </button>
      </header>
      <div class="body">
        {@render children?.()}
      </div>
    </div>
  {/if}
</dialog>

<style>
  .sheet {
    /* The dialog covers the viewport; the panel inside is what you see. A click outside the
       panel lands on the dialog itself, which is how a backdrop tap is recognised. */
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--c-text);
    overflow: hidden;
    overflow: clip; /* never scrolled itself, not even by focus or scrollIntoView */
    overscroll-behavior: contain;
  }
  .sheet[open] {
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .sheet::backdrop {
    background: var(--c-scrim);
    animation: fade-in var(--dur-2) ease both;
  }
  .sheet.closing::backdrop {
    animation: fade-out var(--dur-2) ease both;
  }

  .panel {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-height: calc(100dvh - var(--safe-top) - var(--space-7));
    padding-bottom: var(--safe-bottom);
    border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    background: var(--c-surface);
    box-shadow: var(--shadow-3), inset 0 1px 0 var(--c-line);
    animation: slide-up var(--dur-3) var(--ease-out) both;
  }
  .closing .panel {
    animation: slide-down var(--dur-2) var(--ease-in) both;
    /* On its way out: a late tap must not press a button in it (a second Delete, Watched…).
       The page underneath stays inert until the dialog has closed (a modal dialog's rule). */
    pointer-events: none;
  }

  .head {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: calc(var(--touch-min) + var(--space-4));
    padding: var(--space-2) calc(var(--space-2) + var(--safe-right)) 0 calc(var(--gutter) + var(--safe-left));
  }
  .title {
    flex: 1;
    min-width: 0;
    font-size: var(--text-xl);
    letter-spacing: var(--tracking-tight);
  }
  .close {
    margin-left: auto;
  }

  .body {
    /* Read by .sheet-actions (base.css) to stick flush with the bottom edge. */
    --sheet-pad-bottom: var(--space-5);
    /* Positioned, so absolutely placed content (.sr-only text) scrolls with the body instead of
       stretching the fixed <dialog>, which the browser would then scroll, pushing the panel off
       the top of the screen. */
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    /* --toasts-room-end: room for notices over the end of a body with no row of buttons
       (Toasts.svelte). */
    padding: var(--space-2) calc(var(--gutter) + var(--safe-right)) calc(var(--sheet-pad-bottom) + var(--toasts-room-end, 0px)) calc(var(--gutter) + var(--safe-left));
  }

  @media (min-width: 900px) {
    .sheet[open] {
      align-items: center;
      padding: var(--space-6);
    }
    .panel {
      width: min(var(--sheet-max), 100%);
      max-height: min(86dvh, 880px);
      padding-bottom: 0;
      border-radius: var(--radius-xl);
      animation-name: pop-in;
    }
    .wide .panel {
      width: min(var(--sheet-max-wide), 100%);
    }
    .closing .panel {
      animation-name: pop-out;
    }
    .head {
      padding: var(--space-3) var(--space-3) 0 var(--space-6);
    }
    .body {
      --sheet-pad-bottom: var(--space-6);
      padding: var(--space-2) var(--space-6) calc(var(--sheet-pad-bottom) + var(--toasts-room-end, 0px));
    }
  }

  @keyframes fade-in { from { opacity: 0; } }
  @keyframes fade-out { to { opacity: 0; } }
  @keyframes slide-up { from { transform: translateY(100%); } }
  @keyframes slide-down { to { transform: translateY(100%); } }
  @keyframes pop-in { from { opacity: 0; transform: translateY(12px) scale(0.98); } }
  @keyframes pop-out { to { opacity: 0; transform: translateY(8px) scale(0.98); } }
</style>
