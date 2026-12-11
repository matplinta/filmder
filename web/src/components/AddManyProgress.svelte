<!--
  Add many: progress while the chosen titles are added one after another, with Stop (the run
  ends after the title being added).

  Props:
    run     { total, done, stopping }
    onstop  called when Stop is pressed
-->
<script>
  import { t } from '../lib/state.svelte.js';

  let { run, onstop } = $props();

  /** The title being added, counted from 1; the last one until the run ends. */
  const current = $derived(Math.min(run.done + 1, run.total));
</script>

<div class="progress">
  <p class="tabular" role="status">
    {run.stopping ? t('add.many.stopping') : t('add.many.progress', { done: current, total: run.total })}
  </p>
  <div
    class="meter"
    role="progressbar"
    aria-label={t('add.many.progressLabel')}
    aria-valuemin="0"
    aria-valuemax={run.total}
    aria-valuenow={run.done}
  >
    <span style:width="{(run.done / run.total) * 100}%"></span>
  </div>
</div>
<button type="button" class="btn btn-secondary" onclick={onstop} disabled={run.stopping}>
  {t('add.many.stop')}
</button>

<style>
  .progress {
    display: grid;
    flex: 1 1 var(--measure-sm);
    gap: var(--space-2);
    font-size: var(--text-sm);
  }
  .meter {
    height: var(--space-1);
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--c-surface-3);
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--c-accent);
    transition: width var(--dur-2) var(--ease-out);
  }
</style>
