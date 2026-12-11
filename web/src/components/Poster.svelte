<!--
  A title's poster from TMDB, 2:3, filling the width of its container.
  Lazy-loads and fades in. With no poster (or a failed image) it shows a designed placeholder:
  a tint picked from the title, with its initials.
  The image is decorative (alt=""): the title is always written next to it.

  Props:
    path   posterPath ("/abc.jpg") or null
    size   'w500' (card, detail), 'w185' (grid), 'w92' (search results)
    title  the title, for the placeholder's initials and tint
    eager  load now instead of when near the viewport (e.g. the cards beside the current one)

  Corner radius: set --poster-radius on a parent (default var(--radius-md)).
-->
<script>
  import { posterUrl } from '../lib/links.js';
  import { initials } from '../lib/format.js';

  let { path = null, size = 'w500', title = '', eager = false } = $props();

  const TINTS = 6;
  const src = $derived(posterUrl(path, size));
  let failedSrc = $state(null);
  let loadedSrc = $state(null);
  const showImage = $derived(src !== null && failedSrc !== src);
  const loaded = $derived(showImage && loadedSrc === src);

  /** The same title always gets the same tint. */
  const tint = $derived.by(() => {
    let h = 0;
    for (const ch of String(title)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return (h % TINTS) + 1;
  });
</script>

<div class="poster" class:loaded style:--tint="var(--poster-tint-{tint})">
  {#if showImage}
    <img
      {src}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable="false"
      onload={() => (loadedSrc = src)}
      onerror={() => (failedSrc = src)}
    />
  {:else}
    <span class="initials" aria-hidden="true">{initials(title)}</span>
  {/if}
</div>

<style>
  .poster {
    position: relative;
    container-type: inline-size;
    width: 100%;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    border-radius: var(--poster-radius, var(--radius-md));
    background:
      radial-gradient(120% 80% at 30% 15%, rgb(255 255 255 / 0.10), transparent 60%),
      linear-gradient(160deg, var(--tint), color-mix(in srgb, var(--tint) 45%, var(--c-bg)));
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06);
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity var(--dur-3) var(--ease-out);
    user-select: none;
    -webkit-user-drag: none;
  }
  .loaded img {
    opacity: 1;
  }

  .initials {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 8cqi;
    font-size: 30cqi;
    font-weight: var(--weight-bold);
    letter-spacing: var(--tracking-tight);
    line-height: 1;
    color: rgb(245 241 234 / 0.82);
    text-shadow: 0 2px 12px rgb(0 0 0 / 0.35);
  }
</style>
