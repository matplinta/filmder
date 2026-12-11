<!--
  A tiny mark standing for a rating source, drawn here (not the sources' logo files): IMDb a
  yellow badge with "IMDb" in black, Rotten Tomatoes a red tomato with a green leaf, TMDB a navy
  badge with "TMDB" in TMDB's green-to-blue. The sources' own colours are part of the drawing, so
  they are written here rather than taken from styles/tokens.css. As tall as the text around it
  (1em), as wide as the mark needs; set --rating-icon-h on a parent for another height.
  Decorative (aria-hidden): whatever shows it carries the accessible text (format.js
  RATING_LABELS). An unknown source draws nothing.
  The "IMDb" and "TMDB" lettering is part of the drawing, not interface text, so it is not in the
  dictionary (the exception in AGENTS.md). It is SVG text with its own font stack and size, and
  textLength squeezes or stretches it to the badge's width whatever font the device picks, so it
  never runs past the badge's edge.

  Props:
    source  'imdb' | 'rt' | 'tmdb' (ratingsRow()'s `source`)

  Usage:
    <RatingIcon source="imdb" />
-->
<script>
  let { source } = $props();

  const uid = $props.id();
  const gradient = `${uid}-tmdb`;

  /** viewBox widths (all are 16 high). */
  const WIDTH = { imdb: 32, rt: 16, tmdb: 36 };
  const width = $derived(Object.hasOwn(WIDTH, source) ? WIDTH[source] : null);
</script>

{#if width}
  <svg
    class="rating-icon"
    viewBox="0 0 {width} 16"
    aria-hidden="true"
    focusable="false"
    style:--ratio={width / 16}
  >
    {#if source === 'imdb'}
      <rect width="32" height="16" rx="3" fill="#f5c518" />
      <text
        x="16"
        y="12"
        text-anchor="middle"
        textLength="26"
        lengthAdjust="spacingAndGlyphs"
        font-family="Arial, Helvetica, sans-serif"
        font-size="11"
        font-weight="800"
        fill="#000">IMDb</text>
    {:else if source === 'rt'}
      <ellipse cx="8" cy="9.7" rx="6.7" ry="6" fill="#fa320a" />
      <ellipse cx="5.4" cy="8" rx="1.7" ry="1.1" fill="#fff" fill-opacity="0.35" transform="rotate(-30 5.4 8)" />
      <path d="M8 1.1l1 2.3 2.8-.4-2 1.8.8 1.8L8 5.7 5.4 6.6l.8-1.8-2-1.8 2.8.4z" fill="#3fa535" />
    {:else}
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#90cea1" />
          <stop offset="1" stop-color="#01b4e4" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="35" height="15" rx="3" fill="#0d253f" stroke="url(#{gradient})" />
      <text
        x="18"
        y="11.8"
        text-anchor="middle"
        textLength="28"
        lengthAdjust="spacingAndGlyphs"
        font-family="Arial, Helvetica, sans-serif"
        font-size="10.5"
        font-weight="800"
        fill="url(#{gradient})">TMDB</text>
    {/if}
  </svg>
{/if}

<style>
  .rating-icon {
    display: inline-block;
    flex: none;
    width: calc(var(--rating-icon-h, 1em) * var(--ratio));
    height: var(--rating-icon-h, 1em);
    vertical-align: middle;
    user-select: none;
  }
</style>
