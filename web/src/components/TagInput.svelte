<!--
  Tags as removable chips, a field to add more, and the tags already in use on the list as
  suggestions to tap (type-ahead: they narrow down as you type).

  Adding: Enter, a comma (also from a phone keyboard, which sends no usable key code: the comma
  is caught in the input event), the + button, or tapping a suggestion. Backspace in an empty
  field removes the last tag. Repeats (ignoring case) are not added; a tag already used on the
  list keeps that spelling. At most 20 tags of at most 40 characters (the server's limits): a
  longer tag is cut when added, so a pasted comma-separated list is never cut short. With 20 tags
  the field turns read-only but keeps focus, and Backspace still removes the last tag; text left
  over in it (e.g. the end of a long pasted list) stays editable until it is cleared.

  Props:
    id           the field's id, for the <label> outside
    tags         bindable, the tags
    draft        bindable, the text typed but not added yet: the form adds it on save
                 (addTags(tags, draft, known) from lib/detail-tags.js)
    describedby  id of a hint outside, if any

  Usage:
    <label for="tags">…</label>
    <TagInput id="tags" bind:tags bind:draft />
-->
<script>
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { app, t } from '../lib/state.svelte.js';
  import { allTags } from '../lib/pile.js';
  import { addTags, splitDraft, tagSuggestions, tagsFull, MAX_TAGS } from '../lib/detail-tags.js';

  let { id, tags = $bindable([]), draft = $bindable(''), describedby = undefined } = $props();

  const hintId = $props.id();
  /** @type {HTMLInputElement} */
  let input;

  const known = $derived(allTags(app.items));
  const suggestions = $derived(tagSuggestions(known, tags, draft));
  const full = $derived(tagsFull(tags));

  function add(text) {
    tags = addTags(tags, text, known);
  }

  function commitDraft() {
    if (draft.trim() === '') return;
    add(draft);
    draft = '';
  }

  /** A comma typed or pasted: add what comes before it. */
  function onInput(event) {
    const value = event.currentTarget.value;
    if (!value.includes(',')) return;
    const { ready, rest } = splitDraft(value);
    add(ready);
    draft = rest;
    event.currentTarget.value = rest; // whichever of this and the binding runs first
  }

  function onKeydown(event) {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault(); // never submits the form around it
      commitDraft();
    } else if (event.key === 'Backspace' && draft === '' && tags.length > 0 && input.selectionStart === 0) {
      event.preventDefault();
      tags = tags.slice(0, -1);
    }
  }

  async function remove(tag) {
    tags = tags.filter((x) => x !== tag);
    await tick(); // the field is no longer read-only once the list has room again
    input?.focus(); // the button that had focus is gone
  }

  function pickSuggestion(event, tag) {
    const fromKeyboard = document.activeElement === event.currentTarget;
    add(tag);
    draft = '';
    if (fromKeyboard) input?.focus(); // the button that had focus is gone
  }
</script>

<div class="tag-input">
  {#if tags.length > 0}
    <ul class="chosen" role="list">
      {#each tags as tag (tag)}
        <li class="chip chip-removable">
          <span class="chip-text">{tag}</span>
          <button type="button" class="chip-remove" aria-label={t('detail.removeTag', { tag })} onclick={() => remove(tag)}>
            <Icon name="x" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="entry">
    <input
      bind:this={input}
      {id}
      class="input"
      type="text"
      bind:value={draft}
      placeholder={t('detail.tagPlaceholder')}
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      enterkeyhint="enter"
      readonly={full && draft === ''}
      aria-describedby={[hintId, describedby].filter(Boolean).join(' ')}
      oninput={onInput}
      onkeydown={onKeydown}
    />
    <button
      type="button"
      class="icon-btn add"
      aria-label={t('detail.addTag')}
      disabled={full || draft.trim() === ''}
      onclick={() => {
        commitDraft();
        input?.focus();
      }}
    >
      <Icon name="plus" />
    </button>
  </div>
  <p id={hintId} class="field-hint">
    {full ? t('detail.tagsFull', { n: MAX_TAGS }) : t('detail.tagsHint')}
  </p>

  {#if !full && suggestions.length > 0}
    <div class="suggestions" role="group" aria-label={t('detail.tagSuggestions')}>
      {#each suggestions as tag (tag)}
        <!-- mousedown is cancelled so a tap keeps the keyboard (and focus) where it was -->
        <button
          type="button"
          class="chip"
          onmousedown={(event) => event.preventDefault()}
          onclick={(event) => pickSuggestion(event, tag)}
        >
          <Icon name="plus" />{tag}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .tag-input {
    display: grid;
    gap: var(--space-2);
  }

  .chosen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .chip-text {
    max-width: var(--measure-md);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .entry {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .entry .input {
    flex: 1;
    min-width: 0;
  }
  .entry .input[readonly] {
    opacity: 0.6;
  }

  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
