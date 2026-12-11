<!--
  The Browse filters: type (all / films / series), genres and tags, as chips. Every change applies
  at once (the cards behind follow); the main button shows how many titles match and closes.

  Props:
    open      bindable; the sheet is open
    filters   the current filters { type, genres, tags }
    count     how many titles to watch match them
    onchange  (filters) => void   a new filters object after each change
-->
<script>
  import Sheet from './Sheet.svelte';
  import { app, t } from '../lib/state.svelte.js';
  import { availableGenres, availableTags } from '../lib/pile.js';
  import { genreName } from '../lib/genres.js';
  import {
    activeFilterCount, genreChoices, genreChips, tagChoices, toggleGenre, toggleTag, hasTag,
  } from '../lib/browse-nav.js';

  let { open = $bindable(false), filters, count, onchange } = $props();

  const TYPES = [
    { value: 'all', label: 'browse.filter.all' },
    { value: 'movie', label: 'browse.filter.movies' },
    { value: 'tv', label: 'browse.filter.series' },
  ];

  const uid = $props.id();

  /** Genres on the list (and any still selected, even without a name), by name. */
  const genres = $derived(
    genreChips(
      genreChoices(availableGenres(app.items), filters.genres),
      filters.genres,
      (id) => genreName(id, app.lang),
      (id) => t('browse.filter.unknownGenre', { id }),
      app.lang,
    ),
  );
  const tags = $derived(tagChoices(availableTags(app.items), filters.tags));
  const active = $derived(activeFilterCount(filters));

  function change(fields) {
    onchange?.({ type: filters.type, genres: [...filters.genres], tags: [...filters.tags], ...fields });
  }
</script>

<Sheet bind:open title={t('browse.filters')}>
  <h3 class="section-title" id="{uid}-type">{t('browse.filter.type')}</h3>
  <div class="segmented type" role="group" aria-labelledby="{uid}-type">
    {#each TYPES as type (type.value)}
      <button type="button" aria-pressed={filters.type === type.value} onclick={() => change({ type: type.value })}>
        {t(type.label)}
      </button>
    {/each}
  </div>

  {#if genres.length}
    <h3 class="section-title" id="{uid}-genres">{t('browse.filter.genres')}</h3>
    <div class="chips" role="group" aria-labelledby="{uid}-genres">
      {#each genres as genre (genre.id)}
        <button
          type="button"
          class="chip"
          aria-pressed={filters.genres.includes(genre.id)}
          onclick={() => change({ genres: toggleGenre(filters.genres, genre.id) })}
        >{genre.name}</button>
      {/each}
    </div>
  {/if}

  <h3 class="section-title" id="{uid}-tags">{t('field.tags')}</h3>
  {#if tags.length}
    <div class="chips" role="group" aria-labelledby="{uid}-tags">
      {#each tags as tag (tag)}
        <button
          type="button"
          class="chip"
          aria-pressed={hasTag(filters.tags, tag)}
          onclick={() => change({ tags: toggleTag(filters.tags, tag) })}
        >{tag}</button>
      {/each}
    </div>
  {:else}
    <p class="hint">{t('browse.filter.noTags')}</p>
  {/if}

  <div class="sheet-actions">
    <!-- In the row that stays in view, so it is seen next to the dimmed button. -->
    <p class="none" class:shown={count === 0} aria-live="polite">
      {count === 0 ? t('browse.filter.none') : ''}
    </p>
    <button type="button" class="btn btn-secondary" disabled={active === 0} onclick={() => change({ type: 'all', genres: [], tags: [] })}>
      {t('browse.filter.clear')}
    </button>
    <button type="button" class="btn btn-primary" disabled={count === 0} onclick={() => (open = false)}>
      {t('browse.filter.show', { n: count })}
    </button>
  </div>
</Sheet>

<style>
  .type {
    display: flex;
    width: 100%;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .hint {
    color: var(--c-text-faint);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }

  /* Empty, it takes no room in the row but stays a live region, so the message is announced. */
  .none {
    position: absolute;
  }
  .none.shown {
    position: static;
    flex-basis: 100%;
    color: var(--c-danger);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }
</style>
