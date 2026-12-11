<!--
  One of the app's line icons (lib/icons.js lists the names), stroked in currentColor.
  Decorative (aria-hidden): the control around it carries the name, as visible text or an
  aria-label. An unknown name draws nothing (and warns in development).

  Props:
    name  an icon name, e.g. 'filter'
    size  width and height in px. Default: the --icon-size custom property, which the shared
          controls set (.btn, .icon-btn, .chip … in styles/base.css), else --icon-md.
          Set --icon-size on a parent to size every icon inside it.

  Usage:
    <button type="button" class="icon-btn" aria-label={t('common.more')}><Icon name="more" /></button>
-->
<script>
  import { ICONS } from '../lib/icons.js';

  let { name, size } = $props();

  const icon = $derived(Object.hasOwn(ICONS, name) ? ICONS[name] : null);

  $effect(() => {
    if (!icon && import.meta.env.DEV) console.warn(`Icon: there is no icon named "${name}".`);
  });
</script>

{#if icon}
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
    style:--icon-size={size ? `${size}px` : undefined}
  >
    {#each icon.rects ?? [] as [x, y, width, height, rx], i (i)}
      <rect {x} {y} {width} {height} {rx} />
    {/each}
    {#each icon.circles ?? [] as [cx, cy, r], i (i)}
      <circle {cx} {cy} {r} />
    {/each}
    {#each icon.paths ?? [] as d, i (i)}
      <path {d} />
    {/each}
  </svg>
{/if}

<style>
  .icon {
    width: var(--icon-size, var(--icon-md));
    height: var(--icon-size, var(--icon-md));
    flex: none;
  }
</style>
