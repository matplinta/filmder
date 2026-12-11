<!--
  The detail sheet: everything about one title. Large poster, title (in the sheet's heading),
  original title when different, year and facts, the ratings (IMDb, Rotten Tomatoes and TMDB:
  Ratings), a "watched" mark, genres, tags, the owner's note and premise, the full overview, director or creator, the cast (up to six, with portraits and the
  characters they play: CastList), where to watch, links to TMDB, IMDb and Rotten Tomatoes (the title's page, or a search), and the actions: the Watched toggle and Edit (at the bottom), Find in Radarr or Sonarr,
  Fix match and Delete.

  Open while ui.itemId (the route #/item/<id>) names a title on the list. The route is its history
  entry, so the sheet uses closeOnBack={false}; closing it calls closeItem(), which steps back.
  Edit and Fix match open their dialogs nested on top of this sheet. Delete is immediate
  (removeItem shows the notice with Undo) and closes the sheet.
-->
<script>
  import { SvelteSet } from 'svelte/reactivity';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import Poster from './Poster.svelte';
  import DetailWhereToWatch from './DetailWhereToWatch.svelte';
  import CastList from './CastList.svelte';
  import Ratings from './Ratings.svelte';
  import { app, t, setWatched, removeItem } from '../lib/state.svelte.js';
  import { ui, itemById, closeItem, openEdit, openRematch } from '../lib/ui.svelte.js';
  import { factsLine, overviewFor, overviewLang, titleLang } from '../lib/format.js';
  import { tmdbLink, imdbLink, rtLink, arrLink } from '../lib/links.js';
  import { originalTitleOf, genreNames, peopleKey, yearOf, watchedDate, trimmedText, castMembers } from '../lib/detail-info.js';

  const item = $derived(itemById(ui.itemId));
  // The last title shown, so the content stays put while the sheet animates closed.
  let last = null;
  const shown = $derived((last = item ?? last));

  const text = trimmedText;
  const names = (list) => (Array.isArray(list) ? list.filter((x) => text(x)) : []);

  const original = $derived(shown ? originalTitleOf(shown) : null);
  const facts = $derived.by(() => {
    if (!shown) return [];
    const year = yearOf(shown);
    return [...(year ? [String(year)] : []), ...factsLine(shown, t)];
  });
  const watched = $derived(shown?.watchedAt != null);
  const watchedOn = $derived(shown ? watchedDate(shown, app.lang) : null);
  const genres = $derived(shown ? genreNames(shown.genres, app.lang) : []);
  const tags = $derived(names(shown?.tags));
  const note = $derived(text(shown?.note));
  const premise = $derived(text(shown?.premise));
  const overview = $derived(shown ? overviewFor(shown, app.lang) : null);
  const people = $derived(names(shown?.directors));
  const peopleHeading = $derived(shown ? peopleKey({ ...shown, directors: people }) : null);
  const cast = $derived(castMembers(shown));
  const unmatched = $derived(shown?.tmdbId == null);

  const links = $derived(
    shown
      ? [
          { href: tmdbLink(shown), label: t('detail.tmdb') },
          { href: imdbLink(shown), label: t('detail.imdb') },
          // The title's page when OMDb gave its address, otherwise a search for the title.
          { href: rtLink(shown), label: t('detail.rottenTomatoes') },
        ].filter((link) => link.href)
      : [],
  );
  /** Find in Radarr (films) or Sonarr (series), only when that address is set up. */
  const arr = $derived(shown ? arrLink(app.config, shown) : null);

  // Ids of the titles with a request running, so a request for one title does not show (or
  // leave) a busy button on another title's sheet opened meanwhile.
  const markingIds = new SvelteSet();
  const deletingIds = new SvelteSet();
  const marking = $derived(item !== null && markingIds.has(item.id));
  const deleting = $derived(item !== null && deletingIds.has(item.id));

  async function toggleWatched() {
    if (marking || !item) return;
    const id = item.id;
    markingIds.add(id);
    await setWatched(id, !watched);
    markingIds.delete(id);
  }

  async function remove() {
    if (deleting || !item) return;
    const id = item.id;
    deletingIds.add(id);
    const removed = await removeItem(id);
    deletingIds.delete(id);
    if (removed && ui.itemId === id) closeItem();
  }
</script>

<Sheet open={item !== null} title={shown?.title ?? ''} onclose={closeItem} closeOnBack={false} wide>
  {#if shown}
    <div class="detail">
      <div class="art">
        <Poster path={shown.posterPath ?? null} size="w500" title={shown.title} eager />
      </div>

      <div class="info">
        {#if original}<p class="original">{original}</p>{/if}
        {#if facts.length > 0}
          <p class="facts">
            {#each facts as part, i (i)}{#if i > 0}{' · '}{/if}{part}{/each}
          </p>
        {/if}
        <Ratings item={shown} />
        {#if watched}
          <p class="watched">
            <span class="badge badge-success">
              <Icon name="check" />{watchedOn ? t('detail.watchedOn', { date: watchedOn }) : t('common.watched')}
            </span>
          </p>
        {/if}
        {#if genres.length > 0}<p class="genres">{genres.join(' · ')}</p>{/if}
        {#if tags.length > 0}
          <ul class="tags" role="list" aria-label={t('field.tags')}>
            {#each tags as tag (tag)}<li class="tag">{tag}</li>{/each}
          </ul>
        {/if}

        {#if note}
          <h3 class="section-title">{t('field.note')}</h3>
          <p class="note">{note}</p>
        {/if}
        {#if premise}
          <h3 class="section-title">{t('field.premise')}</h3>
          <p class="premise">{premise}</p>
        {/if}
        {#if overview}
          <h3 class="section-title">{t('detail.overview')}</h3>
          <p class="prose" lang={overviewLang(shown, app.lang)}>{overview}</p>
        {/if}
        {#if unmatched}
          <p class="unmatched text-muted">
            <Icon name="info" /><span>{t('detail.unmatched')}</span>
          </p>
        {/if}

        {#if peopleHeading}
          <h3 class="section-title">{t(peopleHeading)}</h3>
          <p class="people">{people.join(', ')}</p>
        {/if}
        {#if cast.length > 0}
          <h3 class="section-title">{t('detail.cast')}</h3>
          <CastList members={cast} characterLang={titleLang(shown, app.lang)} />
        {/if}

        <DetailWhereToWatch item={shown} open={item !== null} />

        {#if links.length > 0}
          <h3 class="section-title">{t('detail.links')}</h3>
          <div class="links">
            {#each links as link (link.href)}
              <a class="chip link" href={link.href} target="_blank" rel="noopener">
                {link.label}<Icon name="external" /><span class="sr-only">{' '}{t('detail.newTab')}</span>
              </a>
            {/each}
          </div>
        {/if}

        <ul class="action-list more" role="list">
          {#if arr}
            <li>
              <a href={arr.href} target="_blank" rel="noopener">
                <Icon name="external" /><span>{t(arr.label)}</span><span class="sr-only">{' '}{t('detail.newTab')}</span>
              </a>
            </li>
          {/if}
          <li>
            <button type="button" onclick={() => openRematch(shown.id)}>
              <Icon name="swap" /><span>{t('common.fixMatch')}</span>
            </button>
          </li>
          <li>
            <button type="button" class="is-danger" disabled={deleting} onclick={remove}>
              <Icon name="trash" /><span>{t('common.delete')}</span>
            </button>
          </li>
        </ul>
      </div>
    </div>

    <div class="sheet-actions">
      <!-- A toggle: always labelled "Watched" (aria-pressed says whether it is); outlined when not
           watched, filled when it is. -->
      <button
        type="button"
        class="btn toggle"
        aria-pressed={watched}
        disabled={marking}
        aria-busy={marking ? 'true' : undefined}
        onclick={toggleWatched}
      >
        <Icon name="check" />{t('common.watched')}
      </button>
      <button type="button" class="btn btn-secondary" onclick={() => openEdit(shown.id)}>
        <Icon name="edit" />{t('common.edit')}
      </button>
    </div>
  {/if}
</Sheet>

<style>
  .detail {
    display: grid;
    gap: var(--space-5);
  }

  .art {
    --poster-radius: var(--radius-lg);
    width: min(62%, 16rem);
    justify-self: center;
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-poster);
  }

  .info {
    min-width: 0;
  }

  .original {
    color: var(--c-text-muted);
    font-style: italic;
    line-height: var(--leading-snug);
  }
  .facts {
    margin-top: var(--space-1);
    color: var(--c-text-muted);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .watched {
    margin-top: var(--space-2);
  }
  .genres {
    margin-top: var(--space-1);
    color: var(--c-text-faint);
    font-size: var(--text-sm);
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin-top: var(--space-3);
  }

  .note,
  .premise,
  .prose {
    max-width: var(--reading-max);
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .note {
    padding-left: var(--space-3);
    border-left: 2px solid var(--c-accent-line);
    color: var(--c-text);
  }
  .premise {
    font-size: var(--text-lg);
    line-height: var(--leading-snug);
  }
  .prose {
    color: var(--c-text-muted);
  }

  .unmatched {
    --icon-size: var(--icon-md);
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    margin-top: var(--space-4);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--c-surface-2);
    font-size: var(--text-sm);
  }

  .people {
    color: var(--c-text-muted);
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .link {
    text-decoration: none;
    color: var(--c-text);
  }
  @media (hover: hover) {
    .link:hover {
      border-color: var(--c-line-strong);
    }
  }

  .more {
    margin-top: var(--space-5);
  }

  /* The bottom row: the main action takes more room. */
  .sheet-actions > :first-child {
    flex-grow: 2;
  }

  /* The Watched toggle: an accent outline while not watched, filled with the accent once it is. */
  .toggle {
    border-color: var(--c-accent-line);
    background: transparent;
    color: var(--c-accent-text);
  }
  @media (hover: hover) {
    .toggle:hover {
      background: var(--c-accent-soft);
    }
  }
  .toggle[aria-pressed='true'] {
    border-color: transparent;
    background: var(--c-accent);
    color: var(--c-on-accent);
  }
  @media (hover: hover) {
    .toggle[aria-pressed='true']:hover {
      background: var(--c-accent-hover);
    }
  }

  @media (min-width: 900px) {
    .detail {
      grid-template-columns: 17rem minmax(0, 1fr);
      align-items: start;
      gap: var(--space-6);
    }
    .art {
      position: sticky;
      top: 0;
      width: 100%;
    }
  }
</style>
