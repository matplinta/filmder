<!--
  Add one (#/add): search TMDB for one title and tap it to add it.

  Typing searches after a 300 ms pause (GET /api/tmdb/search); only the latest query's answer is
  ever shown. A result already on the list says so and opens that title. The list decides
  (lib/add-one.js, listedId): when the answer and the list disagree about a title (added or
  deleted on another device), the list is refreshed once; meanwhile a title the server lists
  counts as listed, and a notice says so if that refresh fails. After the refresh a title deleted
  a moment ago is new again. Tapping a new result adds it at once
  (addItem) and shows a confirmation at the top of the results with Undo and "Add note or tags",
  for the most recently tapped title that was added. "Can't find it?" opens a form to add a
  title without a match; with TMDB not set up on the server, that form is all there is.
-->
<script>
  import { onMount, tick } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import ResultRow from './ResultRow.svelte';
  import Icon from './Icon.svelte';
  import AddConfirm from './AddConfirm.svelte';
  import AddCustomForm from './AddCustomForm.svelte';
  import { api } from '../lib/api.js';
  import { app, t, addItem, errorMessage, refreshItems, toast } from '../lib/state.svelte.js';
  import { itemById, openItem } from '../lib/ui.svelte.js';
  import {
    searchTerm, candidateKey, listIndex, listedId, withListed, uniqueCandidates, needsRefresh, SEARCH_DEBOUNCE_MS,
  } from '../lib/add-one.js';


  const tmdbReady = $derived(app.config?.tmdbConfigured !== false);

  let query = $state('');
  /** idle: nothing to search; loading: a search is under way; done; error */
  let status = $state(/** @type {'idle'|'loading'|'done'|'error'} */ ('idle'));
  /** The term the results (or the error) belong to. */
  let shownTerm = $state('');
  let results = $state(/** @type {any[]} */ ([]));
  let error = $state('');
  /** Numbers each search; an answer whose number is not the latest is ignored. */
  let latest = 0;
  /** The term of the latest search started (so Enter and the pause do not search twice). */
  let startedTerm = /** @type {string|null} */ (null);
  /** Numbers each answer shown, so a list refresh is credited only to the answer it followed. */
  let answerNo = 0;
  /** The list has been refreshed since the answer shown arrived (see ListView in add-one.js). */
  let checked = $state(true);

  /** Results being added (candidateKey). */
  const adding = new SvelteSet();
  /** The title shown in the confirmation; it goes once the title leaves the list. */
  let addedId = $state(/** @type {number|null} */ (null));
  const added = $derived(itemById(addedId));
  /** Numbers each tap (and add without a match); the confirmation shows the latest that was added. */
  let pickNo = 0;
  let shownPickNo = 0;

  let customOpen = $state(false);
  /** The title the "add without a match" form starts with. */
  let customTitle = $state('');

  /** @type {HTMLInputElement|undefined} */
  let searchInput = $state();
  /** @type {HTMLElement|undefined} */
  let confirmBox = $state();
  /** @type {{ focusTitle: () => void }|undefined} */
  let customForm = $state();

  const view = $derived(listIndex(app.items, { checked }));
  const shown = $derived(withListed(results, view));
  const term = $derived(searchTerm(query));

  /**
   * Refreshes the list once for the answer shown; when it worked, the list alone decides.
   * @returns {Promise<boolean>}
   */
  async function catchUp() {
    const forAnswer = answerNo;
    const ok = await refreshItems();
    if (ok && forAnswer === answerNo) checked = true;
    // The server's word stands in for the list meanwhile; say so rather than mislabel quietly.
    if (!ok) toast(() => t('add.catchUpFailed'), { kind: 'error' });
    return ok;
  }

  async function search(text) {
    const mine = ++latest;
    startedTerm = text;
    status = 'loading';
    try {
      const data = await api.get(`/api/tmdb/search?q=${encodeURIComponent(text)}`);
      if (mine !== latest) return;
      results = uniqueCandidates(Array.isArray(data?.results) ? data.results : []);
      answerNo++;
      checked = !needsRefresh(results, listIndex(app.items));
      if (!checked) catchUp();
      shownTerm = text;
      status = 'done';
    } catch (err) {
      if (mine !== latest) return;
      error = errorMessage(err);
      shownTerm = text;
      status = 'error';
    }
  }

  // Search after a pause in typing. Too short a query clears the results and drops any answer
  // still on its way.
  $effect(() => {
    if (!tmdbReady) return;
    const text = term;
    if (text === null) {
      latest++;
      startedTerm = null;
      status = 'idle';
      results = [];
      return;
    }
    const timer = setTimeout(() => {
      if (text !== startedTerm) search(text);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  });

  /** Enter searches at once; on a phone it also puts the keyboard away to show the results. */
  function searchNow(event) {
    event.preventDefault();
    if (term === null) return;
    if (term !== startedTerm || status === 'error') search(term);
    if (window.matchMedia('(pointer: coarse)').matches) searchInput?.blur();
  }

  function clearSearch() {
    query = '';
    searchInput?.focus();
  }

  async function pick(candidate) {
    const key = candidateKey(candidate);
    if (adding.has(key)) return;
    const mine = ++pickNo;
    adding.add(key);
    try {
      // Listed by the server only: let the list catch up first, then it decides. (If the refresh
      // fails, adding is tried; a duplicate then gets the "already on the list" notice.)
      if (candidate.existingId != null && !itemById(candidate.existingId)) await catchUp();
      const listed = listedId(candidate, listIndex(app.items, { checked: true }));
      if (listed !== null) openItem(listed);
      else await addOne(candidate, mine);
    } finally {
      adding.delete(key);
    }
  }

  /** Adds a search result; the confirmation shows it unless a later tap was added already. */
  async function addOne(candidate, mine) {
    const item = await addItem({ tmdbId: candidate.tmdbId, mediaType: candidate.mediaType });
    if (item) showAdded(item, mine);
    // Failed (the notice is up): it may have been added on another device; the list will say.
    else refreshItems();
  }

  async function showAdded(item, mine) {
    if (mine < shownPickNo) return;
    shownPickNo = mine;
    addedId = item.id;
    await tick();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    confirmBox?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }

  function openCustom() {
    customTitle = query.trim();
    customOpen = true;
  }

  function customAdded(item) {
    if (tmdbReady) {
      // The form closes; focus goes back to the search rather than being lost.
      customOpen = false;
      searchInput?.focus({ preventScroll: true });
    }
    showAdded(item, ++pickNo);
  }

  /** After Undo the confirmation is gone: focus the field this mode types into. */
  function afterUndo() {
    if (tmdbReady) searchInput?.focus();
    else customForm?.focusTitle();
  }

  onMount(() => {
    searchInput?.focus();
  });
</script>

<section class="add-one" aria-labelledby="add-one-heading">
  <h1 id="add-one-heading" class="sr-only">{t('add.one.heading')}</h1>

  {#if tmdbReady}
    <form class="search" role="search" onsubmit={searchNow}>
      <label class="sr-only" for="add-one-search">{t('add.one.searchLabel')}</label>
      <span class="search-icon" aria-hidden="true"><Icon name="search" /></span>
      <input
        id="add-one-search"
        class="input search-input"
        type="search"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="search"
        placeholder={t('add.one.searchPlaceholder')}
        bind:value={query}
        bind:this={searchInput}
      />
      <span class="search-end">
        {#if status === 'loading'}<span class="spinner spinner-sm" aria-hidden="true"></span>{/if}
        {#if query !== ''}
          <button type="button" class="icon-btn" aria-label={t('common.clear')} onclick={clearSearch}>
            <Icon name="x" />
          </button>
        {/if}
      </span>
    </form>
  {:else}
    <div class="notice">
      <span class="notice-icon" aria-hidden="true"><Icon name="info" /></span>
      <div>
        <h2 class="notice-title">{t('add.one.notConfiguredTitle')}</h2>
        <p class="notice-text">{t('add.one.notConfiguredBody')}</p>
      </div>
    </div>
  {/if}

  <p class="sr-only" role="status">{added ? t('add.one.addedTitle', { title: added.title }) : ''}</p>

  {#if added}
    <div class="confirm-slot" bind:this={confirmBox}>
      {#key added.id}
        <AddConfirm item={added} onundone={afterUndo} />
      {/key}
    </div>
  {/if}

  {#if tmdbReady}
    <div class="results" aria-busy={status === 'loading' ? 'true' : undefined}>
      {#if status === 'idle'}
        <div class="empty">
          <div class="empty-icon"><Icon name="search" /></div>
          <p class="empty-text">{t('add.one.idle')}</p>
        </div>
      {:else if status === 'error'}
        <div class="empty" role="alert">
          <div class="empty-icon"><Icon name="offline" /></div>
          <p class="empty-text">{error}</p>
          <button type="button" class="btn btn-secondary" onclick={() => term !== null && search(term)}>
            {t('common.retry')}
          </button>
        </div>
      {:else if status === 'loading' && shown.length === 0}
        <div class="searching" role="status">
          <span class="spinner" aria-hidden="true"></span>
          <span>{t('add.one.searching')}</span>
        </div>
      {:else if shown.length === 0}
        <div class="empty">
          <h2 class="empty-title">{t('add.one.noResults', { query: shownTerm })}</h2>
          <p class="empty-text">{t('add.one.noResultsHint')}</p>
        </div>
      {:else}
        <ul class="result-list" class:stale={status === 'loading' || term !== shownTerm} role="list" aria-label={t('add.one.results')}>
          {#each shown as candidate (candidateKey(candidate))}
            <li><ResultRow {candidate} onPick={pick} busy={adding.has(candidateKey(candidate))} /></li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  <div class="custom-slot">
    {#if !tmdbReady}
      <AddCustomForm bind:this={customForm} focus onadded={customAdded} />
    {:else if customOpen}
      <AddCustomForm initialTitle={customTitle} focus onadded={customAdded} />
    {:else}
      <button type="button" class="btn btn-quiet custom-open" onclick={openCustom}>
        <Icon name="plus" />
        <span>{t('add.custom.open')}</span>
      </button>
    {/if}
  </div>
</section>

<style>
  .add-one {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: var(--reading-max);
    min-height: var(--screen-h);
    margin-inline: auto;
    padding-block: var(--space-4) var(--space-6);
  }

  /* --- Search field --- */
  .search {
    position: relative;
  }
  .search-icon {
    --icon-size: var(--icon-md);
    position: absolute;
    inset-block: 0;
    left: var(--space-4);
    display: grid;
    place-items: center;
    color: var(--c-text-faint);
    pointer-events: none;
  }
  .search-input {
    min-height: calc(var(--touch-min) + var(--space-3));
    /* Room on the right for the spinner and the Clear button together. */
    padding-inline: calc(var(--space-4) + var(--icon-md) + var(--space-3))
      calc(var(--touch-min) + var(--icon-md) + var(--space-4));
    border-radius: var(--radius-pill);
    font-size: var(--text-lg);
  }
  /* The browser's own clear button would sit next to ours. */
  .search-input::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }
  /* The spinner (while searching) and the Clear button, side by side at the right. */
  .search-end {
    position: absolute;
    top: 50%;
    right: var(--space-1);
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--touch-min);
    transform: translateY(-50%);
  }

  /* --- TMDB not set up --- */
  .notice {
    display: flex;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .notice-icon {
    --icon-size: var(--icon-lg);
    color: var(--c-accent-text);
  }
  .notice-title {
    font-size: var(--text-lg);
  }
  .notice-text {
    margin-top: var(--space-1);
    color: var(--c-text-muted);
  }

  .confirm-slot {
    scroll-margin-top: calc(var(--chrome-top) + var(--space-3));
  }

  /* --- Results --- */
  .result-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0 calc(-1 * var(--space-2));
    transition: opacity var(--dur-2) ease;
  }
  /* The previous results while the next search runs. */
  .result-list.stale {
    opacity: 0.6;
  }

  .searching {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-7) var(--space-4);
    color: var(--c-text-muted);
    font-size: var(--text-sm);
  }

  .empty-title {
    font-size: var(--text-lg);
    overflow-wrap: anywhere;
  }

  .custom-slot {
    display: flex;
    flex-direction: column;
  }
  .custom-open {
    align-self: center;
    white-space: normal;
    text-align: center;
    line-height: var(--leading-snug);
  }

  @media (min-width: 900px) {
    .add-one {
      padding-top: var(--space-6);
    }
  }
</style>
