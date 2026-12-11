<!--
  One title on the Browse screen: poster, title and year, facts with every rating the title has
  (a source's mark and the score each, RatingIcon), genres, tags, a description (the
  TMDB overview, or the owner's one-liner when there is none) and the buttons Watched, Info and
  More. Fills the height it is given. The owner's note is in the detail sheet, not here.

  Phones: the poster runs edge to edge at the top, takes whatever height the text leaves, and
  fades into the page under the title. Desktop (≥ 900px): the whole poster beside the text, the
  card no wider than --card-max.

  A tap anywhere on the card (outside its buttons) opens the title, like Info.
  Each control carries data-control (open, watched, info, more), so Browse can put keyboard focus
  on the same control of the next card.

  Props:
    item       the title (an Item)
    onOpen     (item, control) => void   card tapped ('open') or Info ('info')
    onMenu     (item) => void   More
    onWatched  (item) => void   Watched
-->
<script>
  import Poster from './Poster.svelte';
  import Icon from './Icon.svelte';
  import RatingIcon from './RatingIcon.svelte';
  import { app, t } from '../lib/state.svelte.js';
  import { cardSummary, cardSummaryLang, factsLine, ratingsRow, RATING_LABELS, titleLang } from '../lib/format.js';
  import { genreName } from '../lib/genres.js';
  import { splitTags } from '../lib/browse-nav.js';

  let { item, onOpen, onMenu, onWatched } = $props();

  const MAX_TAGS = 4;
  const LONG_TITLE = 36; // characters; longer titles get a smaller size

  const titleId = $props.id();
  const year = $derived(Number.isInteger(item.year) ? item.year : null);
  const facts = $derived(factsLine(item, t));
  // Every rating the title has (IMDb, Rotten Tomatoes, TMDB), as shown ("8,4" in Polish).
  const ratings = $derived(ratingsRow(item, app.lang));
  const genres = $derived(item.genres.map((id) => genreName(id, app.lang)).filter(Boolean));
  const tags = $derived(splitTags(item.tags, MAX_TAGS));
  const summary = $derived(cardSummary(item, app.lang));
  const long = $derived(item.title.length > LONG_TITLE);
</script>

<article class="card" aria-labelledby={titleId}>
  <!-- Covers the whole card under the buttons, so a tap anywhere opens the title. -->
  <button type="button" class="open" data-control="open" aria-labelledby={titleId} onclick={() => onOpen?.(item, 'open')}></button>

  <div class="art">
    <!-- Loaded at once: Browse renders only the current card and its neighbours, so the ones
         beside it are ready before a swipe. -->
    <Poster path={item.posterPath} size="w500" title={item.title} eager />
  </div>

  <div class="body">
    <!-- The text gives way on short cards (the container steps below); the buttons never do. -->
    <div class="info">
      <h2 class="title" class:long id={titleId} lang={titleLang(item, app.lang)}>
        {item.title}{#if year}{' '}<span class="year">{year}</span>{/if}
      </h2>

      <!-- The facts, then the ratings on the same line: each is the source's mark and the score,
           read as "IMDb rating 8.4 out of 10". When the line cannot hold both, the ratings move
           to the next line together. -->
      {#if facts.length || ratings.length}
        <div class="meta">
          {#if facts.length}
            <p class="facts">
              {#each facts as part, i (i)}
                {#if i > 0}<span class="sep" aria-hidden="true">·</span>{/if}
                <span>{part}</span>
              {/each}
            </p>
          {/if}
          {#if ratings.length}
            <ul class="ratings" role="list" aria-label={t('ratings.list')}>
              {#each ratings as row (row.source)}
                <li class="rating">
                  <RatingIcon source={row.source} />
                  <span class="score" aria-hidden="true">{row.text}</span>
                  <span class="sr-only">{t(RATING_LABELS[row.source], { n: row.value })}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}

      {#if genres.length}
        <p class="genres">{genres.join(' · ')}</p>
      {/if}

      {#if tags.shown.length}
        <ul class="tags" role="list">
          {#each tags.shown as tag (tag)}
            <li class="tag">{tag}</li>
          {/each}
          {#if tags.extra}
            <li class="tag extra">
              <span aria-hidden="true">{t('browse.moreTags', { n: tags.extra })}</span>
              <span class="sr-only">{t('browse.moreTagsLabel', { n: tags.extra })}</span>
            </li>
          {/if}
        </ul>
      {/if}

      {#if summary}
        <p class="summary" lang={cardSummaryLang(item, app.lang)}>{summary}</p>
      {/if}
    </div>

    <div class="actions">
      <button type="button" class="btn btn-secondary watched" data-control="watched" aria-label={t('common.markWatched')} onclick={() => onWatched?.(item)}>
        <Icon name="check" />{t('common.watched')}
      </button>
      <button type="button" class="icon-btn round" data-control="info" aria-label={t('common.info')} onclick={() => onOpen?.(item, 'info')}>
        <Icon name="info" />
      </button>
      <button type="button" class="icon-btn round" data-control="more" aria-label={t('common.more')} aria-haspopup="dialog" onclick={() => onMenu?.(item)}>
        <Icon name="more" />
      </button>
    </div>
  </div>
</article>

<style>
  /*
   * Phone layout, top to bottom: the poster (grows into whatever is left, at least 22% of the
   * card), the text (its natural height; it may shrink and clip only as a last resort) and the
   * buttons (fixed size, always whole). The container-height steps further down take text away
   * line by line. The description is usually a TMDB overview, which can run to thousands of
   * characters, so its clamp (six lines on a tall phone card, fewer on shorter ones) is what sets
   * its height. The steps are written in rem, like the text, so a larger browser text size moves
   * them with it. Each text block has a fixed line height and a line clamp (and the tag list a
   * whole-row limit), so what the steps take away goes a whole line at a time.
   *
   * Below the last step the text block clips at its bottom edge, which can cut the description's
   * last line. Measured on a 390px wide card with the worst case (a 54-character title, a series
   * with 12 seasons and all three ratings, six long tags, a description that fills its clamp),
   * the text fits whole on cards at least this tall:
   *   text size   100%    125%    150%    200%
   *   card        235px   300px   340px   420px
   * (270, 306 and 375px at 125, 150 and 200% for a title without ratings). At 100% the ratings
   * share the facts line; from 125% they wrap to a line of their own, which costs the extra
   * height. The buttons stay whole at every size.
   */
  .card {
    /* One row of tags: a line of small text plus the tag's 2px padding above and below. */
    --tag-h: calc(var(--text-sm) * var(--leading-snug) + var(--space-1));
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    container: card / size;
  }

  /* The tap target behind the buttons; its focus ring outlines the card. */
  .open {
    position: absolute;
    inset: 0;
    z-index: var(--z-raised);
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    cursor: pointer;
  }
  .open:focus-visible {
    outline-offset: -4px;
    border-radius: var(--radius-lg);
  }

  /* --- Poster: edge to edge, as tall as the text allows, fading into the page --- */
  .art {
    --poster-radius: 0;
    /* Opaque to half way, then a quick fade that is complete where the title starts (the text
       overlaps the poster's last --space-6). The mask only reads the alpha. */
    --fade: linear-gradient(
      to bottom,
      var(--c-bg) 50%,
      color-mix(in srgb, var(--c-bg) 40%, transparent) 75%,
      transparent calc(100% - var(--space-6))
    );
    position: relative;
    flex: 1 1 0;
    min-height: 22cqh;
    max-height: 150cqw;
    -webkit-mask-image: var(--fade);
    mask-image: var(--fade);
  }
  .art :global(.poster) {
    height: 100%;
    aspect-ratio: auto;
    box-shadow: none;
  }
  /* Taller than wide crops: keep the upper part, where faces and key art usually are. */
  .art :global(.poster img) {
    object-position: 50% 25%;
  }

  /* --- Text and buttons --- */
  .body {
    position: relative;
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    min-height: 0;
    margin-top: calc(-1 * var(--space-6));
    pointer-events: none; /* taps fall through to .open, except on the buttons */
  }

  .info {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    gap: var(--space-2);
    min-height: 0;
    overflow: hidden;
    padding: 0 calc(var(--gutter) + var(--safe-right)) 0 calc(var(--gutter) + var(--safe-left));
  }
  /* Blocks keep their clamped height; none is squeezed into a half line. */
  .info > * {
    flex: none;
  }

  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-size: var(--text-2xl);
    line-height: var(--leading-tight);
    letter-spacing: var(--tracking-tight);
    overflow-wrap: anywhere;
  }
  .title.long {
    -webkit-line-clamp: 3;
    line-clamp: 3;
    font-size: var(--text-xl);
  }
  .year {
    margin-left: 0.15em;
    color: var(--c-text-faint);
    font-weight: var(--weight-medium);
    font-size: 0.72em;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }

  /* The facts and the ratings: one line when both fit (the rating marks are 1em, inside the line
     height). Otherwise the ratings go to the next line as one unit; only a group wider than a
     whole line (very large text) wraps between ratings, never inside one. The facts are never
     cut to make room. */
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
  }
  .facts {
    display: flex;
    flex: 0 1 auto;
    align-items: baseline;
    gap: 0 var(--space-2);
    max-width: 100%;
    overflow: hidden;
    color: var(--c-text-muted);
    white-space: nowrap;
  }
  .sep {
    color: var(--c-text-faint);
  }
  .ratings {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-3);
    max-width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rating {
    display: flex;
    align-items: center;
    gap: 0.3em;
    white-space: nowrap;
  }
  .score {
    color: var(--c-text);
    font-weight: var(--weight-medium);
    font-variant-numeric: tabular-nums;
  }

  .genres {
    overflow: hidden;
    color: var(--c-text-faint);
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* At most two rows of tags; a further row is hidden whole (the limit falls inside the gap). */
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    max-height: calc(2 * var(--tag-h) + 1.5 * var(--space-1));
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }
  .tag.extra {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--c-line-strong);
    color: var(--c-text-faint);
    font-variant-numeric: tabular-nums;
  }

  .summary {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    overflow: hidden;
    color: var(--c-text-muted);
    font-size: var(--text-md);
    line-height: var(--leading-normal);
  }

  .actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) calc(var(--gutter) + var(--safe-right)) var(--space-4) calc(var(--gutter) + var(--safe-left));
  }
  .actions button {
    position: relative;
    z-index: calc(var(--z-raised) + 1);
    pointer-events: auto;
  }
  .watched {
    flex: 1;
  }
  .round {
    border: 1px solid var(--c-line);
    background: var(--c-surface-2);
    color: var(--c-text);
  }
  @media (hover: hover) {
    .round:hover {
      background: var(--c-surface-3);
    }
  }

  /* --- Short cards: less text, a step at a time, so the poster keeps room and nothing is cut --- */
  @container card (max-height: 37.5rem) {
    .summary {
      -webkit-line-clamp: 3;
      line-clamp: 3;
    }
  }
  @container card (max-height: 32.5rem) {
    .title,
    .title.long {
      -webkit-line-clamp: 2;
      line-clamp: 2;
      font-size: var(--text-xl);
    }
    .tags {
      max-height: calc(var(--tag-h) + var(--space-1) / 2);
    }
    .summary {
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
  }
  @container card (max-height: 21.25rem) {
    .genres {
      display: none;
    }
    .summary {
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }
  }

  /* --- Desktop: the whole poster beside the text --- */
  @media (min-width: 900px) {
    .card {
      flex-direction: row;
      align-items: center;
      gap: var(--space-7);
      max-width: var(--card-max);
      margin-inline: auto;
      padding: var(--space-6) 0 var(--space-7);
    }
    .open {
      border-radius: var(--radius-lg);
    }
    .art {
      --poster-radius: var(--radius-lg);
      flex: none;
      /* As tall as the card, but never more than half its width, so the text keeps a readable
         column in a narrow window. */
      width: min(100cqh * 2 / 3, 50cqw);
      height: auto;
      min-height: 0;
      max-height: none;
      aspect-ratio: 2 / 3;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-poster);
      -webkit-mask-image: none;
      mask-image: none;
    }
    .art :global(.poster img) {
      object-position: 50% 50%;
    }
    .body {
      flex: 1;
      min-width: 0;
      max-width: var(--reading-max);
      max-height: 100%;
      margin-top: 0;
    }
    .info {
      gap: var(--space-3);
      padding: 0;
    }
    .title {
      -webkit-line-clamp: 3;
      line-clamp: 3;
      font-size: var(--text-3xl);
    }
    .title.long {
      font-size: var(--text-2xl);
    }
    .genres {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      white-space: normal;
    }
    .summary {
      -webkit-line-clamp: 8;
      line-clamp: 8;
      font-size: var(--text-lg);
    }
    .actions {
      padding: var(--space-5) 0 0;
    }
    .watched {
      flex: none;
      min-width: 12rem;
    }

    /* Windows that are not very tall (heights of the card's content box). */
    @container card (max-height: 37.5rem) {
      .summary {
        -webkit-line-clamp: 5;
        line-clamp: 5;
      }
    }
    @container card (max-height: 30rem) {
      .summary {
        -webkit-line-clamp: 3;
        line-clamp: 3;
      }
    }
  }
</style>
