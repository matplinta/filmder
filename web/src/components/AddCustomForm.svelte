<!--
  Add one: "Add without a match", a small form for a title TMDB does not have: title, film or
  series, and an optional year. Adds it with addCustom (which shows its own notice on failure).

  Props:
    initialTitle  the title field's starting text (e.g. what was searched for)
    focus         focus the title field when the form appears
    onadded       called with the new Item after a successful add

  Exports (through bind:this):
    focusTitle()  puts focus in the title field
-->
<script>
  import { onMount, untrack } from 'svelte';
  import { t, addCustom } from '../lib/state.svelte.js';
  import { parseYear } from '../lib/add-one.js';

  let { initialTitle = '', focus = false, onadded } = $props();

  const uid = $props.id();

  // The form starts from the text it was opened with; later searches do not overwrite typing.
  let title = $state(untrack(() => initialTitle));
  let mediaType = $state(/** @type {'movie'|'tv'} */ ('movie'));
  let yearText = $state('');
  let submitted = $state(false);
  let saving = $state(false);
  /** @type {HTMLInputElement|undefined} */
  let titleInput = $state();
  /** @type {HTMLInputElement|undefined} */
  let yearInput = $state();

  const titleMissing = $derived(title.trim() === '');
  const year = $derived(parseYear(yearText));
  const titleError = $derived(submitted && titleMissing);
  const yearError = $derived(!year.ok && (submitted || yearText.trim().length >= 4));

  onMount(() => {
    if (focus) titleInput?.focus();
  });

  /** Puts focus in the title field (e.g. after Undo removed the confirmation that had it). */
  export function focusTitle() {
    titleInput?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    submitted = true;
    if (titleMissing) {
      titleInput?.focus();
      return;
    }
    if (!year.ok) {
      yearInput?.focus();
      return;
    }
    saving = true;
    const item = await addCustom({ title: title.trim(), mediaType, year: year.year });
    saving = false;
    if (!item) return;
    title = '';
    yearText = '';
    submitted = false;
    onadded?.(item);
  }
</script>

<form class="custom" onsubmit={submit} novalidate aria-labelledby="{uid}-heading">
  <h2 id="{uid}-heading" class="heading">{t('add.custom.heading')}</h2>
  <p class="intro">{t('add.custom.intro')}</p>

  <div class="field">
    <label for="{uid}-title">{t('field.title')}</label>
    <input
      id="{uid}-title"
      class="input"
      type="text"
      autocomplete="off"
      enterkeyhint="done"
      maxlength="500"
      bind:value={title}
      bind:this={titleInput}
      aria-invalid={titleError ? 'true' : undefined}
      aria-describedby={titleError ? `${uid}-title-error` : undefined}
    />
    {#if titleError}<p id="{uid}-title-error" class="field-hint error">{t('add.custom.titleMissing')}</p>{/if}
  </div>

  <div class="row">
    <div class="field type">
      <span class="label-text" id="{uid}-type">{t('add.custom.type')}</span>
      <div class="segmented" role="group" aria-labelledby="{uid}-type">
        <button type="button" aria-pressed={mediaType === 'movie'} onclick={() => (mediaType = 'movie')}>
          {t('type.movie')}
        </button>
        <button type="button" aria-pressed={mediaType === 'tv'} onclick={() => (mediaType = 'tv')}>
          {t('type.tv')}
        </button>
      </div>
    </div>

    <div class="field year">
      <label for="{uid}-year">{t('field.year')}</label>
      <input
        id="{uid}-year"
        class="input tabular"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        maxlength="4"
        bind:value={yearText}
        bind:this={yearInput}
        aria-invalid={yearError ? 'true' : undefined}
        aria-describedby="{uid}-year-hint"
      />
      <p id="{uid}-year-hint" class="field-hint" class:error={yearError}>
        {yearError ? t('add.custom.yearInvalid') : t('add.custom.yearHint')}
      </p>
    </div>
  </div>

  <button type="submit" class="btn btn-primary submit" disabled={saving} aria-busy={saving ? 'true' : undefined}>
    {#if saving}<span class="spinner spinner-sm" aria-hidden="true"></span>{/if}
    {t('add.custom.submit')}
  </button>
</form>

<style>
  .custom {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-4);
    border: 1px solid var(--c-line);
    border-radius: var(--radius-lg);
    background: var(--c-surface);
  }
  .heading {
    font-size: var(--text-lg);
  }
  .intro {
    margin-top: calc(-1 * var(--space-2));
    color: var(--c-text-muted);
    font-size: var(--text-sm);
  }

  /* .field + .field adds a top margin meant for stacked fields; the grid gap spaces them here. */
  .custom :global(.field + .field) {
    margin-top: 0;
  }

  .row {
    display: grid;
    gap: var(--space-4);
  }
  .label-text {
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    color: var(--c-text-muted);
  }
  .type .segmented {
    width: 100%;
  }
  .year .input {
    max-width: var(--measure-xs);
  }
  .error {
    color: var(--c-danger);
  }

  .submit {
    justify-self: stretch;
  }

  @media (min-width: 900px) {
    .row {
      grid-template-columns: auto minmax(0, 1fr);
      align-items: start;
    }
    .type .segmented {
      width: auto;
    }
    .submit {
      justify-self: start;
    }
  }
</style>
