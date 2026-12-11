<!--
  "Where to watch" in the detail sheet: the services carrying the title in the server's region
  (app.config.region), under "Stream" and "Rent or buy", with the JustWatch credit TMDB asks for.

  Looked up live (GET /api/items/:id/providers) each time the sheet opens for a matched title, and
  again when the title's match changes. An answer that arrives after the sheet has moved to
  another title or closed is ignored. While loading: a quiet placeholder. A failed lookup: no
  section. No services in the region: one "not available" line. Unmatched titles: nothing, and no
  request. What shows for each answer is decided by watchSection (lib/detail-providers.js).

  Props:
    item  the title shown (may be the last one, while the sheet animates closed)
    open  whether the sheet is open; the lookup runs only then
-->
<script>
  import { untrack } from 'svelte';
  import { app, t } from '../lib/state.svelte.js';
  import { api } from '../lib/api.js';
  import { posterUrl } from '../lib/links.js';
  import { initials } from '../lib/format.js';
  import { watchSection, regionName } from '../lib/detail-providers.js';

  let { item, open } = $props();

  /** Identifies one lookup: the title and its current match. Null for an unmatched title. */
  const key = $derived(item.tmdbId != null ? `${item.id}:${item.mediaType}:${item.tmdbId}` : null);

  /** @type {{ key: string|null, status: 'loading'|'done'|'failed', providers?: any }} */
  let lookup = $state({ key: null, status: 'loading' });

  $effect(() => {
    const k = key;
    if (!open || k === null) return;
    const id = untrack(() => item.id);
    let live = true;
    lookup = { key: k, status: 'loading' };
    api.get(`/api/items/${id}/providers`).then(
      (data) => {
        if (live) lookup = { key: k, status: 'done', providers: data?.providers };
      },
      () => {
        if (live) lookup = { key: k, status: 'failed' };
      },
    );
    // Runs when the title or its match changes, the sheet closes, or this block goes away.
    return () => {
      live = false;
    };
  });

  const view = $derived(
    key === null ? { kind: 'hidden' } : lookup.key === key ? watchSection(lookup) : { kind: 'loading' },
  );
  const region = $derived(regionName(app.config?.region, app.lang));

  /** Logos that failed to load show the service's initials instead. */
  let failedLogos = $state([]);

  const headingId = $props.id();
</script>

{#snippet provider(p)}
  {@const src = posterUrl(p.logoPath, 'w92')}
  <li class="provider">
    {#if src && !failedLogos.includes(src)}
      <img class="logo" {src} alt="" loading="lazy" decoding="async" onerror={() => failedLogos.push(src)} />
    {:else}
      <span class="logo logo-blank" aria-hidden="true">{initials(p.name)}</span>
    {/if}
    <span class="name">{p.name}</span>
  </li>
{/snippet}

{#if view.kind !== 'hidden'}
  <section class="watch" aria-labelledby={headingId}>
    <div class="head">
      <h3 id={headingId} class="section-title">{t('detail.whereToWatch')}</h3>
      {#if region}<span class="region">{region}</span>{/if}
    </div>

    {#if view.kind === 'loading'}
      <div class="placeholder" role="status">
        <span class="sr-only">{t('detail.watchLoading')}</span>
        {#each [1, 2, 3] as n (n)}<span class="ghost" aria-hidden="true"></span>{/each}
      </div>
    {:else if view.kind === 'none'}
      <p class="text-muted none">
        {region ? t('detail.notAvailable', { region }) : t('detail.notAvailableHere')}
      </p>
    {:else}
      {#if view.stream.length > 0}
        <h4 class="group">{t('detail.stream')}</h4>
        <ul class="providers" role="list">
          {#each view.stream as p (p.name)}{@render provider(p)}{/each}
        </ul>
      {/if}
      {#if view.rentBuy.length > 0}
        <h4 class="group">{t('detail.rentBuy')}</h4>
        <ul class="providers" role="list">
          {#each view.rentBuy as p (p.name)}{@render provider(p)}{/each}
        </ul>
      {/if}
      <p class="credit text-faint">
        {#if view.link}
          <a href={view.link} target="_blank" rel="noopener">{t('detail.justWatch')}<span class="sr-only">{' '}{t('detail.newTab')}</span></a>
        {:else}
          {t('detail.justWatch')}
        {/if}
      </p>
    {/if}
  </section>
{/if}

<style>
  .watch {
    margin-top: var(--space-5);
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-2);
  }
  .head .section-title {
    margin: 0;
  }
  .region {
    color: var(--c-text-faint);
    font-size: var(--text-xs);
  }

  .group {
    margin: var(--space-3) 0 var(--space-2);
    color: var(--c-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }
  .head + .group {
    margin-top: 0;
  }

  .providers {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--space-2) var(--space-4);
  }
  .provider {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
    min-height: var(--touch-min);
  }
  .logo {
    width: var(--touch-min);
    height: var(--touch-min);
    flex: none;
    border-radius: var(--radius-sm);
    background: var(--c-surface-2);
    box-shadow: inset 0 0 0 1px var(--c-line);
    object-fit: cover;
  }
  .logo-blank {
    display: grid;
    place-items: center;
    color: var(--c-text-muted);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
  }
  .name {
    min-width: 0;
    font-size: var(--text-sm);
    line-height: var(--leading-snug);
    overflow-wrap: anywhere;
  }

  .none {
    font-size: var(--text-sm);
  }

  .credit {
    margin-top: var(--space-3);
    font-size: var(--text-xs);
  }
  .credit a {
    color: inherit;
  }
  @media (hover: hover) {
    .credit a:hover {
      color: var(--c-text-muted);
    }
  }

  .placeholder {
    display: flex;
    gap: var(--space-3);
  }
  .ghost {
    width: var(--touch-min);
    height: var(--touch-min);
    border-radius: var(--radius-sm);
    background: var(--c-surface-2);
    animation: breathe 1.6s var(--ease-in-out) infinite alternate;
  }
  .ghost:nth-child(3) {
    animation-delay: 0.2s;
  }
  .ghost:nth-child(4) {
    animation-delay: 0.4s;
  }
  @keyframes breathe {
    from { opacity: 0.45; }
    to { opacity: 1; }
  }
</style>
