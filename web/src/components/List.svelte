<!--
  The List screen (#/list): the whole watch-list as a searchable poster grid, with a switch
  between To watch / Watched / All (counts follow the search; the position is remembered per
  device in prefs.listStatus). Titles are A–Z by the Browse rule; tapping one opens the detail
  sheet over this screen. The screen stays mounted under the sheet, so Back finds the grid as it
  was: same scroll position, search text and switch position.

  Which titles show, their order and the counts: lib/list-view.js. Empty states: ListEmpty.svelte.
  Kept cheap for 500 titles: one keyed button per title, no per-cell effects or timers, native
  lazy loading of the w185 posters.
-->
<script>
  import { app, t, prefs } from '../lib/state.svelte.js';
  import { titleLang } from '../lib/format.js';
  import { yearOf } from '../lib/detail-info.js';
  import { ui, openItem } from '../lib/ui.svelte.js';
  import { topSheet } from './Sheet.svelte';
  import { LIST_STATUSES, normalizeListStatus, listView, listCellLabel } from '../lib/list-view.js';
  import { ICONS } from '../lib/icons.js';
  import Icon from './Icon.svelte';
  import Poster from './Poster.svelte';
  import ListEmpty from './ListEmpty.svelte';

  let query = $state('');
  let status = $state(normalizeListStatus(prefs.get('listStatus')));
  /** @type {HTMLInputElement|undefined} */
  let searchInput = $state();

  const view = $derived(listView(app.items, status, query));
  const searching = $derived(query.trim() !== '');

  // How many titles the search leaves, for screen readers: said once typing pauses, not on
  // every keystroke.
  const ANNOUNCE_MS = 700;
  let announcement = $state('');
  $effect(() => {
    const text = searching ? t('count.titles', { n: view.rows.length }) : '';
    const timer = setTimeout(() => (announcement = text), ANNOUNCE_MS);
    return () => clearTimeout(timer);
  });

  /** The check mark on watched posters, drawn here rather than with <Icon> to keep cells cheap. */
  const CHECK = ICONS.check.paths;

  /** @param {'towatch'|'watched'|'all'} next */
  function setStatus(next) {
    status = next;
    prefs.set('listStatus', next);
  }

  function clearSearch() {
    query = '';
    searchInput?.focus();
  }

  // The detail sheet gives focus back to the cell that opened it. If that title has left the grid
  // meanwhile (marked watched while "To watch" shows, deleted), focus would fall to the page: put
  // it on the cell now in that place instead (or the last one, or the search field).
  /** @type {HTMLElement|undefined} */
  let grid = $state();
  /** The place of the cell that opened the detail sheet, while it is open. */
  let openedAt = null;
  function open(id, i) {
    openedAt = i;
    openItem(id);
  }
  $effect(() => {
    if (ui.itemId !== null) return;
    const at = openedAt;
    openedAt = null;
    if (at === null) return;
    let tries = 0;
    const check = () => {
      if (topSheet() && tries++ < 60) return void requestAnimationFrame(check); // still closing
      const el = document.activeElement;
      if (el && el !== document.body && el.isConnected) return;
      const cells = grid?.querySelectorAll('.cell');
      const next = cells?.length ? cells[Math.min(at, cells.length - 1)] : searchInput;
      next?.focus({ preventScroll: true });
    };
    requestAnimationFrame(check);
  });

  /** On touch screens Enter hides the keyboard so the results can be seen (the search is live). */
  function onSearchKeydown(event) {
    if (event.key === 'Enter' && window.matchMedia('(pointer: coarse)').matches) searchInput?.blur();
  }
</script>

<section class="list">
  <h1 class="sr-only">{t('nav.list')}</h1>

  {#if view.empty === 'list'}
    <ListEmpty kind="list" />
  {:else}
    <div class="controls">
      <div class="search">
        <label for="list-search" class="sr-only">{t('list.searchLabel')}</label>
        <span class="search-icon"><Icon name="search" /></span>
        <input
          id="list-search"
          class="input"
          type="search"
          placeholder={t('list.searchPlaceholder')}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="search"
          bind:value={query}
          bind:this={searchInput}
          onkeydown={onSearchKeydown}
        />
        {#if query !== ''}
          <button type="button" class="icon-btn clear" aria-label={t('list.clearSearch')} onclick={clearSearch}>
            <Icon name="x" />
          </button>
        {/if}
      </div>

      <div class="segmented status" role="group" aria-label={t('list.statusLabel')}>
        {#each LIST_STATUSES as s (s)}
          <button type="button" aria-pressed={status === s} onclick={() => setStatus(s)}>
            <span>{t(`list.status.${s}`)}</span>
            <span class="pill">{view.counts[s]}</span>
          </button>
        {/each}
      </div>
    </div>

    <!-- How many titles the search leaves in view, for screen readers. -->
    <p class="sr-only" role="status">{announcement}</p>

    {#if view.empty === 'search'}
      <ListEmpty kind="search" {status} {query} matches={view.counts.all} onclear={clearSearch} onshowall={() => setStatus('all')} />
    {:else if view.empty === 'status'}
      <ListEmpty kind="status" {status} onshowtowatch={() => setStatus('towatch')} />
    {:else}
      <ul class="grid" role="list" aria-label={t('list.gridLabel')} bind:this={grid}>
        {#each view.rows as item, i (item.id)}
          <li>
            <button type="button" class="cell" aria-label={listCellLabel(item, t)} onclick={() => open(item.id, i)}>
              <span class="art">
                <Poster path={item.posterPath} size="w185" title={item.title} />
                {#if item.watchedAt != null}
                  <span class="mark">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                      {#each CHECK as d (d)}<path {d} />{/each}
                    </svg>
                  </span>
                {/if}
              </span>
              <span class="name" lang={titleLang(item, app.lang)}>{item.title}</span>
              {#if yearOf(item) !== null}
                <span class="year">{item.year}</span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<style>
  .list {
    --list-cell-min: 100px;
    --list-gap-x: var(--space-3);
    --list-gap-y: var(--space-5);
    min-height: var(--screen-h);
    padding: var(--space-4) 0 var(--space-6);
  }

  /* --- Search and switch --- */
  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
  }

  .search {
    position: relative;
    flex: 1 1 auto;
  }
  .search-icon {
    --icon-size: var(--icon-md);
    position: absolute;
    top: 50%;
    left: var(--space-4);
    display: grid;
    color: var(--c-text-faint);
    transform: translateY(-50%);
    pointer-events: none;
  }
  .search .input {
    padding-left: calc(var(--space-4) + var(--icon-md) + var(--space-3));
    padding-right: var(--touch-min);
    border-radius: var(--radius-pill);
    -webkit-appearance: none;
    appearance: none;
  }
  /* Our own clear button replaces the browser's. */
  .search .input::-webkit-search-cancel-button,
  .search .input::-webkit-search-decoration {
    -webkit-appearance: none;
    appearance: none;
  }
  .clear {
    --icon-size: var(--icon-md);
    position: absolute;
    top: 50%;
    right: calc(var(--space-1) / 2);
    transform: translateY(-50%);
  }

  .status {
    display: flex;
    width: 100%;
  }
  /* Phones: the count sits under its label, so "Do obejrzenia 148" fits a third of the width. */
  .status > button {
    flex: 1 1 auto;
    flex-direction: column;
    gap: calc(var(--space-1) / 2);
    padding: var(--space-1) var(--space-2);
    line-height: var(--leading-tight);
  }
  .status .pill {
    min-width: 0;
    padding: 0 var(--space-1);
    background: transparent;
  }

  /* --- The grid --- */
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(var(--list-cell-min), 100%), 1fr));
    gap: var(--list-gap-y) var(--list-gap-x);
    margin: 0;
  }

  .cell {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    text-align: start;
    -webkit-touch-callout: none;
  }
  .art {
    position: relative;
    display: block;
    margin-bottom: var(--space-1);
    border-radius: var(--radius-md);
    transition: transform var(--dur-2) var(--ease-out);
  }
  .cell:active .art {
    transform: scale(0.97);
  }
  @media (hover: hover) {
    .cell:hover .art {
      transform: translateY(calc(-1 * var(--space-1)));
    }
    .cell:hover .name {
      color: var(--c-text);
    }
  }
  .cell:focus-visible {
    outline-offset: var(--space-1);
  }

  /* Watched: a check in a dark disc in the corner (shape and colour, not colour alone). */
  .mark {
    position: absolute;
    top: var(--space-1);
    right: var(--space-1);
    display: grid;
    place-items: center;
    width: var(--icon-lg);
    height: var(--icon-lg);
    border-radius: 50%;
    background: var(--c-bg-glass);
    box-shadow: inset 0 0 0 1px var(--c-success-soft), var(--shadow-1);
    color: var(--c-success);
  }
  .mark svg {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    color: var(--c-text);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    line-height: var(--leading-snug);
    overflow-wrap: anywhere;
    transition: color var(--dur-1) ease;
  }
  .year {
    color: var(--c-text-faint);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-snug);
  }

  /* --- Wider screens: count beside its label, more columns --- */
  @media (min-width: 600px) {
    .list {
      /* 120px: one column fewer at 600px than just below it (not two), none lost at 900px. */
      --list-cell-min: 120px;
      --list-gap-x: var(--space-4);
      --list-gap-y: var(--space-6);
    }
    .status > button {
      flex-direction: row;
      gap: var(--space-2);
      padding: 0 var(--space-4);
    }
    .status .pill {
      min-width: var(--space-5);
      padding: calc(var(--space-1) / 2) var(--space-2);
      background: var(--c-surface-3);
    }
    .status > button[aria-pressed='true'] .pill {
      background: var(--c-accent-soft);
    }
  }

  @media (min-width: 900px) {
    .list {
      padding-top: var(--space-5);
    }
    .controls {
      flex-direction: row;
      align-items: center;
      gap: var(--space-4);
      margin-bottom: var(--space-6);
    }
    .search {
      max-width: 26rem;
    }
    .status {
      width: auto;
      margin-left: auto;
    }
  }
</style>
