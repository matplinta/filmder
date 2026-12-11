<!--
  The Browse order choice: shuffled, A–Z, recently added. The current one is ticked (aria-pressed); choosing
  "Shuffled" while already shuffled deals a new shuffle (Browse decides that). Closes on a choice.

  Props:
    open      bindable; the sheet is open
    order     the current order: 'shuffle' | 'az' | 'recent'
    onchoose  (order) => void
-->
<script module>
  /** The orders in the order they are offered, with their icon and label key. */
  export const ORDERS = [
    { value: 'shuffle', icon: 'shuffle', label: 'browse.order.shuffle' },
    { value: 'az', icon: 'sortAz', label: 'browse.order.az' },
    { value: 'recent', icon: 'clock', label: 'browse.order.recent' },
  ];
</script>

<script>
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import { t } from '../lib/state.svelte.js';

  let { open = $bindable(false), order, onchoose } = $props();

  function choose(value) {
    open = false;
    onchoose?.(value);
  }
</script>

<Sheet bind:open title={t('browse.order.title')}>
  <ul class="action-list" role="list">
    {#each ORDERS as option (option.value)}
      {@const current = option.value === order}
      <li>
        <button type="button" aria-pressed={current} onclick={() => choose(option.value)}>
          <Icon name={option.icon} />
          <span class="text">
            <span>{t(option.label)}</span>
            {#if current && option.value === 'shuffle'}
              <span class="hint">{t('browse.order.reshuffleHint')}</span>
            {/if}
          </span>
          {#if current}<span class="tick"><Icon name="check" /></span>{/if}
        </button>
      </li>
    {/each}
  </ul>
</Sheet>

<style>
  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: calc(var(--space-1) / 2);
    min-width: 0;
    padding-block: var(--space-2);
  }
  .hint {
    color: var(--c-text-faint);
    font-size: var(--text-sm);
    font-weight: var(--weight-regular);
    line-height: var(--leading-snug);
  }
  [aria-pressed='true'] {
    color: var(--c-accent-text);
  }
  .tick {
    display: grid;
    color: var(--c-accent-text);
  }
  .action-list :global(button[aria-pressed='true'] svg) {
    color: var(--c-accent-text);
  }
</style>
