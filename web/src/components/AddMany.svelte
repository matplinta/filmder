<!--
  Add many (#/add-many): paste a list, check the matches, add them all.

  "Look up" sends the text to POST /api/tmdb/resolve (at most 200 lines are looked up; a notice
  says when the paste was cut). When the answer and the list disagree about a title (added or
  deleted on another device), the list is refreshed once before the table is built, so the list decides
  (lib/add-one.js, listedId). The review table (rows from lib/add-many-plan.js) shows each
  line's chosen match, a way to pick another candidate, a Skip toggle and a status; uncertain
  lines are flagged and come first; a line choosing the same title as an earlier one is marked
  as such and not added. "Add N titles" adds the chosen ones one after another (runQueue in
  lib/add-many-run.js, with api.post directly, so there is no notice per title), then refreshes
  the list (retrying once) and shows a summary, leaving in the box only the lines that were not
  added (failed, not reached, found nothing). The run can be stopped between titles.

  Leaving the screen keeps the text in memory (lib/add-many-draft.js): as typed, or as sent for a
  lookup, so coming back fills the box again (the lookup is done again; the table is not kept).
  Leaving during a run stops it (with a notice of what was added and what failed); once the
  title being added and the list refresh have finished, the lines not added are the draft. Coming
  back before that, the box waits for them (read-only, with a status line).
-->
<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import AddManyRow from './AddManyRow.svelte';
  import AddManySummary from './AddManySummary.svelte';
  import AddManyProgress from './AddManyProgress.svelte';
  import { api } from '../lib/api.js';
  import { app, t, errorMessage, refreshItems, toast } from '../lib/state.svelte.js';
  import { listIndex, needsRefresh } from '../lib/add-one.js';
  import {
    buildRows, chosen, rowStatuses, answerCandidates, choose, setSkip, rowsToAdd, summarize,
    overflowLines, leaveNotice,
  } from '../lib/add-many-plan.js';
  import { runQueue, refreshWithRetry } from '../lib/add-many-run.js';
  import { addManyDraft as draft } from '../lib/add-many-draft.js';

  const uid = $props.id();
  const tmdbReady = $derived(app.config?.tmdbConfigured !== false);

  let text = $state(draft.text);
  /** A run left earlier is still finishing: the box waits for the lines it leaves. */
  let restoring = $state(draft.pending);
  let lookup = $state(/** @type {'idle'|'loading'|'error'} */ ('idle'));
  let lookupError = $state('');
  /** The last lookup found no titles in the text. */
  let nothingFound = $state(false);
  /** The review table; null while the text is being edited. */
  let rows = $state.raw(/** @type {import('../lib/add-many-plan.js').Row[]|null} */ (null));
  /** The list has been refreshed since the answer arrived (see ListView in lib/add-one.js). */
  let checked = $state(true);
  let truncated = $state(false);
  /** Pasted lines past the lookup limit, kept for the next go. */
  let overflow = /** @type {string[]} */ ([]);
  /** The run under way: titles done of total, and whether Stop was pressed. */
  let run = $state(/** @type {{ total: number, done: number, stopping: boolean }|null} */ (null));
  let summary = $state(/** @type {ReturnType<typeof summarize>|null} */ (null));

  let destroyed = false;
  let latestLookup = 0;
  /** Resolves to the run's text to retry once it has finished (the draft, if the screen is left). */
  let runResult = /** @type {Promise<string|null>|null} */ (null);
  /** @type {HTMLTextAreaElement|undefined} */
  let textBox = $state();

  const view = $derived(listIndex(app.items, { checked }));
  const states = $derived(rows ? rowStatuses(rows, view) : new Map());
  const toAdd = $derived(rows ? rowsToAdd(rows, view).length : 0);
  const uncertainCount = $derived(rows ? rows.filter((r) => !r.confident && r.candidates.length > 0).length : 0);

  onMount(() => {
    // Aimed at desktop: ready to paste there; on a phone the keyboard would hide the hint.
    if (window.matchMedia('(min-width: 900px)').matches) textBox?.focus();
    if (!restoring) return;
    const stop = draft.onChange(() => {
      if (draft.pending) return;
      text = draft.text;
      restoring = false;
      stop();
    });
    return stop;
  });
  onDestroy(() => {
    destroyed = true;
    if (run && runResult) draft.keepWhenDone(runResult, text);
    else if (!restoring) draft.keep(text);
  });

  async function lookUp(event) {
    event?.preventDefault();
    const sent = text;
    if (sent.trim() === '' || lookup === 'loading' || run || restoring) return;
    const mine = ++latestLookup;
    const current = () => !destroyed && mine === latestLookup;
    lookup = 'loading';
    summary = null;
    nothingFound = false;
    try {
      const data = await api.post('/api/tmdb/resolve', { text: sent });
      if (!current()) return;
      const results = Array.isArray(data?.results) ? data.results : [];
      // The answer and this device's list disagree (a title added or deleted elsewhere): catch
      // up first, so the defaults (skip what is listed) are right. If the refresh fails, titles
      // the server lists count as listed, and a notice says the marks may be out of date.
      let caughtUp = true;
      if (needsRefresh(answerCandidates(results), listIndex(app.items))) {
        caughtUp = await refreshItems();
        if (!current()) return;
        if (!caughtUp) toast(() => t('add.catchUpFailed'), { kind: 'error' });
      }
      checked = caughtUp;
      lookup = 'idle';
      truncated = data?.truncated === true;
      overflow = truncated ? overflowLines(sent, results) : [];
      if (results.length === 0) nothingFound = true;
      else rows = buildRows(results, listIndex(app.items, { checked }));
    } catch (err) {
      if (!current()) return;
      lookupError = errorMessage(err);
      lookup = 'error';
    }
  }

  async function editList() {
    rows = null;
    truncated = false;
    overflow = [];
    await tick();
    textBox?.focus();
  }

  /** Ctrl+Enter (⌘+Enter) in the box looks the list up. */
  function onTextKey(event) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) lookUp(event);
  }

  /** Sends one chosen title. */
  function post(row) {
    const pick = chosen(row);
    return api.post('/api/items', { tmdbId: pick.tmdbId, mediaType: pick.mediaType });
  }

  async function addAll() {
    if (!rows || run) return;
    const all = rows;
    const queue = rowsToAdd(all, view);
    if (queue.length === 0) return;
    run = { total: queue.length, done: 0, stopping: false };
    let finish = (/** @type {string|null} */ _text) => {};
    runResult = new Promise((resolve) => (finish = resolve));
    let result;
    try {
      const outcomes = await runQueue(queue, post, {
        shouldStop: () => destroyed || run?.stopping === true,
        onProgress: (done) => {
          if (run) run.done = done;
        },
      });
      const refreshed = await refreshWithRetry(refreshItems);
      result = summarize({ rows: all, queue, outcomes, overflow, refreshed });
    } finally {
      finish(result?.retryText ?? null); // the draft keeps the text that was sent without one
    }
    if (destroyed) {
      // Left mid-run: say what happened, since the summary will not be seen.
      toast(() => leaveNotice(result, t), { kind: result.failed > 0 || !result.refreshed ? 'error' : 'info' });
      return;
    }
    summary = result;
    text = result.retryText;
    rows = null;
    truncated = false;
    overflow = [];
    run = null;
  }
</script>


<section class="add-many" aria-labelledby="{uid}-heading">
  <header class="intro">
    <h1 id="{uid}-heading" class="heading">{t('add.many.heading')}</h1>
    {#if tmdbReady}<p class="text-muted">{t('add.many.intro')}</p>{/if}
  </header>

  {#if !tmdbReady}
    <div class="empty">
      <div class="empty-icon"><Icon name="info" /></div>
      <p class="empty-text">{t('add.many.notConfiguredBody')}</p>
      <a class="btn btn-primary" href="#/add">{t('add.many.goToAdd')}</a>
    </div>
  {:else if rows === null}
    {#if summary}<AddManySummary {summary} />{/if}

    <form class="paste" onsubmit={lookUp}>
      <div class="field">
        <label for="{uid}-text">{t('add.many.textLabel')}</label>
        <textarea
          id="{uid}-text"
          class="input text"
          rows="10"
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          readonly={lookup === 'loading' || restoring}
          aria-describedby="{uid}-hint"
          bind:value={text}
          bind:this={textBox}
          onkeydown={onTextKey}
        ></textarea>
        <p id="{uid}-hint" class="field-hint">
          {t('add.many.hint')} <code class="example">{t('add.many.example')}</code>
          {t('add.many.limit')}
        </p>
      </div>

      <div class="paste-actions">
        <button type="submit" class="btn btn-primary" disabled={text.trim() === '' || lookup === 'loading' || restoring}>
          {#if lookup === 'loading'}<span class="spinner spinner-sm" aria-hidden="true"></span>{:else}<Icon name="search" />{/if}
          {t('add.many.lookUp')}
        </button>
        {#if lookup === 'loading'}<p class="text-muted" role="status">{t('add.many.lookingUp')}</p>{/if}
        {#if restoring}<p class="text-muted" role="status"><span class="spinner spinner-sm" aria-hidden="true"></span> {t('add.many.finishing')}</p>{/if}
      </div>

      {#if lookup === 'error'}
        <div class="problem" role="alert">
          <p>{lookupError}</p>
          <button type="button" class="btn btn-secondary" onclick={() => lookUp()}>{t('common.retry')}</button>
        </div>
      {:else if nothingFound}
        <p class="problem" role="status">{t('add.many.nothingFound')}</p>
      {/if}
    </form>
  {:else}
    <div class="review-head">
      <div>
        <h2 class="review-title">{t('add.many.reviewHeading')}</h2>
        <p class="text-muted">
          {t('add.many.lines', { n: rows.length })}{#if uncertainCount > 0}<span aria-hidden="true">{' · '}</span>{t('add.many.uncertainCount', { n: uncertainCount })}{/if}
        </p>
      </div>
      <button type="button" class="btn btn-secondary" onclick={editList} disabled={run !== null}>
        <Icon name="edit" />{t('add.many.editList')}
      </button>
    </div>

    {#if truncated}
      <p class="notice" role="status"><Icon name="info" />{t('add.many.truncated')}</p>
    {/if}

    <!-- The roles are spelled out because on phones the table is laid out as cards (CSS display
         values), which makes browsers drop its table semantics; the headers stay, visually hidden. -->
    <!-- svelte-ignore a11y_no_redundant_roles -->
    <table class="review" role="table">
      <!-- svelte-ignore a11y_no_redundant_roles -->
      <thead role="rowgroup">
        <!-- svelte-ignore a11y_no_redundant_roles -->
        <tr role="row">
          <th scope="col" role="columnheader">{t('add.many.colLine')}</th>
          <th scope="col" role="columnheader">{t('add.many.colMatch')}</th>
          <th scope="col" role="columnheader">{t('add.many.colStatus')}</th>
          <th scope="col" role="columnheader">{t('add.many.colSkip')}</th>
        </tr>
      </thead>
      <!-- svelte-ignore a11y_no_redundant_roles -->
      <tbody role="rowgroup">
        {#each rows as row (row.key)}
          <AddManyRow
            {row}
            {view}
            rowState={states.get(row.key)}
            disabled={run !== null}
            onchoose={(key, choice) => (rows = choose(rows, key, choice, view))}
            onskip={(key, skip) => (rows = setSkip(rows, key, skip))}
          />
        {/each}
      </tbody>
    </table>

    <div class="bar">
      {#if run}
        <AddManyProgress {run} onstop={() => run && (run.stopping = true)} />
      {:else if toAdd === 0}
        <p class="text-muted">{t('add.many.nothingToAdd')}</p>
      {:else}
        <button type="button" class="btn btn-primary add" onclick={addAll}>
          <Icon name="plus" />{t('add.many.addN', { n: toAdd })}
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .add-many {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-height: var(--screen-h);
    padding-top: var(--space-5);
  }

  .intro,
  .paste {
    width: 100%;
    max-width: var(--reading-max);
  }
  .heading {
    font-size: var(--text-2xl);
    letter-spacing: var(--tracking-tight);
  }
  .intro p {
    margin-top: var(--space-1);
  }

  /* --- Pasting --- */
  .paste {
    display: grid;
    gap: var(--space-4);
  }
  .text {
    min-height: var(--textarea-tall);
    font-size: var(--text-md);
  }
  .example {
    padding: 0 var(--space-1);
    border-radius: var(--radius-sm);
    background: var(--c-surface-2);
    color: var(--c-text-muted);
    font-family: inherit;
    white-space: nowrap;
  }
  .paste-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .problem {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    color: var(--c-text-muted);
  }

  /* --- Review --- */
  .review-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .review-title {
    font-size: var(--text-xl);
  }
  .notice {
    --icon-size: var(--icon-md);
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--c-accent-soft);
    color: var(--c-text);
  }
  .notice :global(svg) {
    flex: none;
    color: var(--c-accent-text);
  }

  .review {
    width: 100%;
    border-collapse: collapse;
  }
  .review th {
    padding: var(--space-2) var(--space-3);
    color: var(--c-text-faint);
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-wide);
    text-align: start;
    text-transform: uppercase;
  }
  .review th:nth-child(1) {
    width: 30%;
  }
  .review th:nth-child(3),
  .review th:nth-child(4) {
    width: 1%;
    white-space: nowrap;
  }

  /* The add button and progress stay in view above the tab bar. */
  .bar {
    position: sticky;
    bottom: var(--chrome-bottom);
    z-index: var(--z-raised);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    margin-top: auto;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--c-line);
    background: var(--c-bg-glass);
    -webkit-backdrop-filter: var(--backdrop-glass);
    backdrop-filter: var(--backdrop-glass);
  }
  /* --- Phones: the table becomes a stack of cards (AddManyRow lays each one out) --- */
  @media (max-width: 899.98px) {
    .review,
    .review tbody {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .review thead {
      /* Out of sight, but still the column headers for screen readers. */
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .bar .add {
      flex: 1 1 auto;
    }
  }

  @media (min-width: 900px) {
    .add-many {
      padding-top: var(--space-6);
    }
  }
</style>
