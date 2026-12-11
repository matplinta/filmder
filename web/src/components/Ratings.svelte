<!--
  The detail sheet's ratings, under the facts line: "IMDb ★ 8.7   Rotten Tomatoes 83%   TMDB ★ 8.2",
  only those the title has, in that order; nothing at all when it has none. Each is a quiet name
  and the score in the main text colour; the row wraps between ratings, never inside one (all
  three fit on one line on a 390px phone). Screen readers hear each as a whole sentence
  ("IMDb rating 8.7 out of 10"); the visible text is hidden from them. The Browse card shows the
  same ratings in short, a mark instead of the name (Card.svelte, RatingIcon.svelte).

  Props:
    item  the title (an Item); imdbRating, rtScore and rating may be missing (an older server)
-->
<script>
  import { app, t } from '../lib/state.svelte.js';
  import { ratingsRow, RATING_LABELS } from '../lib/format.js';

  let { item } = $props();

  /** Per source: the visible name, and whether the score is out of 10 (★). */
  const SOURCES = {
    imdb: { name: 'detail.ratingImdb', star: true },
    rt: { name: 'detail.ratingRt', star: false },
    tmdb: { name: 'detail.ratingTmdb', star: true },
  };

  const rows = $derived(item ? ratingsRow(item, app.lang) : []);
</script>

{#if rows.length > 0}
  <ul class="ratings" role="list" aria-label={t('ratings.list')}>
    {#each rows as row (row.source)}
      {@const source = SOURCES[row.source]}
      <li class="rating">
        <span aria-hidden="true"><span class="name">{t(source.name)}</span>{' '}{#if source.star}<span class="star">★</span>{/if}<span class="value">{row.text}</span></span>
        <span class="sr-only">{t(RATING_LABELS[row.source], { n: row.value })}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .ratings {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    margin: var(--space-2) 0 0;
    padding: 0;
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
    list-style: none;
  }
  .rating {
    white-space: nowrap;
  }
  .name {
    color: var(--c-text-muted);
  }
  .star {
    margin-right: 0.2em;
    color: var(--c-star);
  }
  .value {
    color: var(--c-text);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }
</style>
