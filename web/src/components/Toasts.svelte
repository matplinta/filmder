<!--
  The notices raised with `toast()` from state.svelte.js. Rendered once, in App.svelte.
  Sits above the tab bar on phones and at the bottom centre on desktop.

  Lift: a screen with its own row of buttons near the bottom (e.g. a card's actions) keeps notices
  off it by setting `--toasts-lift` (a length, default 0px) on :root while it shows, for example
  in its own styles: `:global(:root:has(.my-screen)) { --toasts-lift: calc(…); }`. The lift is
  added to the bottom offset wherever notices are anchored to the bottom of the viewport (not
  inside an open sheet, which has its own rules below).

  It is a manual popover, so it is drawn in the browser's top layer, and it is raised again for
  each new notice so it shows above an open sheet. An open sheet is a modal dialog, which makes
  everything outside it inert; so while one is open the notices move inside it (into the
  `<dialog>` element) and their buttons keep working. There they never cover the sheet's header,
  its first field or its bottom actions: they sit just above the sheet when there is room (short
  sheets on phones), otherwise at the bottom of the sheet's scrolling content, just above its
  row of buttons (.sheet-actions) if it has one, in thumb reach like the Undo they often carry.
  There the sheet's body gets that much extra room at its end while they show (--toasts-room /
  --toasts-room-end and scroll padding), so its last field can be scrolled clear of them and a
  focused field is kept in view. The place is worked out again when the sheet, the window or the
  notices change size. Moving the notices into or out of a sheet lets go of any hold on them.

  A notice stays up while the pointer is over it or keyboard focus is inside it (holdToast in
  state.svelte.js), and raising a new notice keeps keyboard focus where it was. Its text is read
  when it is drawn (toastText), so it follows a language switch.

  Keyboard: the notices come last in the tab order, too far to reach an Undo in time, so Ctrl+Z
  (⌘Z on a Mac) runs the action of the newest notice that has one (Undo, Try again), unless focus
  is in a text field, where it keeps its usual meaning. The notice's accessible text says so, and
  so does the action button's tooltip.
-->
<script>
  import { onMount, untrack } from 'svelte';
  import { fly, fade } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { prefersReducedMotion } from 'svelte/motion';
  import { app, dismissToast, holdToast, releaseToast, releaseAllToasts, t, toastText } from '../lib/state.svelte.js';
  import { isTextEntry } from '../lib/browse-nav.js';
  import { topSheet, onSheetsChange } from './Sheet.svelte';

  /** @type {HTMLElement} where the notices live when no sheet is open */
  let home;
  /** @type {HTMLElement} */
  let region;
  /** @type {HTMLElement} the column of notices */
  let stack;
  let shownCount = 0;
  /** The sheet body given room for the notices (see reserveRoom), while it has some. */
  let roomedBody = null;
  /** Where the notices sit: at home (bottom), or in a sheet: above it, or low inside it. */
  let anchor = $state({ mode: 'home', px: 0 });

  const GAP = 12;          // px between the notices and the sheet
  const ROOM_ABOVE = 140;  // px of free space above a sheet needed to put the notices there

  const canPopover = () => typeof region.showPopover === 'function';

  /** Works out where the notices go inside `host`, the open sheet's <dialog>. */
  function anchorIn(host) {
    const head = host.querySelector('[data-sheet-head]');
    if (!head) return { mode: 'home', px: 0 };
    // Offsets ignore transforms, so this holds while the sheet is still sliding in.
    let top = 0;
    for (let el = head; el && el !== host; el = el.offsetParent) top += el.offsetTop;
    if (top >= ROOM_ABOVE) return { mode: 'above', px: host.clientHeight - top + GAP };
    // Tall sheet: over the bottom of its scrolling body, above its own row of buttons. (The body
    // follows the header; the dialog covers the viewport, so its height is the viewport's.)
    const body = head.nextElementSibling;
    if (!body) return { mode: 'home', px: 0 };
    let bodyTop = 0;
    for (let el = body; el && el !== host; el = el.offsetParent) bodyTop += el.offsetTop;
    const actions = body.querySelector('.sheet-actions');
    const px = host.clientHeight - (bodyTop + body.offsetHeight) + (actions?.offsetHeight ?? 0) + GAP;
    return { mode: 'inside', px };
  }

  /**
   * Low inside a tall sheet the notices cover the end of its content (in Edit, the tag field).
   * Give the sheet's body that much more room at the end while they show, so the last field can
   * be scrolled clear of them, and keep a focused field there in view: room before its row of
   * buttons (--toasts-room, read by .sheet-actions in base.css) or, without one, at the very end
   * (--toasts-room-end, read by Sheet.svelte), plus scroll padding for focus and scrollIntoView.
   */
  function reserveRoom() {
    const host = region.parentNode;
    const body = anchor.mode === 'inside' ? host.querySelector('[data-sheet-head]')?.nextElementSibling : null;
    const height = body && app.toasts.length > 0 ? stack.offsetHeight : 0;
    if (roomedBody && roomedBody !== body) clearRoom(roomedBody);
    if (!body || height === 0) {
      if (body) clearRoom(body);
      roomedBody = null;
      return;
    }
    const actions = body.querySelector('.sheet-actions');
    const room = height + GAP;
    body.style.setProperty(actions ? '--toasts-room' : '--toasts-room-end', `${room}px`);
    body.style.scrollPaddingBottom = `${room + (actions?.offsetHeight ?? 0)}px`;
    roomedBody = body;
    const focused = document.activeElement;
    if (focused && body.contains(focused) && focused !== body) focused.scrollIntoView({ block: 'nearest' });
  }

  function clearRoom(body) {
    body.style.removeProperty('--toasts-room');
    body.style.removeProperty('--toasts-room-end');
    body.style.removeProperty('scroll-padding-bottom');
  }

  /** Works out the place again (and the room in a sheet), e.g. after a resize. */
  function relayout() {
    const host = region.parentNode;
    if (host !== home) anchor = anchorIn(host);
    reserveRoom();
  }

  /** Moves the notices to the top layer's top (hiding and showing a popover re-stacks it). */
  function raise() {
    const host = region.parentNode;
    anchor = host === home ? { mode: 'home', px: 0 } : anchorIn(host);
    reserveRoom();
    if (!canPopover()) return; // very old browser: plain fixed position
    // Hiding drops keyboard focus from a notice's button; give it back afterwards.
    const focused = region.contains(document.activeElement) ? document.activeElement : null;
    if (region.matches(':popover-open')) region.hidePopover();
    region.showPopover();
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }

  /** Into the top sheet if one is open, otherwise back home; then on top. */
  function place() {
    const host = topSheet() ?? home;
    if (region.parentNode !== host) {
      host.append(region); // moving a popover closes it
      // A moved node gets no pointerleave or focusout: holds taken before the move would never
      // end, and the notice would stay up for good.
      releaseAllToasts();
    }
    raise();
  }

  onMount(() => {
    place();
    // The sheet or the window changes size (rotation, fields that grow, new search results), or
    // the notices do: work the place and the room out again.
    // (On the next frame: changing the room from inside the observer's callback would resize what
    // it observes in the same frame, which browsers report as a ResizeObserver loop error.)
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(relayout);
    });
    observer.observe(stack);
    observer.observe(document.documentElement);
    let watched = null;
    const stopSheets = onSheetsChange(() => {
      place();
      const body = topSheet()?.querySelector('[data-sheet-head]')?.nextElementSibling ?? null;
      if (body === watched) return;
      if (watched) observer.unobserve(watched);
      if (body) observer.observe(body);
      watched = body;
    });
    return () => {
      stopSheets();
      observer.disconnect();
      cancelAnimationFrame(frame);
      if (roomedBody) clearRoom(roomedBody);
    };
  });

  $effect(() => {
    const count = app.toasts.length;
    untrack(() => {
      if (count > shownCount) raise();
      shownCount = count;
    });
  });

  const motion = (ms) => (prefersReducedMotion.current ? 0 : ms);

  function act(toast) {
    dismissToast(toast.id);
    toast.onAction?.();
  }

  /** The newest notice with an action: the one Ctrl+Z / ⌘Z acts on. */
  const shortcutTarget = $derived(app.toasts.findLast((x) => x.onAction && x.actionLabel) ?? null);

  function onKeydown(event) {
    if (!shortcutTarget || event.defaultPrevented || event.repeat) return;
    if (event.key.toLowerCase() !== 'z' || event.shiftKey || event.altKey) return;
    if (!(event.ctrlKey || event.metaKey)) return;
    if (isTextEntry(document.activeElement)) return; // the field's own undo
    event.preventDefault();
    act(shortcutTarget);
  }

  /** Focus left the notice (not just moved between its buttons). */
  function onFocusOut(event, id) {
    if (!event.currentTarget.contains(event.relatedTarget)) releaseToast(id, 'focus');
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div bind:this={home} class="home">
  <section
    bind:this={region}
    class="toasts"
    class:in-sheet={anchor.mode === 'above' || anchor.mode === 'inside'}
    style:--toasts-offset="{anchor.px}px"
    popover="manual"
    aria-label={t('common.notifications')}
  >
    <div class="stack" bind:this={stack} role="status" aria-live="polite">
      {#each app.toasts as toast (toast.id)}
        <!-- The pointer handlers only keep the notice up while it is pointed at; its controls are
             the buttons inside. -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="toast"
          onpointerenter={() => holdToast(toast.id, 'pointer')}
          onpointerleave={() => releaseToast(toast.id, 'pointer')}
          onfocusin={() => holdToast(toast.id, 'focus')}
          onfocusout={(event) => onFocusOut(event, toast.id)}
          animate:flip={{ duration: motion(220) }}
          in:fly={{ y: 16, duration: motion(260) }}
          out:fade={{ duration: motion(160) }}
        >
          {#if toast.kind === 'error'}
            <svg class="mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" />
            </svg>
          {/if}
          <p class="message">
            {toastText(toast.message)}
            {#if toast === shortcutTarget}<span class="sr-only">{t('toast.shortcut')}</span>{/if}
          </p>
          {#if toast.actionLabel && toast.onAction}
            <button
              type="button"
              class="action"
              title={toast === shortcutTarget ? t('toast.shortcut') : undefined}
              aria-keyshortcuts={toast === shortcutTarget ? 'Control+Z Meta+Z' : undefined}
              onclick={() => act(toast)}
            >{toastText(toast.actionLabel)}</button>
          {/if}
          <button type="button" class="icon-btn dismiss" aria-label={t('common.dismiss')} onclick={() => dismissToast(toast.id)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          </button>
        </div>
      {/each}
    </div>
  </section>
</div>

<style>
  .home {
    display: contents;
  }

  .toasts {
    /* Undo the popover defaults: a transparent strip that lets clicks through between notices. */
    position: fixed;
    inset: auto 0 calc(var(--chrome-bottom) + var(--space-3) + var(--toasts-lift, 0px)) 0;
    width: auto;
    height: auto;
    margin: 0;
    padding: 0 calc(var(--gutter) + var(--safe-right)) 0 calc(var(--gutter) + var(--safe-left));
    border: 0;
    background: transparent;
    color: var(--c-text);
    overflow: visible;
    pointer-events: none;
    z-index: var(--z-bars);
  }

  .stack {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
  }

  .toast {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    max-width: 480px;
    min-height: 52px;
    padding: var(--space-1) var(--space-1) var(--space-1) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--c-surface-3);
    box-shadow: var(--shadow-2), inset 0 1px 0 var(--c-line);
    pointer-events: auto;
  }

  .mark {
    flex: none;
    width: 20px;
    height: 20px;
    color: var(--c-danger);
  }

  .message {
    flex: 1;
    min-width: 0;
    padding: var(--space-2) 0;
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }

  .action {
    flex: none;
    min-height: var(--touch-min);
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--c-accent-text);
    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
    letter-spacing: 0.02em;
  }
  @media (hover: hover) {
    .action:hover {
      background: var(--c-accent-soft);
    }
  }

  .dismiss svg {
    width: 18px;
    height: 18px;
  }

  @media (min-width: 900px) {
    .toasts {
      bottom: calc(var(--space-6) + var(--safe-bottom) + var(--toasts-lift, 0px));
    }
  }

  /* Inside an open sheet (see the comment at the top): no lift, the offset says it all. */
  .toasts.in-sheet {
    bottom: var(--toasts-offset);
  }
</style>
