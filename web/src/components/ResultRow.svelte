<!--
  One TMDB search result, as listed by Add one, Add many and the fix-match dialog: a small poster,
  the title, the original title when it differs, the year and the type, and "On your list" when
  the title is already on the list. The whole row is one button. A missing year, original title
  or poster leaves its place out (the poster shows its placeholder).

  Props:
    candidate  { tmdbId, mediaType, title, originalTitle, year, posterPath, overview, popularity,
                 existingId }, as GET /api/tmdb/search and POST /api/tmdb/resolve return them
    onPick     called with the candidate when the row is tapped
    busy       disables the row and shows progress (e.g. while it is being added)
    selected   marks it as the chosen one (e.g. the match picked in Add many); aria-pressed="true"

  Usage:
    {#each results as candidate (candidate.mediaType + candidate.tmdbId)}
      <ResultRow {candidate} onPick={add} busy={adding === candidate} />
    {/each}
-->
<script>
  import Poster from './Poster.svelte';
  import Icon from './Icon.svelte';
  import { app, t } from '../lib/state.svelte.js';
  import { titleLang } from '../lib/format.js';
  import { trimmedText, yearOf } from '../lib/detail-info.js';

  let { candidate, onPick, busy = false, selected = false } = $props();

  const text = trimmedText;
  const title = $derived(text(candidate.title) ?? '');
  const original = $derived.by(() => {
    const value = text(candidate.originalTitle);
    return value && value.toLocaleLowerCase() !== title.toLocaleLowerCase() ? value : null;
  });
  const year = $derived(yearOf(candidate));
  const type = $derived(
    candidate.mediaType === 'movie' || candidate.mediaType === 'tv' ? t(`type.${candidate.mediaType}`) : null,
  );
  const onList = $derived(candidate.existingId != null);
</script>

<button
  type="button"
  class="result"
  class:selected
  aria-pressed={selected ? 'true' : undefined}
  aria-busy={busy ? 'true' : undefined}
  disabled={busy}
  onclick={() => onPick?.(candidate)}
>
  <span class="thumb">
    <Poster path={candidate.posterPath ?? null} size="w92" {title} />
  </span>

  <span class="text">
    <span class="title" lang={titleLang(candidate, app.lang)}>{title}</span>
    {#if original}<span class="original">{original}</span>{/if}
    {#if year || type || onList}
      <span class="meta">
        {#if year}<span class="tabular">{year}</span>{/if}
        {#if year && type}<span aria-hidden="true">·</span>{/if}
        {#if type}<span>{type}</span>{/if}
        {#if onList}<span class="badge">{t('common.onYourList')}</span>{/if}
      </span>
    {/if}
  </span>

  <span class="end">
    {#if busy}
      <span class="spinner spinner-sm" aria-hidden="true"></span>
      <span class="sr-only">{t('common.loading')}</span>
    {:else if selected}
      <Icon name="check" />
    {/if}
  </span>
</button>

<style>
  .result {
    display: grid;
    grid-template-columns: var(--space-7) minmax(0, 1fr) var(--icon-lg);
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: var(--touch-min);
    padding: var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--c-text);
    text-align: start;
    transition: background-color var(--dur-1) ease, border-color var(--dur-1) ease;
  }
  @media (hover: hover) {
    .result:hover {
      background: var(--c-surface-2);
    }
  }
  .result:disabled {
    cursor: progress;
  }
  .result.selected {
    border-color: var(--c-accent-line);
    background: var(--c-accent-soft);
  }

  .thumb {
    --poster-radius: var(--radius-sm);
    display: block;
    width: var(--space-7);
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: calc(var(--space-1) / 2);
    min-width: 0;
  }
  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-weight: var(--weight-semibold);
    line-height: var(--leading-snug);
    overflow-wrap: anywhere;
  }
  .original {
    overflow: hidden;
    color: var(--c-text-muted);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin-top: calc(var(--space-1) / 2);
    color: var(--c-text-faint);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }

  .end {
    display: grid;
    place-items: center;
    color: var(--c-accent-text);
  }
</style>
