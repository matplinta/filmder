<!--
  The List screen's empty states (lib/list-view.js decides which):
    kind 'list'    nothing on the list at all → a link to Add
    kind 'search'  the search matches nothing in this switch position → clear the search, and,
                   when other positions have matches, show them all
    kind 'status'  no search, nothing in this position (everything watched / nothing watched yet)

  Props:
    kind           'list' | 'search' | 'status'
    status         the switch position ('towatch' | 'watched' | 'all')
    query          the search text (kind 'search')
    matches        how many titles match the search in all positions (kind 'search')
    onclear        clears the search (kind 'search')
    onshowall      switches to All (kind 'search')
    onshowtowatch  switches to To watch (kind 'status' on Watched)
-->
<script>
  import { t } from '../lib/state.svelte.js';
  import Icon from './Icon.svelte';

  let { kind, status = 'towatch', query = '', matches = 0, onclear, onshowall, onshowtowatch } = $props();

  const searchText = $derived(
    status === 'all' || matches === 0
      ? t('list.noMatch', { query: query.trim() })
      : t(`list.noMatch.${status}`, { query: query.trim() }),
  );
</script>

<div class="empty">
  {#if kind === 'list'}
    <div class="empty-icon"><Icon name="film" /></div>
    <h2 class="empty-title">{t('list.emptyTitle')}</h2>
    <p class="empty-text">{t('list.emptyText')}</p>
    <a class="btn btn-primary" href="#/add"><Icon name="add" />{t('list.addTitles')}</a>
  {:else if kind === 'search'}
    <div class="empty-icon"><Icon name="search" /></div>
    <h2 class="empty-title">{t('common.noResults')}</h2>
    <p class="empty-text">{searchText}</p>
    <div class="actions">
      <button type="button" class="btn btn-primary" onclick={onclear}><Icon name="x" />{t('list.clearSearch')}</button>
      {#if status !== 'all' && matches > 0}
        <button type="button" class="btn btn-secondary" onclick={onshowall}>{t('list.showMatches', { n: matches })}</button>
      {/if}
    </div>
  {:else if status === 'watched'}
    <div class="empty-icon"><Icon name="eye" /></div>
    <h2 class="empty-title">{t('list.noneWatchedTitle')}</h2>
    <p class="empty-text">{t('list.noneWatchedText')}</p>
    <button type="button" class="btn btn-secondary" onclick={onshowtowatch}>{t('list.showToWatch')}</button>
  {:else}
    <div class="empty-icon"><Icon name="check" /></div>
    <h2 class="empty-title">{t('list.allWatchedTitle')}</h2>
    <p class="empty-text">{t('list.allWatchedText')}</p>
    <a class="btn btn-primary" href="#/add"><Icon name="add" />{t('list.addTitles')}</a>
  {/if}
</div>

<style>
  .empty {
    min-height: calc(var(--screen-h) / 2);
  }
  .empty-text {
    overflow-wrap: anywhere;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .actions .btn {
    margin-top: 0;
  }
</style>
