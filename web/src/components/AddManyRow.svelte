<!--
  Add many: one line of the review table (a <tr>; on phones it shows as a stacked card).
  The pasted line (flagged in the warning colour, with its icon, when the match is uncertain), the chosen match with a way to pick one
  of the other candidates, the status, and the Skip toggle. Lines with no match, whose match is
  already on the list, or that repeat an earlier line's title are always skipped, so their
  toggle is shown pressed and disabled.

  Props:
    row       a Row from lib/add-many-plan.js
    rowState  { status: 'new'|'listed'|'none'|'repeat', of } from rowStatuses (of: the earlier line)
    view      listIndex(app.items, { checked }), to mark candidates already on the list
    disabled  true while titles are being added
    onchoose  (key, choice) another candidate was picked
    onskip    (key, skip) the Skip toggle was pressed
-->
<script>
  import Poster from './Poster.svelte';
  import Icon from './Icon.svelte';
  import ResultRow from './ResultRow.svelte';
  import { t } from '../lib/state.svelte.js';
  import { chosen } from '../lib/add-many-plan.js';
  import { withListed } from '../lib/add-one.js';
  import { yearOf } from '../lib/detail-info.js';

  let { row, rowState, view, disabled = false, onchoose, onskip } = $props();

  const uid = $props.id();
  let open = $state(false);

  const status = $derived(rowState?.status ?? 'none');
  const pick = $derived(chosen(row));
  const candidates = $derived(withListed(row.candidates, view));
  const uncertain = $derived(!row.confident && row.candidates.length > 0);
  const year = $derived(pick ? yearOf(pick) : null);
  const type = $derived(pick && (pick.mediaType === 'movie' || pick.mediaType === 'tv') ? t(`type.${pick.mediaType}`) : null);

  $effect(() => {
    if (disabled) open = false;
  });

  function choose(i) {
    open = false;
    if (i !== row.choice) onchoose?.(row.key, i);
  }
</script>

<!-- Roles spelled out: on phones the row is laid out as a card (see AddMany.svelte). -->
<!-- svelte-ignore a11y_no_redundant_roles -->
<tr class="row" role="row" class:uncertain class:skipped={row.skip}>
  <td role="cell" class="cell-line">
    <div class="line-wrap">
      <span class="line">{row.line}</span>
      {#if uncertain}
        <span class="badge badge-warning flag"><Icon name="warning" />{t('add.many.uncertain')}</span>
      {/if}
    </div>
  </td>

  <td role="cell" class="cell-match">
    {#if pick}
      <div class="pick">
        <span class="thumb"><Poster path={pick.posterPath ?? null} size="w92" title={pick.title ?? ''} /></span>
        <span class="pick-text">
          <span class="pick-title">{pick.title ?? ''}</span>
          {#if year || type}
            <span class="pick-meta">
              {#if year}<span class="tabular">{year}</span>{/if}
              {#if year && type}<span aria-hidden="true">·</span>{/if}
              {#if type}<span>{type}</span>{/if}
            </span>
          {/if}
        </span>
        {#if row.candidates.length > 1}
          <button
            type="button"
            class="btn btn-quiet change"
            aria-expanded={open}
            aria-controls="{uid}-choices"
            aria-label={t('add.many.changeLabel', { line: row.line })}
            {disabled}
            onclick={() => (open = !open)}
          >
            <Icon name="swap" />
            <span class="change-text">{t('add.many.change')}</span>
            <span class="chevron" class:flipped={open}><Icon name="chevronDown" /></span>
          </button>
        {/if}
      </div>
      {#if open}
        <ul id="{uid}-choices" class="choices" role="list" aria-label={t('add.many.chooseLabel', { line: row.line })}>
          {#each candidates as candidate, i}
            <li><ResultRow {candidate} selected={i === row.choice} onPick={() => choose(i)} /></li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p class="no-match">{t('add.many.noMatchHint')}</p>
    {/if}
  </td>

  <td role="cell" class="cell-status">
    {#if status === 'new'}
      <span class="badge">{t('add.many.statusNew')}</span>
    {:else if status === 'listed'}
      <span class="badge badge-muted"><Icon name="check" />{t('add.many.statusListed')}</span>
    {:else if status === 'repeat'}
      <span class="badge badge-muted repeat">{t('add.many.statusRepeat', { line: rowState?.of ?? '' })}</span>
    {:else}
      <span class="badge badge-muted">{t('add.many.statusNone')}</span>
    {/if}
  </td>

  <td role="cell" class="cell-skip">
    <button
      type="button"
      class="chip"
      aria-pressed={row.skip || status !== 'new'}
      aria-label={t('add.many.skipLabel', { line: row.line })}
      disabled={disabled || status !== 'new'}
      onclick={() => onskip?.(row.key, !row.skip)}
    >
      {t('add.many.skip')}
    </button>
  </td>
</tr>

<style>
  .row > td {
    padding: var(--space-3);
    border-top: 1px solid var(--c-line);
    vertical-align: middle;
  }
  .row.uncertain > td:first-child {
    box-shadow: inset var(--space-1) 0 0 var(--c-warning);
  }
  .row.uncertain > td {
    background: var(--c-warning-wash);
  }

  .line-wrap {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .line {
    font-weight: var(--weight-medium);
    overflow-wrap: anywhere;
  }
  .flag {
    white-space: normal;
  }

  .pick {
    display: grid;
    grid-template-columns: var(--space-7) minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    transition: opacity var(--dur-2) ease;
  }
  .skipped .pick {
    opacity: 0.5;
  }
  .thumb {
    --poster-radius: var(--radius-sm);
    display: block;
    width: var(--space-7);
  }
  .pick-text {
    display: flex;
    flex-direction: column;
    gap: calc(var(--space-1) / 2);
    min-width: 0;
  }
  .pick-title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    font-weight: var(--weight-semibold);
    line-height: var(--leading-snug);
    overflow-wrap: anywhere;
  }
  .pick-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    color: var(--c-text-faint);
    font-size: var(--text-sm);
  }

  .change {
    padding-inline: var(--space-3);
    font-size: var(--text-sm);
  }
  .chevron {
    --icon-size: var(--icon-sm);
    display: inline-grid;
    transition: transform var(--dur-2) var(--ease-out);
  }
  .chevron.flipped {
    transform: rotate(180deg);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-top: var(--space-2);
    padding: var(--space-1);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-md);
    background: var(--c-surface);
  }

  .no-match {
    color: var(--c-text-faint);
    font-size: var(--text-sm);
  }

  /* A status stays on one line; only the repeat badge, which quotes the earlier line, wraps. */
  .repeat {
    max-width: var(--measure-md);
    white-space: normal;
    overflow-wrap: anywhere;
  }

  /* --- Phones: each line is a card --- */
  @media (max-width: 899.98px) {
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'line line'
        'match match'
        'status skip';
      gap: var(--space-3);
      padding: var(--space-4);
      border: 1px solid var(--c-line);
      border-radius: var(--radius-lg);
      background: var(--c-surface);
    }
    .row.uncertain {
      border-color: var(--c-warning-line);
    }
    .row > td {
      display: block;
      padding: 0;
      border: 0;
    }
    .row.uncertain > td,
    .row.uncertain > td:first-child {
      background: none;
      box-shadow: none;
    }
    .cell-line {
      grid-area: line;
    }
    .cell-match {
      grid-area: match;
    }
    .cell-status {
      grid-area: status;
      align-self: center;
    }
    .cell-skip {
      grid-area: skip;
    }
    .change-text {
      display: none;
    }
    .change {
      width: var(--touch-min);
      padding: 0;
    }
  }
</style>
