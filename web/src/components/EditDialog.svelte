<!--
  The edit dialog: the owner's note, premise and tags for one title.
  Open while ui.editItemId names a title on the list; nested over the detail sheet, or in the item
  menu's place (hand-over). The form is filled from the title each time it opens; Save sends the
  three fields (saveItem) and closes; on failure the notice shows and the dialog stays open.

  Dismissed with changes (Back, Escape, a tap outside, ×), the typed text is kept for that title
  (lib/edit-drafts.js, in memory): reopening brings it back with a note saying so and a way to
  discard it. Save and Cancel forget it.
-->
<script>
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import TagInput from './TagInput.svelte';
  import { app, t, saveItem } from '../lib/state.svelte.js';
  import { ui, itemById, closeEdit } from '../lib/ui.svelte.js';
  import { allTags } from '../lib/pile.js';
  import { addTags } from '../lib/detail-tags.js';
  import { editDrafts } from '../lib/edit-drafts.js';
  import { MAX_NOTE, MAX_PREMISE } from '../lib/limits.js'; // the server's limits

  /** Show how many characters are left once this share of the limit is used. */
  const COUNT_FROM = 0.8;

  const item = $derived(itemById(ui.editItemId));
  // The last title shown, so the heading stays put while the sheet animates closed.
  let last = null;
  const shown = $derived((last = item ?? last));
  const openId = $derived(item?.id ?? null);

  let note = $state('');
  let premise = $state('');
  /** @type {string[]} */
  let tags = $state([]);
  let draft = $state('');
  /** What the form opened with (the title's own values), to tell whether anything changed. */
  let base = null;
  /** The form holds unsaved text kept from an earlier visit. */
  let restored = $state(false);
  // Ids of the titles being saved: reopened for another title meanwhile, Save is not busy there.
  const savingIds = new SvelteSet();
  const saving = $derived(openId !== null && savingIds.has(openId));

  const uid = $props.id();

  // Fill the form when it opens for a title (not when that title changes while it is open).
  $effect(() => {
    const id = openId;
    if (id === null) return;
    untrack(() => {
      const source = itemById(id);
      base = { note: source?.note ?? '', premise: source?.premise ?? '', tags: [...(source?.tags ?? [])], tagDraft: '' };
      const kept = editDrafts.take(id);
      fill(kept ?? base);
      restored = kept !== null;
    });
  });

  function fill(fields) {
    note = fields.note;
    premise = fields.premise;
    tags = [...fields.tags];
    draft = fields.tagDraft;
  }

  /** Back, Escape, a tap outside or ×: keep what was typed for next time. */
  function dismiss() {
    if (openId !== null && base) editDrafts.keep(openId, { note, premise, tags, tagDraft: draft }, base);
    closeEdit();
  }

  /** Cancel: forget what was typed. */
  function cancel() {
    if (openId !== null) editDrafts.drop(openId);
    closeEdit();
  }

  function discard() {
    if (base) fill(base);
    restored = false;
  }

  const left = (text, max) => (text.length >= max * COUNT_FROM ? max - text.length : null);
  const noteLeft = $derived(left(note, MAX_NOTE));
  const premiseLeft = $derived(left(premise, MAX_PREMISE));

  async function save(event) {
    event.preventDefault();
    if (saving || openId === null) return;
    const id = openId;
    savingIds.add(id);
    // Text typed in the tag field but not added yet counts as a tag.
    const finalTags = addTags(tags, draft, allTags(app.items));
    const saved = await saveItem(id, { note, premise, tags: finalTags });
    savingIds.delete(id);
    if (saved) editDrafts.drop(id);
    if (saved && ui.editItemId === id) closeEdit();
  }
</script>

<Sheet open={item !== null} title={shown ? t('detail.editTitle', { title: shown.title }) : ''} onclose={dismiss}>
  {#if shown}
    <form onsubmit={save} novalidate>
      {#if restored}
        <div class="restored" role="status">
          <p>{t('detail.draftRestored')}</p>
          <button type="button" class="btn btn-quiet" onclick={discard}>{t('detail.draftDiscard')}</button>
        </div>
      {/if}
      <div class="field">
        <label for="{uid}-note">{t('field.note')}</label>
        <!-- The dialog is a <dialog> (in Sheet), where autofocus is the way to pick the first field. -->
        <!-- svelte-ignore a11y_autofocus -->
        <textarea
          id="{uid}-note"
          class="input"
          rows="3"
          maxlength={MAX_NOTE}
          placeholder={t('detail.notePlaceholder')}
          aria-describedby={noteLeft !== null ? `${uid}-note-left` : undefined}
          autofocus
          bind:value={note}
        ></textarea>
        {#if noteLeft !== null}
          <p id="{uid}-note-left" class="field-hint tabular">{t('detail.charsLeft', { n: noteLeft })}</p>
        {/if}
      </div>

      <div class="field">
        <label for="{uid}-premise">{t('field.premise')}</label>
        <textarea
          id="{uid}-premise"
          class="input premise"
          rows="3"
          maxlength={MAX_PREMISE}
          placeholder={t('detail.premisePlaceholder')}
          aria-describedby="{uid}-premise-hint"
          bind:value={premise}
        ></textarea>
        <p id="{uid}-premise-hint" class="field-hint">
          {t('detail.premiseHint')}
          {#if premiseLeft !== null}<span class="tabular">{t('detail.charsLeft', { n: premiseLeft })}</span>{/if}
        </p>
      </div>

      <div class="field">
        <label for="{uid}-tags">{t('field.tags')}</label>
        <TagInput id="{uid}-tags" bind:tags bind:draft />
      </div>

      <div class="sheet-actions">
        <button type="button" class="btn btn-secondary" onclick={cancel}>{t('common.cancel')}</button>
        <button type="submit" class="btn btn-primary" disabled={saving} aria-busy={saving ? 'true' : undefined}>
          {#if saving}
            <span class="spinner spinner-sm" aria-hidden="true"></span>
          {:else}
            <Icon name="check" />
          {/if}
          {t('common.save')}
        </button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  /* The fields grow with their text (where the browser can), so nothing hides behind a scroll.
     Browsers without field-sizing (Firefox, older Safari) show the rows given in the markup. */
  textarea.input {
    field-sizing: content;
    max-height: var(--field-grow-max);
  }
  @supports (field-sizing: content) {
    textarea.premise {
      min-height: calc(2lh + 2 * var(--space-3) + 2 * var(--hairline)); /* two lines, padding, border */
    }
  }
  .restored {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--c-accent-soft);
    font-size: var(--text-sm);
  }
  .field-hint .tabular {
    display: block;
  }
</style>
