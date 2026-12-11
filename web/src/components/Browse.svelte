<!--
  Browse, the main screen: the titles to watch, one card per screen. Swipe (or ←/→, or the side
  buttons on desktop) to move one title at a time; it does not wrap around.

  The pager is a native horizontal scroller with CSS scroll-snap, one full-width slide per title in
  the pile. Only the current card and its neighbours are rendered; the other slides are empty
  boxes that keep the scroll positions. The current title is `currentId`: scrolling sets it, and
  whenever the pile itself changes (watched, list refresh, filters, order) the pager is put back
  on the current card at once, so it never rests between two cards or on an empty slide.

  Filters, order, seed and the current title and its place in the pile are kept in prefs (per
  device) on every change.
  The top bar shows the filter button (with the number of filters on) and the order control.
-->
<script>
  import { tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { prefersReducedMotion } from 'svelte/motion';
  import { app, t, prefs, setWatched } from '../lib/state.svelte.js';
  import { ui, openItem, openItemMenu, showInTopbar } from '../lib/ui.svelte.js';
  import { browsePile, resolveIndex } from '../lib/pile.js';
  import { activeFilterCount, landingId, indexAtScroll, chooseOrder, isTextEntry, undoReturn } from '../lib/browse-nav.js';
  import { topSheet } from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import Card from './Card.svelte';
  import FilterSheet from './FilterSheet.svelte';
  import BrowseOrderSheet, { ORDERS } from './BrowseOrderSheet.svelte';
  import BrowseEmpty from './BrowseEmpty.svelte';

  /** How long a card takes to leave after Watched (matches --dur-3). */
  const LEAVE_MS = 360;

  let filters = $state(prefs.get('filters'));
  let order = $state(prefs.get('order'));
  let seed = $state(prefs.get('seed'));
  /** @type {number|null} the title on screen */
  let currentId = $state(prefs.get('currentId'));

  let filtersOpen = $state(false);
  let orderOpen = $state(false);

  /** Titles marked watched here that have left the pile before the server has answered. */
  const gone = new SvelteSet();
  /** @type {number|null} the card playing its leaving animation */
  let leavingId = $state(null);
  /** @type {number|null} the card playing its arriving animation */
  let arrivingId = $state(null);
  /** The current title left the pile (Watched here or in its detail sheet, deleted, gone in a
      refresh): bring it back on screen if it returns (Undo) before the user moves on. */
  let undoWatch = $state(null);

  const items = $derived(gone.size ? app.items.filter((item) => !gone.has(item.id)) : app.items);
  const pile = $derived(browsePile(items, filters, order, seed));
  const toWatch = $derived(items.reduce((n, item) => n + (item.watchedAt == null ? 1 : 0), 0));
  const filterCount = $derived(activeFilterCount(filters));

  // Where we stand: the current title's place, or where it was if it has gone (resolveIndex).
  // Remembered too, so a title that left the pile while Browse was away (marked watched on
  // another phone, or in List) leaves us at its place, not on the first card.
  let lastIndex = prefs.get('currentIndex');
  const index = $derived(resolveIndex(pile, currentId, lastIndex));
  const current = $derived(pile[index] ?? null);

  $effect(() => {
    if (pile.length > 0) lastIndex = index; // an empty pile (filters) keeps the place
    const id = current?.id ?? null;
    const was = untrack(() => currentId);
    if (id !== null && id !== was) {
      // The title we were on is no longer in the pile; we landed on its neighbour.
      if (was !== null) undoWatch = { id: was, landedOn: id };
      currentId = id;
    }
  });

  // Remembered on this device. An empty pile keeps the last title, so clearing filters returns to it.
  $effect(() => {
    if (currentId !== null) prefs.set('currentId', currentId);
  });
  $effect(() => {
    if (pile.length > 0) prefs.set('currentIndex', index);
  });
  $effect(() => prefs.set('filters', filters));
  $effect(() => prefs.set('order', order));
  $effect(() => prefs.set('seed', seed));

  // --- The pager ---

  /** @type {HTMLElement|undefined} */
  let pager = $state();
  /** The card a button or key is moving to, until the scroll gets there. */
  let target = null;
  /** Bumped when the current title is chosen by the screen (not by scrolling): the pager follows. */
  let jumps = $state(0);

  /** Makes `id` the current title and puts the pager on it at once. */
  function show(id) {
    currentId = id;
    jumps++;
  }

  /** One card's width (the pager's), unrounded: clientWidth is rounded to whole pixels and
      drifts a little per card. Kept up to date by the ResizeObserver below. */
  let width = 0;
  function cardWidth() {
    if (!width && pager) width = pager.getBoundingClientRect().width;
    return width;
  }

  /** Puts the pager on card `i` at once. */
  function jumpTo(i) {
    if (!pager) return;
    target = null;
    const left = i * cardWidth();
    if (Math.abs(pager.scrollLeft - left) > 1) pager.scrollLeft = left;
  }

  /** Moves to card `i` (buttons, keys), animated unless reduced motion is asked for. */
  function go(i) {
    if (!pager || i < 0 || i >= pile.length) return;
    target = i;
    announceAt = i;
    pager.scrollTo({ left: i * cardWidth(), behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
  }

  function step(delta) {
    go((target ?? index) + delta);
  }

  /** A side button: when it reaches the end (and is disabled), keep focus on the other one. */
  function stepFromSide(delta, event) {
    const from = target ?? index;
    step(delta);
    const to = Math.min(Math.max(from + delta, 0), pile.length - 1);
    const atEnd = delta > 0 ? to >= pile.length - 1 : to <= 0;
    if (atEnd && event.currentTarget === document.activeElement) {
      event.currentTarget.parentElement.querySelector(delta > 0 ? '.side.prev' : '.side.next')?.focus();
    }
  }

  // Browsers without the scrollend event: a scroll is over once no scroll event came for a while.
  const hasScrollEnd = typeof window !== 'undefined' && 'onscrollend' in window;
  const SCROLL_IDLE_MS = 150;
  let idleTimer = 0;

  function onScroll() {
    const w = cardWidth();
    const i = indexAtScroll(pager.scrollLeft, w, pile.length);
    if (target === i && Math.abs(pager.scrollLeft - i * w) <= 1) target = null;
    const id = pile[i]?.id;
    if (id != null && id !== currentId) currentId = id;
    if (!hasScrollEnd) {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(onScrollEnd, SCROLL_IDLE_MS);
    }
  }

  /** The scroll has stopped: whatever card it stopped on, a button or key no longer aims elsewhere
      (a smooth move interrupted by a swipe would otherwise leave a stale target). */
  function onScrollEnd(event) {
    target = null;
    announceAt = null;
    // Snapping normally leaves the pager exactly on a card. A smooth move cut short by a
    // programmatic or unusual scroll can leave it a few pixels off: finish the move to the
    // nearest card. Only on a real scrollend (the fallback timer could fire under a still finger).
    if (!event || !pager) return;
    const w = cardWidth();
    const i = indexAtScroll(pager.scrollLeft, w, pile.length);
    if (Math.abs(pager.scrollLeft - i * w) > 1) {
      pager.scrollTo({ left: i * w, behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
    }
  }

  // --- Screen readers hear the new card ---
  // After Next / Previous or an arrow key (not a swipe, and not every frame of one), a polite live
  // region says which title is now showing and where it is in the pile.

  /** The card a button or key is moving to, until it is reached and announced. */
  let announceAt = null;
  let announcement = $state('');
  $effect(() => {
    const i = index;
    const item = current;
    untrack(() => {
      if (announceAt === null || i !== announceAt || !item) return;
      announceAt = null;
      const title = item.year ? `${item.title} (${item.year})` : item.title;
      announcement = t('browse.announce', { title, n: i + 1, total: pile.length });
    });
  });

  // --- Keyboard focus follows the card ---
  // The card that held focus becomes inert (or leaves the document) when another card becomes
  // current, so the browser drops focus to <body>. If focus was on one of the card's controls,
  // move it to the same control on the new current card.

  /** @type {{ id: number, control: string }|null} the focused card control, while focus is in the pager */
  let focusKeep = null;

  function onFocusIn(event) {
    const control = event.target.closest?.('[data-control]')?.dataset.control;
    const slide = event.target.closest?.('[data-id]');
    focusKeep = control && slide ? { id: Number(slide.dataset.id), control } : null;
  }

  function onFocusOut(event) {
    // Focus went somewhere else on purpose (not lost to an inert or removed card).
    if (event.relatedTarget && !pager?.contains(event.relatedTarget)) focusKeep = null;
  }

  /** A click or tap outside the pager (even on something that takes no focus) means the user
      has moved on: the next ←/→ must not pull focus back onto a card. */
  function onPointerDown(event) {
    if (focusKeep && !pager?.contains(event.target)) focusKeep = null;
  }

  /** Whether focus has been lost: on <body>, out of the document, or inside an inert card. */
  function focusLost() {
    const el = document.activeElement;
    return !el || el === document.body || !el.isConnected || el.closest('[inert]') !== null;
  }

  $effect(() => {
    const id = current?.id ?? null;
    untrack(async () => {
      if (!focusKeep || id === null || focusKeep.id === id) return;
      await tick(); // the new card is rendered and no longer inert
      if (!focusKeep || current?.id !== id || !focusLost()) return;
      const el = pager?.querySelector(`[data-id="${id}"] [data-control="${focusKeep.control}"]`);
      if (!el) return;
      focusKeep = { id, control: focusKeep.control };
      el.focus({ preventScroll: true }); // scrolling into view would fight the snap
    });
  });

  // A sheet opened from a card (Info, the card, More) gives focus back to the control that opened
  // it when it closes. If that card has gone meanwhile (marked watched or deleted in the sheet),
  // focus would fall to the page: put it on the same control of the card now showing instead.
  /** @type {string|null} the card control that opened the detail sheet or item menu */
  let openedFrom = null;
  function openFrom(control, open) {
    openedFrom = control;
    open();
  }
  $effect(() => {
    if (ui.itemId !== null || ui.menuItemId !== null || ui.editItemId !== null || ui.rematchItemId !== null) return;
    const control = openedFrom;
    openedFrom = null;
    if (!control) return;
    // The sheet gives focus back once its closing animation is over: look after that.
    let tries = 0;
    const check = () => {
      if (topSheet() && tries++ < 60) return void requestAnimationFrame(check);
      if (!focusLost() || !current) return;
      pager?.querySelector(`[data-id="${current.id}"] [data-control="${control}"]`)?.focus({ preventScroll: true });
    };
    requestAnimationFrame(check);
  });

  // A new pile (watched, refresh, filters, order), a new pager or a title chosen with show():
  // put the pager on the current card at once. Only when one of those changed, so a refresh that
  // changes nothing never interrupts a swipe.
  let synced = { pager: null, ids: '', jumps: 0 };
  $effect(() => {
    const next = { pager, ids: pile.map((item) => item.id).join(','), jumps };
    untrack(() => {
      if (!next.pager) return;
      if (next.pager === synced.pager && next.ids === synced.ids && next.jumps === synced.jumps) return;
      synced = next;
      jumpTo(index);
    });
  });

  // A new width (rotation, window resize): stay on the same card.
  $effect(() => {
    const el = pager;
    if (!el) return;
    width = el.getBoundingClientRect().width;
    const observer = new ResizeObserver(() => {
      const next = el.getBoundingClientRect().width;
      if (next === width) return;
      width = next;
      jumpTo(index);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      // The pager is going (empty pile, screen left): its width may differ when it comes back,
      // so the next jump reads it afresh instead of using this one.
      width = 0;
    };
  });

  $effect(() => () => clearTimeout(idleTimer));

  function onKeydown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (topSheet() || isTextEntry(document.activeElement) || pile.length === 0) return;
    event.preventDefault(); // the pager would scroll by itself as well
    step(event.key === 'ArrowRight' ? 1 : -1);
  }

  // --- Actions ---

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function markWatched(item) {
    if (leavingId !== null) return;
    leavingId = item.id;
    await wait(prefersReducedMotion.current ? 0 : LEAVE_MS);
    leavingId = null;
    gone.add(item.id); // leaves the pile now; the next card (or the previous, if it was last) shows
    await tick();
    const landedOn = current?.id ?? null;
    arrivingId = landedOn;
    const done = await setWatched(item.id, true);
    gone.delete(item.id);
    // Done: undoWatch was set when the card left the pile (the effect near the top), so an Undo
    // brings it back. Failed (the notice says why): the title is back in the pile; show it again
    // rather than leave it behind the user's position, unless it has gone from the list (404).
    if (done) return;
    undoWatch = null;
    if (pile.some((x) => x.id === item.id)) {
      show(item.id);
      arrivingId = item.id;
    }
  }

  // Undo (here, in the detail sheet or in List) puts the title back in the pile; if nobody has
  // moved since, show it again.
  $effect(() => {
    const step = undoReturn(undoWatch, current?.id ?? null, (id) => pile.some((item) => item.id === id));
    if (step === 'forget') {
      undoWatch = null;
    } else if (step === 'show') {
      show(undoWatch.id);
      arrivingId = undoWatch.id;
      undoWatch = null;
    }
  });

  function setFilters(next) {
    show(landingId(browsePile(items, next, order, seed), currentId) ?? currentId);
    filters = next;
  }

  function setOrder(choice) {
    const next = chooseOrder({ order, seed }, choice);
    show(browsePile(items, filters, next.order, next.seed)[0]?.id ?? currentId);
    order = next.order;
    seed = next.seed;
  }

  const orderOption = $derived(ORDERS.find((o) => o.value === order) ?? ORDERS[0]);

  $effect(() => showInTopbar(topbarControls));
</script>

<svelte:window onkeydown={onKeydown} onpointerdowncapture={onPointerDown} />

{#snippet topbarControls()}
  <button
    type="button"
    class="icon-btn"
    aria-haspopup="dialog"
    aria-label={filterCount ? t('browse.filtersActive', { n: filterCount }) : t('browse.filters')}
    onclick={() => (filtersOpen = true)}
  >
    <Icon name="filter" />
    {#if filterCount}<span class="pill" aria-hidden="true">{filterCount}</span>{/if}
  </button>
  <button
    type="button"
    class="icon-btn"
    aria-haspopup="dialog"
    aria-label={t('browse.order.button', { order: t(orderOption.label) })}
    onclick={() => (orderOpen = true)}
  >
    <Icon name={orderOption.icon} />
  </button>
{/snippet}

<section class="browse browse-screen" class:has-cards={pile.length > 0} aria-label={t('nav.browse')}>
  <p class="sr-only" aria-live="polite">{announcement}</p>
  {#if pile.length}
    <h1 class="sr-only">{t('nav.browse')}</h1>
    <div
      class="pager"
      bind:this={pager}
      onscroll={onScroll}
      onscrollend={onScrollEnd}
      onfocusin={onFocusIn}
      onfocusout={onFocusOut}
      role="region"
      aria-roledescription="carousel"
      aria-label={t('browse.carousel')}
    >
      {#each pile as item, i (item.id)}
        <div
          class="slide"
          data-id={item.id}
          class:leaving={item.id === leavingId}
          class:arriving={item.id === arrivingId}
          role="group"
          aria-roledescription="slide"
          aria-label={t('browse.slide', { n: i + 1, total: pile.length })}
          inert={i !== index}
          onanimationend={() => { if (item.id === arrivingId) arrivingId = null; }}
        >
          {#if Math.abs(i - index) <= 1}
            <Card
              {item}
              onOpen={(it, control) => openFrom(control, () => openItem(it.id))}
              onMenu={(it) => openFrom('more', () => openItemMenu(it.id))}
              onWatched={markWatched}
            />
          {/if}
        </div>
      {/each}
    </div>

    <p class="position" aria-hidden="true">
      {t('browse.position', { n: index + 1, total: pile.length })}
    </p>

    <button type="button" class="icon-btn side prev" aria-label={t('browse.previous')} disabled={index === 0} onclick={(event) => stepFromSide(-1, event)}>
      <Icon name="chevronLeft" />
    </button>
    <button type="button" class="icon-btn side next" aria-label={t('browse.next')} disabled={index >= pile.length - 1} onclick={(event) => stepFromSide(1, event)}>
      <Icon name="chevronRight" />
    </button>
  {:else if toWatch > 0}
    <BrowseEmpty
      kind="noMatch"
      hidden={toWatch}
      onclear={() => setFilters({ type: 'all', genres: [], tags: [] })}
      onfilters={() => (filtersOpen = true)}
    />
  {:else}
    <BrowseEmpty kind={items.length ? 'allWatched' : 'none'} />
  {/if}
</section>

<FilterSheet bind:open={filtersOpen} {filters} count={pile.length} onchange={setFilters} />
<BrowseOrderSheet bind:open={orderOpen} {order} onchoose={setOrder} />

<style>
  .browse {
    position: relative;
    height: var(--screen-h);
    /* Phones: edge to edge, over the main area's side padding. */
    margin-inline: calc(-1 * (var(--gutter) + var(--safe-left))) calc(-1 * (var(--gutter) + var(--safe-right)));
  }

  /* Phones: while cards show, the notices (Toasts.svelte reads --toasts-lift) sit above the
     card's buttons, over the end of the description, instead of covering Watched / Info / More. */
  @media (max-width: 899.98px) {
    :global(:root:has(.browse-screen.has-cards)) {
      --toasts-lift: calc(var(--touch-min) + var(--space-4) + var(--space-2));
    }
  }

  .pager {
    display: flex;
    height: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: x mandatory;
    overscroll-behavior-x: contain; /* no browser Back gesture past the first card */
    overflow-anchor: none;
    scrollbar-width: none;
  }
  .pager::-webkit-scrollbar {
    display: none;
  }

  .slide {
    flex: 0 0 100%;
    height: 100%;
    min-width: 0;
    scroll-snap-align: start;
    scroll-snap-stop: always; /* one title per swipe */
  }

  .slide.leaving {
    animation: leave var(--dur-3) var(--ease-in) both;
  }
  .slide.arriving {
    animation: arrive var(--dur-3) var(--ease-out) both;
  }
  @keyframes leave {
    to {
      opacity: 0;
      transform: translateY(var(--space-6)) scale(0.94);
    }
  }
  @keyframes arrive {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }

  /* The place in the pile, over the top corner of the poster. */
  .position {
    position: absolute;
    top: var(--space-3);
    right: calc(var(--gutter) + var(--safe-right));
    z-index: var(--z-raised);
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-bg-glass);
    -webkit-backdrop-filter: var(--backdrop-glass);
    backdrop-filter: var(--backdrop-glass);
    color: var(--c-text-muted);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-snug);
    pointer-events: none;
  }

  .side {
    display: none;
  }

  @media (min-width: 900px) {
    .browse {
      margin-inline: 0;
    }

    /* Room for the side buttons, so in a narrow window they never sit over the card. */
    .slide {
      padding-inline: calc(var(--touch-min) + var(--space-3) + var(--space-4));
    }

    .position {
      top: auto;
      right: auto;
      /* Centred in the card's bottom padding (--space-7, Card.svelte), clear of the poster. */
      bottom: calc((var(--space-7) - var(--text-sm) * var(--leading-snug)) / 2);
      left: 50%;
      padding-block: 0;
      transform: translateX(-50%);
      background: none;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      color: var(--c-text-faint);
      font-size: var(--text-sm);
    }

    .side {
      --icon-size: var(--icon-lg);
      position: absolute;
      top: 50%;
      z-index: var(--z-raised);
      display: inline-grid;
      width: calc(var(--touch-min) + var(--space-3));
      height: calc(var(--touch-min) + var(--space-3));
      border: 1px solid var(--c-line);
      background: var(--c-surface);
      color: var(--c-text);
      box-shadow: var(--shadow-2);
      transform: translateY(-50%);
    }
    .side:hover {
      background: var(--c-surface-2);
    }
    .side:disabled {
      opacity: 0.3;
    }
    .prev {
      left: 0;
    }
    .next {
      right: 0;
    }
  }
</style>
