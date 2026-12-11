<!--
  Add many: what the last run came to (added, skipped, not found, failed, not added because it was
  stopped),
  shown above the text box, which by then holds only the lines that were not added.

  Props:
    summary  { added, skipped, noMatch, failed, notAdded, retryText, refreshed } from summarize() in
             lib/add-many-plan.js (refreshed false: the list could not be refreshed afterwards)
-->
<script>
  import Icon from './Icon.svelte';
  import { t } from '../lib/state.svelte.js';

  let { summary } = $props();
</script>

<div class="summary" role="status">
  <h2 class="title"><Icon name="check" />{t('add.many.doneHeading')}</h2>
  <ul class="counts" role="list">
    <li>{t('add.many.summaryAdded', { n: summary.added })}</li>
    <li>{t('add.many.summarySkipped', { n: summary.skipped })}</li>
    {#if summary.noMatch > 0}<li>{t('add.many.summaryNoMatch', { n: summary.noMatch })}</li>{/if}
    {#if summary.failed > 0}<li class="failed">{t('add.many.summaryFailed', { n: summary.failed })}</li>{/if}
    {#if summary.notAdded > 0}<li>{t('add.many.summaryNotAdded', { n: summary.notAdded })}</li>{/if}
  </ul>
  {#if summary.retryText !== ''}<p class="text-muted">{t('add.many.retryHint')}</p>{/if}
  {#if summary.refreshed === false}<p class="stale"><Icon name="warning" />{t('add.many.refreshFailed')}</p>{/if}
  {#if summary.added > 0}<a class="btn btn-secondary" href="#/list">{t('add.many.seeList')}</a>{/if}
</div>

<style>
  .summary {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    width: 100%;
    max-width: var(--reading-max);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .title {
    --icon-size: var(--icon-md);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-lg);
    color: var(--c-success);
  }
  .counts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .counts li {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--c-surface-2);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }
  .stale {
    --icon-size: var(--icon-md);
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    color: var(--c-danger);
  }
  .stale :global(svg) {
    flex: none;
  }
  .counts .failed {
    background: var(--c-danger-soft);
    color: var(--c-danger);
  }
</style>
