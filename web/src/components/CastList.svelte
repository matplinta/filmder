<!--
  The detail sheet's cast: a grid of up to six actors, each a round portrait from TMDB, the name
  and the character played (left out when unknown). Three to a row on a phone, all six in one row
  on the desktop sheet. With no photo (or a failed image) the circle shows the person's initials.
  The portraits are decorative (alt=""): the name is written under each. Screen readers hear
  "<name> as <character>" (the "as" is visually hidden).

  Props:
    members        castMembers(item): { name, character|null, photoPath|null }[]
    characterLang  the language of the character text when it differs from the interface
                   (TMDB's English in the Polish interface, as titleLang() gives it), or null
-->
<script>
  import { SvelteSet } from 'svelte/reactivity';
  import { t } from '../lib/state.svelte.js';
  import { profileUrl } from '../lib/links.js';
  import { personInitials } from '../lib/format.js';

  let { members = [], characterLang = null } = $props();

  // Image addresses that loaded (to fade them in) or failed (to show initials instead).
  const loaded = new SvelteSet();
  const failed = new SvelteSet();
</script>

<ul class="cast" role="list">
  {#each members as member, i (i)}
    {@const src = profileUrl(member.photoPath, 'w185')}
    {@const photo = src !== null && !failed.has(src)}
    <li class="member">
      <span class="portrait" class:loaded={photo && loaded.has(src)}>
        {#if photo}
          <img
            {src}
            alt=""
            width="64"
            height="64"
            loading="lazy"
            decoding="async"
            draggable="false"
            onload={() => loaded.add(src)}
            onerror={() => failed.add(src)}
          />
        {:else}
          <span class="initials" aria-hidden="true">{personInitials(member.name)}</span>
        {/if}
      </span>
      <span class="name">{member.name}</span>
      {#if member.character}
        <!-- Read as "Leonardo DiCaprio as Dom Cobb". -->
        <span class="sr-only">{' '}{t('detail.castAs')}{' '}</span>
        <span class="character" lang={characterLang}>{member.character}</span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  /*
   * auto-fill columns at least --cast-min wide, and never narrower than a seventh of the row (plus
   * one gap), which rules out a seventh column: at most six to a row, six as soon as they fit.
   * Phone sheet (390px wide, 358px of content): 5.5rem columns give exactly three (down to a
   * 320px-wide phone). Desktop sheet (its text column is about 450 to 510px): 4rem, the portrait's
   * width, and a narrower gap give all six in one row.
   */
  .cast {
    --cast-min: 5.5rem;
    --cast-gap: var(--space-3);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(max(var(--cast-min), (100% + var(--cast-gap)) / 7), 1fr));
    gap: var(--space-4) var(--cast-gap);
  }

  .member {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    text-align: center;
  }

  .portrait {
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: var(--portrait-size);
    height: var(--portrait-size);
    margin-bottom: var(--space-2);
    overflow: hidden;
    border-radius: 50%;
    background: var(--c-surface-2);
    box-shadow: inset 0 0 0 1px var(--c-line);
  }
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    /* TMDB portraits are 2:3 with the face in the upper part: keep it in the circle. */
    object-position: 50% 20%;
    opacity: 0;
    transition: opacity var(--dur-2) var(--ease-out);
    user-select: none;
    -webkit-user-drag: none;
  }
  .loaded img {
    opacity: 1;
  }
  .initials {
    color: var(--c-text-muted);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    line-height: 1;
    letter-spacing: var(--tracking-tight);
  }

  .name,
  .character {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    max-width: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: var(--leading-snug);
  }
  .name {
    color: var(--c-text);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
  .character {
    margin-top: calc(var(--space-1) / 2);
    color: var(--c-text-faint);
    font-size: var(--text-xs);
  }

  @media (min-width: 900px) {
    .cast {
      --cast-min: 4rem;
      --cast-gap: var(--space-2);
    }
    /* Columns of 70 to 80px: the name steps down a size so most surnames fit on a line. */
    .name {
      font-size: var(--text-xs);
    }
  }
</style>
