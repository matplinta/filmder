<!--
  What Browse shows instead of cards.
    kind 'none'        nothing on the list at all: a link to Add
    kind 'allWatched'  everything on the list is watched: a link to Add
    kind 'noMatch'     the filters hide every title to watch: clear them, or change them

  Props:
    kind       'none' | 'allWatched' | 'noMatch'
    hidden     for 'noMatch': how many titles to watch the filters hide
    onclear    for 'noMatch': clear the filters
    onfilters  for 'noMatch': open the filter sheet
-->
<script>
  import Icon from './Icon.svelte';
  import { t } from '../lib/state.svelte.js';

  let { kind, hidden = 0, onclear, onfilters } = $props();
</script>

<div class="empty">
  {#if kind === 'noMatch'}
    <div class="empty-icon"><Icon name="filter" /></div>
    <h1 class="empty-title">{t('browse.noMatch.title')}</h1>
    <p class="empty-text">{t('browse.noMatch.text', { n: hidden })}</p>
    <div class="buttons">
      <button type="button" class="btn btn-primary" onclick={() => onclear?.()}>
        <Icon name="x" />{t('browse.noMatch.clear')}
      </button>
      <button type="button" class="btn btn-quiet" aria-haspopup="dialog" onclick={() => onfilters?.()}>
        {t('browse.noMatch.change')}
      </button>
    </div>
  {:else}
    <div class="empty-icon"><Icon name={kind === 'allWatched' ? 'check' : 'film'} /></div>
    <h1 class="empty-title">{t(kind === 'allWatched' ? 'browse.empty.allWatchedTitle' : 'browse.empty.title')}</h1>
    <p class="empty-text">{t(kind === 'allWatched' ? 'browse.empty.allWatchedText' : 'browse.empty.text')}</p>
    <a class="btn btn-primary" href="#/add"><Icon name="add" />{t('browse.empty.add')}</a>
  {/if}
</div>

<style>
  .empty {
    height: 100%;
  }
  .buttons {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
  }
</style>
