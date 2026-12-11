<!--
  The fix-match dialog: search TMDB (prefilled with the title) and pick the right result; the
  title's TMDB data is replaced and the owner's note, tags and premise stay (rematchItem).
  Open while ui.rematchItemId names a title on the list; nested over the detail sheet, or in the
  item menu's place (hand-over).

  The search field takes focus on opening only with a fine pointer (mouse, trackpad): on a phone
  the keyboard would cover the prefilled results. While a new search runs, the previous results
  stay dimmed and cannot be picked.

  Typing searches after a 300 ms pause; an answer to an older query is ignored. Picking a result
  that is another entry on the list fails with the "already on the list" notice (409 duplicate,
  shown by rematchItem) and the dialog stays open; on success it closes with a notice.
-->
<script>
  import { untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import ResultRow from './ResultRow.svelte';
  import { t, rematchItem, toast, errorMessage } from '../lib/state.svelte.js';
  import { ui, itemById, closeRematch } from '../lib/ui.svelte.js';
  import { api } from '../lib/api.js';
  import { MIN_QUERY, SEARCH_DEBOUNCE_MS } from '../lib/add-one.js';


  const item = $derived(itemById(ui.rematchItemId));
  // The last title shown, so the heading stays put while the sheet animates closed.
  let last = null;
  const shown = $derived((last = item ?? last));
  const openId = $derived(item?.id ?? null);

  const uid = $props.id();
  const finePointer = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

  let query = $state('');
  /** @type {{ status: 'idle'|'loading'|'done'|'failed', results: any[], error: string }} */
  let search = $state({ status: 'idle', results: [], error: '' });
  /** Per title id, the candidate being applied (by key) while rematchItem runs: closing and
      opening the dialog for another title meanwhile leaves that one free. */
  const picking = new SvelteMap();
  const keyOf = (candidate) => `${candidate.mediaType}:${candidate.tmdbId}`;

  let timer = null;
  let seq = 0; // bumped by every new search and on close; an answer with an older number is dropped

  function cancel() {
    clearTimeout(timer);
    timer = null;
    seq++;
  }

  /** Searches for the query after `delay` ms, replacing any search planned or running. */
  function schedule(delay) {
    cancel();
    const q = query.trim();
    if (q.length < MIN_QUERY) {
      search = { status: 'idle', results: [], error: '' };
      return;
    }
    const n = seq;
    search = { ...search, status: 'loading' }; // the old results stay until the new ones arrive
    timer = setTimeout(() => run(q, n), delay);
  }

  async function run(q, n) {
    try {
      const data = await api.get(`/api/tmdb/search?q=${encodeURIComponent(q)}`);
      if (n !== seq) return;
      search = { status: 'done', results: Array.isArray(data?.results) ? data.results : [], error: '' };
    } catch (err) {
      if (n !== seq) return;
      search = { status: 'failed', results: [], error: errorMessage(err) };
    }
  }

  // Opening for a title: prefill with its title and search at once. Closing: drop what is pending.
  $effect(() => {
    const id = openId;
    if (id === null) {
      cancel();
      return;
    }
    untrack(() => {
      query = itemById(id)?.title ?? '';
      search = { status: 'idle', results: [], error: '' };
      schedule(0);
    });
    return cancel;
  });

  const isCurrent = (candidate) =>
    shown !== null && candidate.tmdbId === shown.tmdbId && candidate.mediaType === shown.mediaType;

  async function pick(candidate) {
    if (openId === null || picking.has(openId)) return;
    const id = openId;
    picking.set(id, keyOf(candidate));
    const updated = await rematchItem(id, { tmdbId: candidate.tmdbId, mediaType: candidate.mediaType });
    picking.delete(id);
    if (!updated) return; // the notice is shown; stay open to pick another
    if (ui.rematchItemId === id) closeRematch();
    toast(() => t('detail.rematched', { title: updated.title }));
  }

  /**
   * Escape does what it does anywhere else in the sheet (close it, or when it is already closing,
   * the sheet below) instead of the search field's own Escape, which wipes the prefilled title.
   */
  function onSearchKeydown(event) {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.currentTarget.closest('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }));
  }

  function onSubmit(event) {
    event.preventDefault();
    schedule(0);
  }
</script>

<Sheet open={item !== null} title={shown ? t('detail.rematchTitle', { title: shown.title }) : ''} onclose={closeRematch}>
  {#if shown}
    <p class="hint text-muted">{t('detail.rematchHint')}</p>

    <form class="search" role="search" onsubmit={onSubmit}>
      <label class="sr-only" for="{uid}-q">{t('detail.searchLabel')}</label>
      <span class="search-icon" aria-hidden="true"><Icon name="search" /></span>
      <!-- The dialog is a <dialog> (in Sheet), where autofocus is the way to pick the first field. -->
      <!-- svelte-ignore a11y_autofocus -->
      <input
        id="{uid}-q"
        class="input"
        type="search"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="search"
        placeholder={t('detail.searchLabel')}
        autofocus={finePointer}
        bind:value={query}
        oninput={(event) => {
          query = event.currentTarget.value;
          schedule(SEARCH_DEBOUNCE_MS);
        }}
        onkeydown={onSearchKeydown}
      />
    </form>

    <div class="results" aria-busy={search.status === 'loading' ? 'true' : undefined}>
      {#if search.status === 'idle'}
        <p class="status text-faint" role="status">{t('detail.searchShort')}</p>
      {:else if search.status === 'failed'}
        <div class="status failed" role="alert">
          <p>{search.error}</p>
          <button type="button" class="btn btn-secondary" onclick={() => schedule(0)}>{t('common.retry')}</button>
        </div>
      {:else if search.results.length > 0}
        <ul class="list" class:stale={search.status === 'loading'} inert={search.status === 'loading'} role="list">
          {#each search.results as candidate (candidate.mediaType + candidate.tmdbId)}
            <li>
              <!-- The current match is ticked; "On your list" would only repeat that it is this title. -->
              <ResultRow
                candidate={isCurrent(candidate) ? { ...candidate, existingId: null } : candidate}
                onPick={() => pick(candidate)}
                busy={openId !== null && picking.get(openId) === keyOf(candidate)}
                selected={isCurrent(candidate)}
              />
            </li>
          {/each}
        </ul>
      {:else if search.status === 'loading'}
        <p class="status text-faint" role="status">
          <span class="spinner spinner-sm" aria-hidden="true"></span>{t('common.loading')}
        </p>
      {:else}
        <p class="status text-faint" role="status">{t('common.noResults')}</p>
      {/if}
    </div>
  {/if}
</Sheet>

<style>
  .hint {
    margin-bottom: var(--space-4);
    font-size: var(--text-sm);
  }

  .search {
    position: relative;
  }
  .search-icon {
    --icon-size: var(--icon-md);
    position: absolute;
    top: 50%;
    left: var(--space-4);
    transform: translateY(-50%);
    color: var(--c-text-faint);
    pointer-events: none;
  }
  .search .input {
    padding-left: calc(var(--space-4) + var(--icon-md) + var(--space-3));
  }

  .results {
    margin-top: var(--space-3);
    min-height: var(--space-8);
  }
  .list {
    display: grid;
    gap: var(--space-1);
    margin: 0 calc(-1 * var(--space-2));
    transition: opacity var(--dur-2) ease;
  }
  .list.stale {
    opacity: 0.55;
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-4) 0;
    font-size: var(--text-sm);
  }
  .failed {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    color: var(--c-text-muted);
  }
</style>
